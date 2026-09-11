import type {
  GraphLayout,
  LayoutArtifactUpdate,
  LayoutEdgeRoute,
  LayoutGeometryProvenance,
  LayoutLabelPlacement,
  LayoutResult
} from './types.js'
import { freezeLayoutGeometryProvenance } from './geometry.js'
import {
  createForceLayout,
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

export interface BrowserWorkerForceLayoutOptions extends ForceLayoutOptions {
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
}

export class BrowserWorkerForceLayoutTransport<
  NodeData = unknown,
  EdgeData = unknown
> implements WorkerLayoutTransport<NodeData, EdgeData> {
  private readonly forceOptions: ResolvedForceLayoutOptions
  private readonly workerFactory?: BrowserWorkerFactory
  private readonly activeRuns = new Map<number, ActiveWorkerRun>()
  private disposed = false

  constructor(options: BrowserWorkerForceLayoutOptions = {}) {
    this.forceOptions = createForceLayout(options).options
    this.workerFactory = options.workerFactory
  }

  run(request: WorkerLayoutRequest<NodeData, EdgeData>): Promise<LayoutResult> {
    if (this.disposed) {
      return Promise.reject(new Error('Browser Worker layout is disposed.'))
    }

    return new Promise<LayoutResult>((resolve, reject) => {
      const worker = this.createWorker()
      const finish = (): boolean => {
        if (!this.activeRuns.has(request.runId)) return false
        this.activeRuns.delete(request.runId)
        worker.terminate()
        return true
      }

      this.activeRuns.set(request.runId, { worker, reject })
      worker.addEventListener('message', (event) => {
        if (!isBrowserForceLayoutResponse(event.data, request.runId)) {
          if (finish())
            reject(
              new Error('Browser Worker layout returned an invalid response.')
            )
          return
        }

        if (!finish()) return
        if (event.data.type === 'error') {
          reject(new Error(event.data.message))
          return
        }

        try {
          resolve(freezeWorkerLayoutResult(event.data.result))
        } catch (error) {
          reject(
            asError(error, 'Browser Worker layout returned an invalid result.')
          )
        }
      })
      worker.addEventListener('error', (event) => {
        if (finish())
          reject(new Error(event.message || 'Browser Worker layout failed.'))
      })
      worker.addEventListener('messageerror', () => {
        if (finish())
          reject(
            new Error('Browser Worker layout returned an unreadable message.')
          )
      })

      const message: BrowserForceLayoutRequest<NodeData, EdgeData> = {
        ...request,
        options: this.forceOptions
      }
      try {
        worker.postMessage(message)
      } catch (error) {
        finish()
        reject(
          asError(error, 'Browser Worker layout request could not be cloned.')
        )
      }
    })
  }

  cancel(runId: number): void {
    const active = this.activeRuns.get(runId)
    if (active === undefined) {
      return
    }

    this.activeRuns.delete(runId)
    active.worker.terminate()
    active.reject(new Error('Browser Worker layout run was canceled.'))
  }

  dispose(): void {
    this.disposed = true
    for (const runId of [...this.activeRuns.keys()]) {
      this.cancel(runId)
    }
  }

  private createWorker(): BrowserWorkerLike {
    if (this.workerFactory !== undefined) {
      return this.workerFactory(new URL('./force-worker.js', import.meta.url))
    }

    return new Worker(new URL('./force-worker.js', import.meta.url), {
      type: 'module',
      name: 'graphora-force-layout'
    })
  }
}

export function createBrowserWorkerForceLayout<
  NodeData = unknown,
  EdgeData = unknown
>(
  options: BrowserWorkerForceLayoutOptions = {}
): GraphLayout<NodeData, EdgeData> & { cancel(): void; dispose(): void } {
  const transport = new BrowserWorkerForceLayoutTransport<NodeData, EdgeData>(
    options
  )

  return createWorkerLayout({
    name: options.name ?? 'force-worker',
    timeoutMs: options.timeoutMs,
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

function freezeWorkerLayoutResult(result: unknown): LayoutResult {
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
      !Number.isFinite(point.y)
    ) {
      throw new Error('Browser Worker layout returned an invalid result.')
    }
    return Object.freeze({
      id,
      key: position.key,
      position: Object.freeze({ x: point.x as number, y: point.y as number })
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
