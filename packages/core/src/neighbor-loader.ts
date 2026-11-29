import { invalidGraph } from './errors.js'
import type { GraphStore } from './graph-store.js'
import type { GraphId, GraphNode, RawGraph } from './types.js'
import {
  reconcileGraph,
  type GraphReconciliationResult
} from './reconciliation.js'
import { isValidGraphId, normalizeGraphId } from './ids.js'

export interface NeighborRequestContext {
  readonly nodeId: GraphId
  readonly requestId: number
  readonly signal: AbortSignal
}

export interface NeighborPlacementContext extends NeighborRequestContext {
  readonly addedNodeIds: readonly GraphId[]
  readonly result: GraphReconciliationResult
  readonly isCurrent: () => boolean
}

export interface NeighborLoadState {
  readonly nodeId: GraphId
  readonly requestId: number
  readonly status: 'loading' | 'success' | 'error' | 'cancelled'
  readonly dataCommitted: boolean
  readonly result?: GraphReconciliationResult
  readonly error?: unknown
  readonly phase?: 'transport' | 'validation' | 'commit' | 'placement'
  readonly reason?: 'cancelled' | 'superseded' | 'source-changed' | 'disposed'
}

export interface NeighborLoaderOptions<N = unknown, E = unknown> {
  readonly store: GraphStore<N, E>
  readonly transport: (
    context: NeighborRequestContext
  ) => RawGraph<N, E> | PromiseLike<RawGraph<N, E>>
  readonly place?: (
    context: NeighborPlacementContext
  ) => void | PromiseLike<void>
  readonly maxConcurrent?: number
  readonly maxStates?: number
  readonly maxResponseNodes?: number
  readonly maxResponseEdges?: number
}

export interface NeighborLoader {
  readonly load: (nodeId: GraphId) => Promise<NeighborLoadState>
  readonly retry: (nodeId: GraphId) => Promise<NeighborLoadState>
  readonly cancel: (nodeId: GraphId) => boolean
  readonly getState: (nodeId: GraphId) => NeighborLoadState | undefined
  readonly getPendingCount: () => number
  readonly dispose: () => void
}

