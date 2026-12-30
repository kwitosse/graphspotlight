import { openWorker } from './open-worker.js'
import { createLayoutAbortError } from './abort-error.js'
import type {
  GraphLayout,
  LayoutArtifactUpdate,
  LayoutEdgeRoute,
  LayoutGeometryProvenance,
  LayoutLabelPlacement,
  LayoutResult,
  LayoutRunContext,
  LayoutCapabilities
} from './types.js'
import { freezeLayoutGeometryProvenance } from './geometry.js'
import {
  normalizeForceAccessors,
  compileForceProfile,
  forceSnapshotDto,
  assertCurrent,
  validateAccessorPosition,
  type ForceAccessors,
  type CompiledForceProfile
} from './force-accessors.js'
import {
  createForceLayout,
  separateMeasuredNodes,
  type ForceKernelInput,
  type ForceLayoutOptions,
  type ResolvedForceLayoutOptions
} from './force.js'
import {
  createWorkerLayout,
  type WorkerLayoutRequest,
  type WorkerLayoutTransport
} from './worker.js'

export interface BrowserWorkerLike {
  postMessage(message: unknown): void
  terminate(): void
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<unknown>) => void
  ): void
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void
  addEventListener(
    type: 'messageerror',
    listener: (event: MessageEvent<unknown>) => void
  ): void
}

export type BrowserWorkerFactory = (url: URL) => BrowserWorkerLike

export interface BrowserWorkerForceLayoutOptions<
  N = unknown,
  E = unknown
> extends ForceLayoutOptions<N, E> {
  readonly name?: string
  readonly timeoutMs?: number
  readonly workerFactory?: BrowserWorkerFactory
}

export interface BrowserForceLayoutRequest<
  NodeData = unknown,
  EdgeData = unknown
> extends WorkerLayoutRequest<NodeData, EdgeData> {
  readonly options: ResolvedForceLayoutOptions
}

export type BrowserForceLayoutResponse =
  | {
      readonly type: 'result'
      readonly runId: number
      readonly result: LayoutResult
    }
  | {
      readonly type: 'error'
      readonly runId: number
      readonly message: string
    }

interface ActiveWorkerRun {
  readonly worker: BrowserWorkerLike
  readonly reject: (error: Error) => void
  cancel(): void
}
/** Private protocol for the package-owned default worker. */
interface BuiltinForceLayoutRequest {
  readonly runId: number
  readonly options: ResolvedForceLayoutOptions
  readonly snapshot: ForceKernelInput
  readonly context?: Pick<LayoutRunContext, 'geometry'>
  readonly forceProfile?: undefined
}

/** Explicit worker factories keep the existing request, minus any abort signal. */
export type BrowserForceLayoutWireRequest =
  | BuiltinForceLayoutRequest
  | (BrowserForceLayoutRequest & {
      readonly forceProfile?: CompiledForceProfile
    })

export class BrowserWorkerForceLayoutTransport<
  NodeData = unknown,
  EdgeData = unknown
