import { openWorker } from './open-worker.js'
import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import { createLayoutAbortError } from './abort-error.js'
import {
  freezeWorkerLayoutResult,
  type BrowserWorkerLike
} from './browser-worker.js'
import {
  HierarchicalLayout,
  type HierarchicalLayoutOptions
} from './hierarchical.js'
import {
  IncrementalLayout,
  type IncrementalLayoutOptions
} from './incremental.js'
import type { LayoutCapabilities, LayoutResult } from './types.js'
import type { WorkerLayout } from './worker.js'
import {
  createWorkerLayout,
  type WorkerLayoutRequest,
  type WorkerLayoutTransport
} from './worker.js'
import {
  LAYOUT_WORKER_PROTOCOL,
  createLayoutWorkerInput,
  isLayoutWorkerResponse,
  type LayoutWorkerFields,
  type LayoutWorkerPlainValue,
  type LayoutWorkerRunMessage
} from './worker-protocol.js'

/**
 * `per-run`: every run gets its own Worker, terminated on result, error,
 * cancel, timeout, supersession and dispose. Terminating stops CPU work.
 *
 * `shared`: one Worker is reused across runs and only terminated on dispose.
 * Cancel sends a protocol `cancel` message and rejects locally; the Worker
 * stops computing only when its handler yields and observes its signal. Late
 * replies are ignored by run id, which is not the same as stopped CPU work.
 */
export type BrowserLayoutWorkerOwnership = 'per-run' | 'shared'

export interface BrowserWorkerLayoutOptions<N = unknown, E = unknown> {
  readonly name?: string
  readonly timeoutMs?: number
  /**
   * Application-owned factory. Keep the `new Worker(new URL(…,
   * import.meta.url), { type: 'module' })` call in application source so the
   * bundler emits the Worker chunk.
   */
  readonly createWorker: () => BrowserWorkerLike
  readonly ownership?: BrowserLayoutWorkerOwnership
  /** Plain options sent with every run, validated before the first post. */
  readonly options?: LayoutWorkerPlainValue
  /** Main-thread accessor compiling business data to scalars per node. */
  readonly nodeFields?: (node: GraphNode<N>) => LayoutWorkerFields
  readonly edgeFields?: (edge: GraphEdge<E>) => LayoutWorkerFields
  /** Whether the Worker layout uses measured node geometry. Default `ignored`. */
  readonly nodeGeometry?: LayoutCapabilities['nodeGeometry']
  /**
   * What else the Worker layout can do, such as `edgeRoutes` or `groups`. The
   * engine then hands over the data for it.
   */
  readonly capabilities?: Omit<
    LayoutCapabilities,
    'abortSignal' | 'nodeGeometry'
  >
  /** Results that move these keys are rejected: fixed/controlled always win. */
  readonly protectedNodeKeys?: readonly string[]
}

interface WorkerSlot {
  readonly worker: BrowserWorkerLike
  failure?: Error
  detach(): void
}

interface ActiveRun {
  readonly slot: WorkerSlot
  readonly nodeIds: ReadonlyMap<string, unknown>
  settle(outcome: { result: LayoutResult } | { error: Error }): void
}

/**
 * Generic transport for app-owned or package-owned layout Workers that speak
 * the `graphora-layout-worker/1` protocol (see `serveLayoutWorker`).
 */
export class BrowserWorkerLayoutTransport<
  N = unknown,
  E = unknown