/** Bounded app-owned neighbor transport with atomic upsert and stale-response rejection. */
export function createNeighborLoader<N = unknown, E = unknown>(
  options: NeighborLoaderOptions<N, E>
): NeighborLoader {
  if (
    !options ||
    typeof options !== 'object' ||
    typeof options.transport !== 'function'
  )
    invalidGraph('transport', 'A neighbor transport callback is required.')
  if (options.place !== undefined && typeof options.place !== 'function')
    invalidGraph('place', 'Placement must be a callback.')
  const {
    store,
    transport,
    place,
    maxConcurrent = 4,
    maxStates = 1000,
    maxResponseNodes = 1000,
    maxResponseEdges = 5000
  } = options
  for (const [name, value, minimum] of [
    ['maxConcurrent', maxConcurrent, 1],
    ['maxStates', maxStates, 1],
    ['maxResponseNodes', maxResponseNodes, 0],
    ['maxResponseEdges', maxResponseEdges, 0]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < minimum)
      invalidGraph(
        name,
        'Neighbor loading limits must be bounded nonnegative safe integers (capacity/state limits positive).'
      )
  }
  if (maxStates < maxConcurrent)
    invalidGraph(
      'maxStates',
      'State capacity must cover concurrent request capacity.'
    )
  type Request = {
    readonly key: string
    readonly nodeId: GraphId
    readonly requestId: number
    readonly controller: AbortController
    readonly promise: Promise<NeighborLoadState>
    readonly resolve: (state: NeighborLoadState) => void
    anchor: GraphNode<N> | undefined
    settled: boolean
    started: boolean
    applying: boolean
    dataCommitted: boolean
    result?: GraphReconciliationResult
    commitVersion?: number
  }
  const states = new Map<string, NeighborLoadState>()
  const active = new Map<string, Request>()
  const pending = new Set<Request>()
  let disposed = false,
    sequence = 0
  const isCurrent = (request: Request) =>
    !disposed &&
    !request.settled &&
    active.get(request.key) === request &&
    !request.controller.signal.aborted &&
    store.getNode(request.nodeId) === request.anchor
  const finish = (
    request: Request,
    status: NeighborLoadState['status'],
    details: Partial<NeighborLoadState> = {}
  ) => {
    if (request.settled) return
    request.settled = true
    if (active.get(request.key) === request) active.delete(request.key)
    const state: NeighborLoadState = Object.freeze({
      nodeId: request.nodeId,
      requestId: request.requestId,
      status,
      dataCommitted: request.dataCommitted,
      ...(request.result ? { result: request.result } : {}),
      ...details
    })
    if (!disposed) states.set(request.key, state)
    request.resolve(state)
  }
  const cancelRequest = (
    request: Request,
    reason: NeighborLoadState['reason']
  ) => {
    // Queued work has no transport or placement to keep the slot occupied.
    if (!request.started) pending.delete(request)
    if (request.applying && store.snapshot().version !== request.commitVersion)
      request.dataCommitted = true
    finish(request, 'cancelled', { reason })
    // Resolve/remove ownership before abort listeners can reenter the loader.
    request.controller.abort()
  }
  const unsubscribe = store.onAny((event) => {
    const positionsOnly =
      (event.type === 'graph:changed' && event.reason === 'position:update') ||
      (event.type === 'graph:batch-applied' &&
        event.reasons.length > 0 &&
        event.reasons.every((reason) => reason === 'position:update'))
    // Drag/layout changes do not supersede a data request. Rebind only a
    // position-only publication whose content and lifetime are still current.
    if (positionsOnly && event.version === store.snapshot().version) {
      for (const request of active.values()) {
        const current = store.getNode(request.nodeId),
          before = request.anchor
        if (
          !request.applying &&
          current &&
          before &&
          current.id === before.id &&
          current.label === before.label &&
          Object.is(current.data, before.data) &&
          current.attributes === before.attributes
        )
          request.anchor = current
      }
    }
    if (event.type !== 'graph:changed') return
    for (const request of [...active.values()])
      if (!request.applying && store.getNode(request.nodeId) !== request.anchor)
        cancelRequest(request, 'source-changed')
  })
  const run = async (request: Request) => {
    let phase: NonNullable<NeighborLoadState['phase']> = 'transport'
    try {
      if (!isCurrent(request)) return
      request.started = true
      const input = await transport(
        Object.freeze({
          nodeId: request.nodeId,
          requestId: request.requestId,
          signal: request.controller.signal
        })
      )
      if (!isCurrent(request)) return
      phase = 'validation'
      if (
        !input ||
        !Array.isArray(input.nodes) ||
        (input.edges !== undefined && !Array.isArray(input.edges))
      )
        invalidGraph('response', 'Neighbor transport must return RawGraph.')
      if (
        input.nodes.length > maxResponseNodes ||
        (input.edges?.length ?? 0) > maxResponseEdges
      )
        invalidGraph(
          'response',
          'Neighbor response exceeds configured item limits.'
        )
      if (!isCurrent(request)) return
      phase = 'commit'
      const version = store.snapshot().version
      request.commitVersion = version
      request.applying = true
      try {
        request.result = reconcileGraph(store, input, { mode: 'upsert' })
        request.dataCommitted = true
      } catch (error) {
        request.dataCommitted = store.snapshot().version !== version
        if (!request.dataCommitted) phase = 'validation'
        throw error
      } finally {
        request.applying = false
        request.anchor = store.getNode(request.nodeId)
      }
      if (!isCurrent(request) || request.anchor === undefined) {
        cancelRequest(request, 'source-changed')
        return
      }
      if (place && request.result.addedNodeIds.length) {
        phase = 'placement'
        await place(
          Object.freeze({
            nodeId: request.nodeId,
            requestId: request.requestId,
            signal: request.controller.signal,
            addedNodeIds: request.result.addedNodeIds,
            result: request.result,
            isCurrent: () => isCurrent(request)
          })
        )
      }
      if (isCurrent(request)) finish(request, 'success')
    } catch (error) {
      if (!request.settled) finish(request, 'error', { error, phase })
    } finally {
      pending.delete(request)
      if (!request.settled) cancelRequest(request, 'source-changed')
    }
  }
  const load = (nodeId: GraphId): Promise<NeighborLoadState> => {
    if (disposed) invalidGraph('disposed', 'Neighbor loader is disposed.')
    if (!isValidGraphId(nodeId))
      invalidGraph('nodeId', 'Expected an existing root ID.')
    const node = store.getNode(nodeId)
    if (!node) invalidGraph('nodeId', 'Neighbor root does not exist.')
    const key = normalizeGraphId(nodeId),
      previous = active.get(key)
    if (previous) return previous.promise
    if (pending.size >= maxConcurrent)
      invalidGraph(
        'capacity',
        'Neighbor transport capacity exhausted; wait for outstanding work to settle.'
      )
    if (!states.has(key) && states.size >= maxStates) {
      const candidate = [...states.keys()].find(
        (candidateKey) => !active.has(candidateKey)
      )
      if (candidate === undefined)
        invalidGraph('capacity', 'Neighbor state capacity exhausted.')
      states.delete(candidate)
    }
    let resolve!: (state: NeighborLoadState) => void
    const promise = new Promise<NeighborLoadState>((callback) => {
      resolve = callback
    })
    const request: Request = {
      key,
      nodeId: node.id,
      requestId: ++sequence,
      controller: new AbortController(),
      promise,
      resolve,
      anchor: node,
      settled: false,
      started: false,
      applying: false,
      dataCommitted: false
    }
    active.set(key, request)
    pending.add(request)
    states.set(
      key,
      Object.freeze({
        nodeId: node.id,
        requestId: request.requestId,
        status: 'loading',
        dataCommitted: false
      })
    )
    void Promise.resolve().then(() => run(request))
    return promise
  }
  const cancel = (nodeId: GraphId): boolean => {
    if (!isValidGraphId(nodeId)) return false
    const request = active.get(normalizeGraphId(nodeId))
    if (!request) return false
    cancelRequest(request, 'cancelled')
    return true
  }
  return Object.freeze({
    load,
    retry: (nodeId: GraphId) => {
      const previous = isValidGraphId(nodeId)
        ? active.get(normalizeGraphId(nodeId))
        : undefined
      if (previous) cancelRequest(previous, 'superseded')
      return load(nodeId)
    },
    cancel,
    getState: (nodeId: GraphId) =>
      isValidGraphId(nodeId) ? states.get(normalizeGraphId(nodeId)) : undefined,
    getPendingCount: () => pending.size,
    dispose: () => {
      if (disposed) return
      disposed = true
      unsubscribe()
      for (const request of [...active.values()])
        cancelRequest(request, 'disposed')
      states.clear()
    }
  })
}