> implements WorkerLayoutTransport<NodeData, EdgeData> {
  private readonly forceOptions: ResolvedForceLayoutOptions
  private readonly workerFactory?: BrowserWorkerFactory
  private readonly accessors?: Readonly<ForceAccessors<NodeData, EdgeData>>
  private requestGeneration = 0
  private readonly compiling = new Map<number, { cancelled: boolean }>()
  private readonly activeRuns = new Map<number, ActiveWorkerRun>()
  private disposed = false
  readonly capabilities: LayoutCapabilities = Object.freeze({
    abortSignal: true,
    nodeGeometry: 'optional',
    measuresNodes: 'sized'
  })

  constructor(
    options: BrowserWorkerForceLayoutOptions<NodeData, EdgeData> = {}
  ) {
    const { accessors: provided, workerFactory, ...baseOptions } = options
    this.accessors = normalizeForceAccessors(provided)
    this.forceOptions = createForceLayout<NodeData, EdgeData>({
      ...baseOptions,
      accessors: this.accessors
    }).options
    this.workerFactory = workerFactory
  }

  run(request: WorkerLayoutRequest<NodeData, EdgeData>): Promise<LayoutResult> {
    if (this.disposed)
      return Promise.reject(new Error('Browser Worker layout is disposed.'))
    if (request.context?.signal?.aborted)
      return Promise.reject(
        createLayoutAbortError(
          'Browser Worker layout request was aborted.',
          'cancelled'
        )
      )
    const generation = ++this.requestGeneration
    const token = { cancelled: false }
    const current = (): boolean =>
      !this.disposed &&
      !token.cancelled &&
      this.compiling.get(request.runId) === token &&
      (this.accessors === undefined || generation === this.requestGeneration) &&
      request.context?.signal?.aborted !== true
    const assertSetupCurrent = () => {
      if (this.disposed)
        throw createLayoutAbortError(
          'Browser Worker layout is disposed.',
          'destroyed'
        )
      if (request.context?.signal?.aborted)
        throw createLayoutAbortError(
          'Browser Worker layout request was aborted.',
          'cancelled'
        )
      if (token.cancelled)
        throw createLayoutAbortError(
          'Browser Worker layout run was canceled.',
          this.disposed ? 'destroyed' : 'cancelled'
        )
      assertCurrent(current)
    }
    let profile: CompiledForceProfile | undefined
    this.compiling.set(request.runId, token)
    if (this.accessors !== undefined) {
      try {
        for (const id of [...this.activeRuns.keys()]) this.cancel(id)
        profile = compileForceProfile(request.snapshot, this.accessors, current)
        assertCurrent(current)
      } catch (error) {
        if (this.compiling.get(request.runId) === token)
          this.compiling.delete(request.runId)
        return Promise.reject(error)
      }
    }
    return new Promise<LayoutResult>((resolve, reject) => {
      let created: BrowserWorkerLike | undefined
      try {
        assertSetupCurrent()
        created = this.createWorker()
        assertSetupCurrent()
      } catch (error) {
        if (this.compiling.get(request.runId) === token)
          this.compiling.delete(request.runId)
        try {
          created?.terminate()
        } catch {
          /* original setup error remains authoritative */
        }
        reject(error)
        return
      }
      const worker = created!
      let closed = false
      const signal = request.context?.signal
      const geometry = request.context?.geometry
      const removable = worker as BrowserWorkerLike & {
        removeEventListener?(
          type: 'message' | 'error' | 'messageerror',
          listener: EventListener
        ): void
      }
      const finish = (): boolean => {
        if (closed) return false
        closed = true
        if (this.activeRuns.get(request.runId) === record)
          this.activeRuns.delete(request.runId)
        if (this.compiling.get(request.runId) === token)
          this.compiling.delete(request.runId)
        const errors: unknown[] = []
        for (const cleanup of [
          () => signal?.removeEventListener('abort', onAbort),
          () =>
            removable.removeEventListener?.(
              'message',
              onMessage as EventListener
            ),
          () =>
            removable.removeEventListener?.('error', onError as EventListener),
          () => removable.removeEventListener?.('messageerror', onMessageError),
          () => worker.terminate()
        ]) {
          try {
            cleanup()
          } catch (error) {
            errors.push(error)
          }
        }
        if (errors.length) {
          reject(
            new AggregateError(errors, 'Browser Worker layout cleanup failed.')
          )
          return false
        }
        return true
      }
      const record: ActiveWorkerRun = {
        worker,
        reject,
        cancel: () => {
          if (finish())
            reject(
              createLayoutAbortError(
                'Browser Worker layout run was canceled.',
                this.disposed ? 'destroyed' : 'cancelled'
              )
            )
        }
      }
      const onAbort = (): void => {
        if (finish())
          reject(
            createLayoutAbortError(
              'Browser Worker layout request was aborted.',
              'cancelled'
            )
          )
      }
      const onMessage = (event: MessageEvent<unknown>): void => {
        if (closed) return
        if (profile && !current()) {
          if (finish())
            reject(
              createLayoutAbortError(
                'Browser Worker accessor request was superseded.',
                'superseded'
              )
            )
          return
        }
        if (!isBrowserForceLayoutResponse(event.data, request.runId)) {
          if (finish())
            reject(
              new Error('Browser Worker layout returned an invalid response.')
            )
          return
        }
        if (event.data.type === 'error') {
          if (finish()) reject(new Error(event.data.message))
          return
        }
        try {
          const reply = freezeWorkerLayoutResult(event.data.result)
          // A worker of the application may not know about measured nodes.
          const result =
            geometry && reply.provenance === undefined
              ? separateMeasuredNodes(
                  request.snapshot,
                  reply,
                  geometry,
                  this.forceOptions.center
                )
              : reply
          if (profile) {
            if (result.positions.length !== profile.nodes.length)
              throw new Error('Worker accessor result is incomplete.')
            for (let index = 0; index < profile.nodes.length; index++) {
              const node = result.positions[index],
                binding = profile.nodes[index]
              if (node.id !== binding.id || node.key !== binding.key)
                throw new Error('Worker accessor result binding mismatch.')
              validateAccessorPosition(node.position)
            }
          }
          if (finish()) resolve(result)
        } catch (error) {
          if (finish())
            reject(
              asError(
                error,
                'Browser Worker layout returned an invalid result.'
              )
            )
        }
      }
      const onError = (event: ErrorEvent): void => {
        if (finish())
          reject(new Error(event.message || 'Browser Worker layout failed.'))
      }
      const onMessageError = (): void => {
        if (finish())
          reject(
            new Error('Browser Worker layout returned an unreadable message.')
          )
      }
      this.activeRuns.set(request.runId, record)
      try {
        if (profile) assertCurrent(current)
        signal?.addEventListener('abort', onAbort, { once: true })
        if (signal?.aborted) {
          onAbort()
          return
        }
        worker.addEventListener('message', onMessage)
        if (closed) return
        worker.addEventListener('error', onError)
        if (closed) return
        worker.addEventListener('messageerror', onMessageError)
        if (closed) return
        if (profile === undefined && this.workerFactory === undefined) {
          const message: BuiltinForceLayoutRequest = {
            runId: request.runId,
            options: this.forceOptions,
            ...(geometry && {
              context: { geometry: { ...geometry, labels: [] } }
            }),
            snapshot: {
              ...(geometry && {
                version: request.snapshot.version,
                ...(request.snapshot.view && { view: request.snapshot.view })
              }),
              nodes: request.snapshot.nodes.map(({ id, key, position }) => ({
                id,
                key,
                position: position && { x: position.x, y: position.y }
              })),
              edges: request.snapshot.edges.map(({ sourceKey, targetKey }) => ({
                sourceKey,
                targetKey
              }))
            }
          }
          if (!closed) worker.postMessage(message)
          return
        }
        let context = request.context
        if (context && 'signal' in context) {
          const wireContext = { ...context }
          delete wireContext.signal
          context = wireContext
        }
        const message: BrowserForceLayoutWireRequest = {
          ...request,
          snapshot: profile
            ? forceSnapshotDto(request.snapshot)
            : request.snapshot,
          ...(context === undefined ? {} : { context }),
          options: this.forceOptions,
          ...(profile ? { forceProfile: profile } : {})
        }
        if (closed) return
        assertSetupCurrent()
        worker.postMessage(message)
      } catch (error) {
        if (finish())
          reject(
            asError(error, 'Browser Worker layout request could not be cloned.')
          )
      }
    })
  }

  cancel(runId: number): void {
    const pending = this.compiling.get(runId)
    if (pending) {
      pending.cancelled = true
      this.compiling.delete(runId)
    }
    const active = this.activeRuns.get(runId)
    if (active === undefined) {
      return
    }

    active.cancel()
  }

  dispose(): void {
    this.disposed = true
    for (const pending of this.compiling.values()) pending.cancelled = true
    this.compiling.clear()
    for (const runId of [...this.activeRuns.keys()]) {
      this.cancel(runId)
    }
  }

  private createWorker(): BrowserWorkerLike {
    if (this.workerFactory !== undefined) {
      return this.workerFactory(new URL('./force-worker.js', import.meta.url))
    }

    return openWorker(
      'force-worker.js',
      'graphora-force-layout',
      () =>
        new Worker(new URL('./force-worker.js', import.meta.url), {
          type: 'module',
          name: 'graphora-force-layout'
        })
    )
  }
}