> implements WorkerLayoutTransport<N, E> {
  readonly ownership: BrowserLayoutWorkerOwnership
  readonly capabilities: LayoutCapabilities
  private readonly options: BrowserWorkerLayoutOptions<N, E>
  private readonly plainOptions?: LayoutWorkerPlainValue
  private readonly protectedKeys: ReadonlySet<string>
  private readonly active = new Map<number, ActiveRun>()
  private setup?: { readonly runId: number; cancellation?: Error }
  private shared?: WorkerSlot
  private disposed = false

  constructor(options: BrowserWorkerLayoutOptions<N, E>) {
    if (!options || typeof options.createWorker !== 'function')
      throw new TypeError(
        'Browser Worker layout requires a createWorker factory.'
      )
    const ownership = options.ownership ?? 'per-run'
    if (ownership !== 'per-run' && ownership !== 'shared')
      throw new TypeError(
        'Browser Worker layout ownership must be per-run or shared.'
      )
    this.options = options
    this.ownership = ownership
    // Validate options once so DataCloneError cannot surface later.
    this.plainOptions =
      options.options === undefined
        ? undefined
        : createLayoutWorkerInput(
            { version: 0, nodes: [], edges: [], bounds: null },
            undefined,
            { options: options.options }
          ).options
    this.protectedKeys = new Set(options.protectedNodeKeys ?? [])
    this.capabilities = Object.freeze({
      ...options.capabilities,
      abortSignal: true,
      nodeGeometry: options.nodeGeometry ?? 'ignored'
    })
  }

  /** Number of Workers this transport currently owns (0 or 1 when shared). */
  get workerCount(): number {
    if (this.ownership === 'shared') return this.shared === undefined ? 0 : 1
    return this.active.size
  }

  run(request: WorkerLayoutRequest<N, E>): Promise<LayoutResult> {
    if (this.disposed)
      return Promise.reject(new Error('Browser Worker layout is disposed.'))
    const signal = request.context?.signal
    if (signal?.aborted)
      return Promise.reject(
        createLayoutAbortError(
          'Browser Worker layout request was aborted.',
          'cancelled'
        )
      )
    const setup: NonNullable<typeof this.setup> = { runId: request.runId }
    this.setup = setup
    const setupFailure = () =>
      setup.cancellation ??
      (this.disposed
        ? createLayoutAbortError(
            'Browser Worker layout is disposed.',
            'destroyed'
          )
        : signal?.aborted
          ? createLayoutAbortError(
              'Browser Worker layout request was aborted.',
              'cancelled'
            )
          : this.setup !== setup
            ? createLayoutAbortError(
                'Browser Worker layout run was superseded.',
                'superseded'
              )
            : undefined)
    const clearSetup = () => {
      if (this.setup === setup) this.setup = undefined
    }

    let message: LayoutWorkerRunMessage
    try {
      for (const runId of [...this.active.keys()]) {
        if (setupFailure() !== undefined) break
        this.cancelActive(
          runId,
          createLayoutAbortError(
            'Browser Worker layout run was canceled.',
            'superseded'
          )
        )
      }
      const failure = setupFailure()
      if (failure !== undefined) throw failure
      message = {
        protocol: LAYOUT_WORKER_PROTOCOL,
        type: 'run',
        runId: request.runId,
        layoutName: request.layoutName,
        input: createLayoutWorkerInput(
          request.snapshot,
          request.context,
          {
            nodeFields: this.options.nodeFields,
            edgeFields: this.options.edgeFields,
            options: undefined
          },
          () => setupFailure() === undefined
        )
      }
      if (this.plainOptions !== undefined)
        message = {
          ...message,
          input: { ...message.input, options: this.plainOptions }
        }
    } catch (error) {
      clearSetup()
      return Promise.reject(asError(error))
    }

    return new Promise<LayoutResult>((resolve, reject) => {
      let slot: WorkerSlot
      const existing = this.shared
      try {
        const priorFailure = setupFailure()
        if (priorFailure !== undefined) throw priorFailure
        slot = existing ?? this.createSlot(setupFailure)
        const error = setupFailure() ?? slot.failure
        if (error !== undefined) {
          if (slot !== existing) this.releaseUnclaimedSlot(slot)
          throw error
        }
        if (this.ownership === 'shared') this.shared = slot
      } catch (error) {
        reject(asError(error))
        return
      } finally {
        clearSetup()
      }
      let settled = false
      const onAbort = (): void => {
        this.cancel(
          request.runId,
          createLayoutAbortError(
            'Browser Worker layout request was aborted.',
            'cancelled'
          )
        )
      }
      const run: ActiveRun = {
        slot,
        nodeIds: new Map(
          message.input.snapshot.nodes.map((node) => [node.key, node.id])
        ),
        settle: (outcome) => {
          if (settled) return
          settled = true
          signal?.removeEventListener('abort', onAbort)
          if (this.active.get(request.runId) === run)
            this.active.delete(request.runId)
          try {
            if (this.ownership === 'per-run') this.releaseSlot(slot)
            if ('result' in outcome) resolve(outcome.result)
            else reject(outcome.error)
          } catch (error) {
            reject('error' in outcome ? outcome.error : asError(error))
          }
        }
      }
      this.active.set(request.runId, run)
      try {
        signal?.addEventListener('abort', onAbort, { once: true })
        if (signal?.aborted) onAbort()
        if (!settled) slot.worker.postMessage(message)
      } catch (error) {
        run.settle({
          error: asError(
            error,
            'Browser Worker layout request could not be cloned.'
          )
        })
      }
    })
  }

  cancel(
    runId: number,
    error: Error = createLayoutAbortError(
      'Browser Worker layout run was canceled.',
      'cancelled'
    )
  ): void {
    if (this.setup?.runId === runId) this.setup.cancellation = error
    this.cancelActive(runId, error)
  }

  private cancelActive(runId: number, error: Error): void {
    const run = this.active.get(runId)
    if (run === undefined) return
    run.settle({ error })
    if (run.slot === this.shared) {
      try {
        run.slot.worker.postMessage({
          protocol: LAYOUT_WORKER_PROTOCOL,
          type: 'cancel',
          runId
        })
      } catch {
        /* the local rejection below stays authoritative */
      }
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const runId of [...this.active.keys()])
      this.cancel(
        runId,
        createLayoutAbortError(
          'Browser Worker layout was disposed.',
          'destroyed'
        )
      )
    if (this.shared !== undefined) {
      const slot = this.shared
      this.shared = undefined
      this.releaseSlot(slot)
    }
  }

  private createSlot(setupFailure: () => Error | undefined): WorkerSlot {
    const worker = this.options.createWorker()
    if (
      !worker ||
      typeof worker.postMessage !== 'function' ||
      typeof worker.terminate !== 'function'
    )
      throw new TypeError('createWorker must return a Worker-like object.')
    const removable = worker as BrowserWorkerLike & {
      removeEventListener?(type: string, listener: EventListener): void
    }
    const runsOnSlot = (): ActiveRun[] =>
      [...this.active.values()].filter((run) => run.slot === slot)
    const failSlot = (error: Error): void => {
      slot.failure ??= error
      for (const run of runsOnSlot()) run.settle({ error })
      if (this.shared === slot) {
        this.shared = undefined
        this.releaseSlot(slot)
      }
    }
    const onMessage = (event: MessageEvent<unknown>): void => {
      const data = event.data
      if (!isLayoutWorkerResponse(data)) {
        failSlot(
          new Error('Browser Worker layout returned an invalid response.')
        )
        return
      }
      const run = this.active.get(data.runId)
      // Late replies for canceled, superseded or timed-out runs are dropped.
      if (run === undefined || run.slot !== slot) return
      if (data.type === 'error') {
        run.settle({ error: new Error(data.message) })
        return
      }
      if (data.type === 'cancelled') {
        run.settle({
          error: createLayoutAbortError(
            'Browser Worker layout run was canceled.',
            'cancelled'
          )
        })
        return
      }
      try {
        run.settle({ result: this.validateResult(data.result, run) })
      } catch (error) {
        run.settle({
          error: asError(
            error,
            'Browser Worker layout returned an invalid result.'
          )
        })
      }
    }
    const onError = (event: ErrorEvent): void => {
      event.preventDefault?.()
      failSlot(new Error(event.message || 'Browser Worker layout failed.'))
    }
    const onMessageError = (): void => {
      failSlot(
        new Error('Browser Worker layout returned an unreadable message.')
      )
    }
    const slot: WorkerSlot = {
      worker,
      detach() {
        removable.removeEventListener?.('message', onMessage as EventListener)
        removable.removeEventListener?.('error', onError as EventListener)
        removable.removeEventListener?.('messageerror', onMessageError)
      }
    }
    const assertSetupCurrent = () => {
      const failure = setupFailure()
      if (failure !== undefined) throw failure
      if (slot.failure !== undefined) throw slot.failure
    }
    try {
      assertSetupCurrent()
      worker.addEventListener('message', onMessage)
      assertSetupCurrent()
      worker.addEventListener('error', onError)
      assertSetupCurrent()
      worker.addEventListener('messageerror', onMessageError)
    } catch (error) {
      try {
        this.releaseUnclaimedSlot(slot)
      } catch {
        // The original listener registration error takes precedence.
      }
      throw error
    }
    return slot
  }

  private releaseUnclaimedSlot(slot: WorkerSlot): void {
    if (slot.worker === this.shared?.worker) slot.detach()
    else this.releaseSlot(slot)
  }

  private releaseSlot(slot: WorkerSlot): void {
    try {
      slot.detach()
    } finally {
      slot.worker.terminate()
    }
  }

  private validateResult(value: unknown, run: ActiveRun): LayoutResult {
    const result = freezeWorkerLayoutResult(value)
    const seen = new Set<string>()
    for (const position of result.positions) {
      if (
        !run.nodeIds.has(position.key) ||
        run.nodeIds.get(position.key) !== position.id
      )
        throw new Error(
          `Browser Worker layout returned unknown node ${JSON.stringify(position.key)}.`
        )
      if (seen.has(position.key))
        throw new Error(
          `Browser Worker layout returned node ${JSON.stringify(position.key)} twice.`
        )
      seen.add(position.key)
      if (this.protectedKeys.has(position.key))
        throw new Error(
          `Browser Worker layout tried to move protected node ${JSON.stringify(position.key)}.`
        )
    }
    return result
  }
}