/**
 * Creates a force layout that runs in a bundled module Worker, so that the page
 * stays responsive. Call `dispose` when you no longer need it.
 */
export function createBrowserWorkerForceLayout<
  NodeData = unknown,
  EdgeData = unknown
>(
  options: BrowserWorkerForceLayoutOptions<NodeData, EdgeData> = {}
): GraphLayout<NodeData, EdgeData> & { cancel(): void; dispose(): void } {
  options = Object.freeze({ ...options })
  const transport = new BrowserWorkerForceLayoutTransport<NodeData, EdgeData>(
    options
  )

  return createWorkerLayout({
    name: options.name ?? 'force-worker',
    timeoutMs: options.timeoutMs,
    capabilities: transport.capabilities,
    transport
  })
}

function isBrowserForceLayoutResponse(
  value: unknown,
  runId: number
): value is BrowserForceLayoutResponse {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('type' in value) ||
    !('runId' in value)
  )
    return false
  const response = value as Record<string, unknown>
  if (response.runId !== runId) return false
  return response.type === 'result'
    ? 'result' in response
    : response.type === 'error' && typeof response.message === 'string'
}

/** @internal Validates and freezes a structured-cloned Worker result. */
export function freezeWorkerLayoutResult(result: unknown): LayoutResult {
  if (
    typeof result !== 'object' ||
    result === null ||
    !('positions' in result) ||
    !Array.isArray(result.positions)
  ) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  const candidate = result as {
    positions: unknown[]
    bounds?: unknown
    provenance?: unknown
    edgeRoutes?: unknown
    labelPlacements?: unknown
  }
  const positions = candidate.positions.map((value) => {
    if (typeof value !== 'object' || value === null)
      throw new Error('Browser Worker layout returned an invalid result.')
    const position = value as Record<string, unknown>
    const point = position.position as Record<string, unknown> | undefined
    const id = position.id
    if (
      (typeof id !== 'string' &&
        (typeof id !== 'number' || !Number.isFinite(id))) ||
      typeof position.key !== 'string' ||
      point === undefined ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      (position.outward !== undefined && !Number.isFinite(position.outward))
    ) {
      throw new Error('Browser Worker layout returned an invalid result.')
    }
    return Object.freeze({
      id,
      key: position.key,
      position: Object.freeze({ x: point.x as number, y: point.y as number }),
      ...(position.outward === undefined
        ? {}
        : { outward: position.outward as number })
    })
  })
  const bounds =
    candidate.bounds === null ? null : freezeBounds(candidate.bounds)
  const provenance =
    candidate.provenance === undefined
      ? undefined
      : freezeLayoutGeometryProvenance(
          candidate.provenance as LayoutGeometryProvenance
        )
  const edgeRoutes = freezeArtifactUpdate<LayoutEdgeRoute>(
    candidate.edgeRoutes,
    freezeEdgeRoute
  )
  const labelPlacements = freezeArtifactUpdate<LayoutLabelPlacement>(
    candidate.labelPlacements,
    freezeLabelPlacement
  )
  return Object.freeze({
    positions: Object.freeze(positions),
    bounds,
    ...(provenance === undefined ? {} : { provenance }),
    ...(edgeRoutes === undefined ? {} : { edgeRoutes }),
    ...(labelPlacements === undefined ? {} : { labelPlacements })
  })
}

function freezeArtifactUpdate<T>(
  value: unknown,
  freezeItem: (value: unknown) => T
): LayoutArtifactUpdate<T> | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || !('mode' in value)) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  const update = value as Record<string, unknown>
  if (update.mode === 'clear') return Object.freeze({ mode: 'clear' })
  if (update.mode !== 'replace' || !Array.isArray(update.items)) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  return Object.freeze({
    mode: 'replace',
    items: Object.freeze(update.items.map(freezeItem))
  })
}

function freezeEdgeRoute(value: unknown): LayoutEdgeRoute {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  const route = value as Record<string, unknown>
  if (
    (typeof route.id !== 'string' &&
      (typeof route.id !== 'number' || !Number.isFinite(route.id))) ||
    typeof route.key !== 'string' ||
    route.kind !== 'polyline' ||
    !Array.isArray(route.points) ||
    route.points.length < 2
  ) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  const points = route.points.map(freezeUnknownPoint)
  return Object.freeze({
    id: route.id,
    key: route.key,
    kind: 'polyline',
    points: Object.freeze(points)
  })
}

function freezeLabelPlacement(value: unknown): LayoutLabelPlacement {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  const placement = value as Record<string, unknown>
  if (
    typeof placement.id !== 'string' ||
    placement.id.length === 0 ||
    (placement.ownerType !== 'node' && placement.ownerType !== 'edge') ||
    (typeof placement.ownerId !== 'string' &&
      (typeof placement.ownerId !== 'number' ||
        !Number.isFinite(placement.ownerId))) ||
    typeof placement.ownerKey !== 'string'
  ) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  return Object.freeze({
    id: placement.id,
    ownerType: placement.ownerType,
    ownerId: placement.ownerId,
    ownerKey: placement.ownerKey,
    center: freezeUnknownPoint(placement.center)
  })
}

function freezeUnknownPoint(value: unknown): {
  readonly x: number
  readonly y: number
} {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  const point = value as Record<string, unknown>
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new Error('Browser Worker layout returned an invalid result.')
  }
  return Object.freeze({ x: point.x as number, y: point.y as number })
}

function freezeBounds(value: unknown): LayoutResult['bounds'] {
  if (typeof value !== 'object' || value === null)
    throw new Error('Browser Worker layout returned an invalid result.')
  const bounds = value as Record<string, unknown>
  for (const key of ['minX', 'minY', 'maxX', 'maxY', 'width', 'height']) {
    if (!Number.isFinite(bounds[key]))
      throw new Error('Browser Worker layout returned an invalid result.')
  }
  return Object.freeze({
    minX: bounds.minX as number,
    minY: bounds.minY as number,
    maxX: bounds.maxX as number,
    maxY: bounds.maxY as number,
    width: bounds.width as number,
    height: bounds.height as number
  })
}

function asError(value: unknown, fallback: string): Error {
  return value instanceof Error ? value : new Error(fallback)
}