export type BrowserWorkerLayout<N = unknown, E = unknown> = Pick<
  WorkerLayout<N, E>,
  keyof WorkerLayout<N, E>
> & {
  readonly transport: BrowserWorkerLayoutTransport<N, E>
}

/**
 * Run an application-owned layout in a real module Worker. The application
 * owns the returned layout and must call `dispose()`; engine destruction does
 * not dispose a layout that may be shared.
 */
export function createBrowserWorkerLayout<N = unknown, E = unknown>(
  options: BrowserWorkerLayoutOptions<N, E>
): BrowserWorkerLayout<N, E> {
  const transport = new BrowserWorkerLayoutTransport<N, E>(options)
  const layout: Pick<
    WorkerLayout<N, E>,
    keyof WorkerLayout<N, E>
  > = createWorkerLayout<N, E>({
    name: options.name ?? 'custom-worker',
    timeoutMs: options.timeoutMs,
    capabilities: transport.capabilities,
    transport
  })
  return Object.assign(layout, { transport })
}

export interface BrowserWorkerIncrementalLayoutOptions extends IncrementalLayoutOptions {
  readonly name?: string
  readonly timeoutMs?: number
  readonly ownership?: BrowserLayoutWorkerOwnership
  /** Override for tests or custom hosting; defaults to the bundled Worker. */
  readonly createWorker?: () => BrowserWorkerLike
}

/**
 * Off-main-thread variant of `IncrementalLayout`. Only identities, finite
 * coordinates, topology, measured geometry and validated plain options cross
 * the boundary. Fixed and controlled keys are protected on return.
 */
export function createBrowserWorkerIncrementalLayout<N = unknown, E = unknown>(
  options: BrowserWorkerIncrementalLayoutOptions = {}
): BrowserWorkerLayout<N, E> {
  const { name, timeoutMs, ownership, createWorker, ...incremental } = options
  // Validate on the caller thread; the Worker re-normalizes the same plain copy.
  new IncrementalLayout(incremental).dispose()
  const plain = JSON.parse(
    JSON.stringify(incremental)
  ) as LayoutWorkerPlainValue
  return createBrowserWorkerLayout<N, E>({
    name: name ?? 'incremental-worker',
    timeoutMs,
    ownership,
    options: plain,
    nodeGeometry: 'optional',
    protectedNodeKeys: [
      ...(incremental.fixedNodeKeys ?? []),
      ...(incremental.controlledNodeKeys ?? [])
    ],
    createWorker:
      createWorker ??
      (() =>
        openWorker(
          'incremental-worker.js',
          'graphora-incremental-layout',
          () =>
            new Worker(new URL('./incremental-worker.js', import.meta.url), {
              type: 'module',
              name: 'graphora-incremental-layout'
            })
        ))
  })
}

export interface BrowserWorkerHierarchicalLayoutOptions extends HierarchicalLayoutOptions {
  readonly name?: string
  readonly timeoutMs?: number
  readonly ownership?: BrowserLayoutWorkerOwnership
  /** Override for tests or custom hosting; defaults to the bundled Worker. */
  readonly createWorker?: () => BrowserWorkerLike
}

/**
 * The hierarchical layout in a Worker, so that a large graph does not stop the
 * page while it is arranged. The result is the same as on the main thread. The
 * application owns the returned layout and must call `dispose()`.
 */
export function createBrowserWorkerHierarchicalLayout<N = unknown, E = unknown>(
  options: BrowserWorkerHierarchicalLayoutOptions = {}
): BrowserWorkerLayout<N, E> {
  const { name, timeoutMs, ownership, createWorker, ...hierarchical } = options
  const layout = new HierarchicalLayout(hierarchical)
  const { nodeGeometry, ...capabilities } = layout.capabilities
  return createBrowserWorkerLayout<N, E>({
    name: name ?? 'hierarchical-worker',
    timeoutMs,
    ownership,
    options: JSON.parse(layout.configurationKey) as LayoutWorkerPlainValue,
    nodeGeometry,
    capabilities,
    createWorker:
      createWorker ??
      (() =>
        openWorker(
          'hierarchical-worker.js',
          'graphora-hierarchical-layout',
          () =>
            new Worker(new URL('./hierarchical-worker.js', import.meta.url), {
              type: 'module',
              name: 'graphora-hierarchical-layout'
            })
        ))
  })
}

function asError(
  value: unknown,
  fallback = 'Browser Worker layout failed.'
): Error {
  return value instanceof Error ? value : new Error(fallback)
}
