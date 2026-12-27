import type { GraphId } from '@graphspotlight/core'
import {
  createIncrementalLayout,
  createLocalInsertionLayout,
  LocalInsertionFailure
} from '@graphspotlight/layouts/runtime'
import { worldToScreen } from '@graphspotlight/renderer/internal'
import {
  installGraphExtension,
  type GraphExtensionHandle
} from './extensions.js'
import type { GraphEngine, GraphEngineLayoutHandle } from './index.js'

import { normalize, equalPolicy, ids } from './layout-update-policy.js'
import type {
  LayoutUpdateOptions,
  LayoutUpdateRequest,
  LayoutUpdateStatus,
  LayoutUpdateState,
  LayoutUpdateController
} from './layout-update-policy.js'
export type {
  LayoutUpdateMode,
  LayoutUpdateLimits,
  LayoutUpdateInsertionOptions,
  LayoutUpdatePolicy,
  LayoutUpdateOptions,
  LayoutUpdateRequest,
  LayoutUpdateStatus,
  LayoutUpdateState,
  LayoutUpdateJob,
  LayoutUpdateController
} from './layout-update-policy.js'

interface Waiting {
  input: LayoutUpdateRequest | null
  readonly resolve: (state: LayoutUpdateState) => void
  readonly reject: (error: unknown) => void
  readonly binding: { cancel: (() => void) | null }
  cleanup?: () => void
}
interface Batch {
  readonly id: number
  readonly generation: number
  readonly policyRevision: number
  readonly mode: LayoutUpdateState['mode']
  readonly expectedPosition: number
  readonly additions: Map<string, GraphId>
  readonly waiting: Waiting[]
  kind: 'new-nodes' | 'local'
  settled: boolean
  queue?: ReturnType<typeof setTimeout>
  deadline?: ReturnType<typeof setTimeout>
  handle?: GraphEngineLayoutHandle
  solver?:
    | ReturnType<typeof createIncrementalLayout>
    | ReturnType<typeof createLocalInsertionLayout>
  ownRunId?: number
  layoutName: string
  acquiring?: boolean
  stop?: { status: LayoutUpdateStatus; reason: string }
  terminal?: LayoutUpdateState
  sourceVersion?: number
  viewVersion?: number | null
}
let controllerSequence = 0
const noCancel = () => {}

function describeUnplaced(keys: readonly string[]): string {
  const names = keys
    .slice(0, 3)
    .map((key) => JSON.stringify(key.slice(0, 64)))
    .join(', ')
  const rest = keys.length > 3 ? ` and ${keys.length - 3} more` : ''
  return (
    `Nodes without a position that this policy does not move: ${names}${rest}. ` +
    'Give them a position, or call startInitialLayout(engine, { rearrange: true }) first.'
  )
}

/** Explicit opt-in placement policy; configured/manual engine layouts are unchanged. */
export function createLayoutUpdateController<N = unknown, E = unknown>(
  engine: GraphEngine<N, E>,
  options: LayoutUpdateOptions = {}
): LayoutUpdateController {
  let policy = normalize(options)
  const automatic = () => policy.mode !== 'manual'
  const id = options.id ?? `layout-updates:${++controllerSequence}`
  if (typeof id !== 'string' || !id.trim() || id.length > 128)
    throw new TypeError('Expected a bounded extension ID.')
  if (
    options.onObserverError !== undefined &&
    typeof options.onObserverError !== 'function'
  )
    throw new TypeError('onObserverError must be a function.')
  let observerError = options.onObserverError
  let host: GraphEngine<N, E> | null = engine
  let enabled = false,
    disposed = false,
    generation = 0,
    sequence = 0,
    notifying = false
  let policyRevision = 0
  let pending: Batch | null = null,
    active: Batch | null = null
  let baseline = new Set<string>(),
    baselineReady = false
  /** New nodes that were hidden, so that they still need a place when shown. */
  const deferred = new Map<string, GraphId>()
  let batchVersion = -1,
    batchReasons: readonly string[] = []
  const listeners = new Set<(state: LayoutUpdateState) => void>()
  let stateBatch: number | null = null
  let state: LayoutUpdateState = Object.freeze({
    revision: 0,
    policyRevision,
    mode: policy.mode,
    status: 'idle',
    reason: null,
    message: null,
    sourceVersion: null,
    viewVersion: null,
    addedCount: 0,
    movedCount: 0,
    authoritativeCount: 0,
    hiddenCount: 0,
    outsideCount: null,
    addedNodeIds: Object.freeze([]),
    movedNodeIds: Object.freeze([])
  })
  const report = (error: unknown) => {
    try {
      if (observerError) observerError(error)
      else if (typeof globalThis.reportError === 'function')
        globalThis.reportError(error)
      else globalThis.console?.error(error)
    } catch {
      /* Observer reporting cannot revive or strand work. */
    }
  }
  const publish = (
    patch: Partial<LayoutUpdateState>,
    batch?: Batch
  ): LayoutUpdateState => {
    state = Object.freeze({
      ...state,
      mode: policy.mode,
      policyRevision,
      ...patch,
      revision: state.revision + 1
    })
    stateBatch = batch?.id ?? null
    const event = state
    if (notifying) return event
    notifying = true
    try {
      for (const listener of [...listeners]) {
        if (state !== event) break
        if (!listeners.has(listener)) continue
        try {
          listener(event)
        } catch (error) {
          report(error)
        }
      }
    } finally {
      notifying = false
    }
    return event
  }
  const fresh = (batch: Batch) =>
    !disposed &&
    enabled &&
    host !== null &&
    !batch.settled &&
    !batch.stop &&
    batch.generation === generation
  const finish = (
    batch: Batch,
    status: LayoutUpdateStatus,
    reason: string,
    failure?: { cause: unknown },
    patch: Partial<LayoutUpdateState> = {}
  ) => {
    if (batch.settled) return
    batch.settled = true
    if (pending === batch) pending = null
    if (active === batch) active = null
    clearTimeout(batch.queue)
    clearTimeout(batch.deadline)
    delete batch.queue
    delete batch.deadline
    const waiting = batch.waiting.splice(0)
    const handle = batch.handle,
      solver = batch.solver
    const candidateReport =
      solver && 'getReport' in solver ? solver.getReport() : undefined
    const insertion =
      candidateReport?.status === 'unrun' ? undefined : candidateReport
    delete batch.handle
    delete batch.solver
    const addedNodeIds = Object.freeze(
      [...batch.additions.values()].slice(0, 256)
    )
    batch.additions.clear()
    // Clear externally captured contexts before any observer/abort can reenter.
    const cleanups: Array<() => void> = []
    for (const request of waiting) {
      request.input = null
      request.binding.cancel = null
      if (request.cleanup) cleanups.push(request.cleanup)
      delete request.cleanup
    }
    const data = {
      status,
      reason,
      mode: batch.mode,
      policyRevision: batch.policyRevision,
      message: null,
      addedNodeIds,
      addedCount: addedNodeIds.length,
      movedCount: 0,
      movedNodeIds: Object.freeze([]),
      authoritativeCount: 0,
      hiddenCount: 0,
      outsideCount: null,
      sourceVersion: batch.sourceVersion ?? null,
      viewVersion: batch.viewVersion ?? null,
      insertion,
      ...patch
    }
    const terminal =
      stateBatch === batch.id && !disposed && batch.generation === generation
        ? publish(data, batch)
        : Object.freeze({ ...state, ...data })
    batch.terminal = terminal
    for (const cleanup of cleanups) {
      try {
        cleanup()
      } catch (caught) {
        report(caught)
      }
    }
    if (status !== 'applied' && status !== 'no-op') {
      try {
        handle?.cancel()
      } catch (caught) {
        report(caught)
      }
    }
    solver?.dispose()
    for (const request of waiting) {
      if (failure) request.reject(failure.cause)
      else request.resolve(terminal)
    }
  }
  const stop = (batch: Batch, status: LayoutUpdateStatus, reason: string) => {
    if (batch.settled || batch.stop) return
    if (!batch.handle && !batch.acquiring) {
      finish(batch, status, reason)
      return
    }
    batch.stop = { status, reason }
    if (active === batch) active = null
    clearTimeout(batch.deadline)
    delete batch.deadline
    // Await the Engine terminal: cancellation after publication is an applied
    // result, not a falsely reported rollback. The own handle settles promptly.
    try {
      batch.handle?.cancel()
    } catch (error) {
      report(error)
    }
  }
  const cancelAll = (
    reason: string,
    status: LayoutUpdateStatus = 'cancelled'
  ) => {
    const oldPending = pending,
      oldActive = active
    if (oldPending) stop(oldPending, status, reason)
    if (oldActive && oldActive !== oldPending) stop(oldActive, status, reason)
  }
  const currentRequests = (batch: Batch) => {
    for (const waiting of [...batch.waiting]) {
      const input = waiting.input
      if (!input || input.signal?.aborted) return false
      if (input.isCurrent !== undefined) {
        const valid = input.isCurrent()
        if (typeof valid !== 'boolean')
          throw new TypeError('isCurrent must return a boolean synchronously.')
        if (!valid) return false
      }
      if (!fresh(batch)) return false
    }
    return fresh(batch)
  }
  const flush = async (batch: Batch) => {
    if (!fresh(batch) || pending !== batch || host === null) return
    pending = null
    active = batch
    delete batch.queue
    const target = host
    const stalePlacement = new Error('Layout update placement became stale.')
    let authoritative = 0,
      hidden = 0
    try {
      if (!currentRequests(batch)) {
        finish(batch, 'stale', 'placement-context-changed')
        return
      }
      if (batch.expectedPosition !== target.getPositionRevision()) {
        finish(batch, 'stale', 'position-owner-changed')
        return
      }
      const source = target.snapshot(),
        viewState = target.getViewState()
      if (viewState.status !== 'current') {
        finish(batch, 'stale', 'view-stale')
        return
      }
      const view = viewState.snapshot
      batch.sourceVersion = source.version
      batch.viewVersion = view.view?.version ?? null
      if (
        source.nodes.length > policy.limits.nodes ||
        source.edges.length > policy.limits.edges ||
        view.nodes.length > policy.limits.nodes ||
        view.edges.length > policy.limits.edges
      ) {
        finish(batch, 'limited', 'graph-admission')
        return
      }
      const visibleSource = new Set(
        view.provenance.nodes
          .filter((node) => node.kind === 'source')
          .map((node) => node.visibleKey)
      )
      const fixed = new Set(
        [
          ...policy.fixed,
          ...policy.controlled,
          ...(target
            .getPinnedNodeIds?.()
            .filter((id) => target.store.getNode(id)?.position) ?? [])
        ].map(String)
      )
      const movable = new Set<string>()
      for (const [key, nodeId] of batch.additions) {
        const sourceNode = source.nodes.find((node) => node.key === key)
        if (!sourceNode) {
          finish(batch, 'stale', 'addition-deleted')
          return
        }
        if (!visibleSource.has(key)) {
          hidden++
          if (batch.mode !== 'manual' && sourceNode.position === null)
            deferred.set(key, nodeId)
          continue
        }
        if (sourceNode.position !== null) authoritative++
        else if (!fixed.has(key)) movable.add(key)
      }
      if (batch.kind === 'local') {
        const allowed = new Set(policy.release.map(String))
        const adjacency = new Map(
          view.nodes.map((node) => [node.key, [] as string[]])
        )
        for (const edge of view.edges) {
          adjacency.get(edge.sourceKey)?.push(edge.targetKey)
          adjacency.get(edge.targetKey)?.push(edge.sourceKey)
        }
        const queue = [...batch.additions.keys()]
          .filter((key) => visibleSource.has(key))
          .map((key) => ({ key, hop: 0 }))
        for (const request of batch.waiting)
          if (request.input?.anchorNodeId !== undefined)
            queue.push({ key: String(request.input.anchorNodeId), hop: 0 })
        const visited = new Set<string>()
        for (let i = 0; i < queue.length; i++) {
          const { key, hop } = queue[i]
          if (visited.has(key)) continue
          if (visited.size >= policy.limits.visits) {
            finish(batch, 'limited', 'neighborhood-visits')
            return
          }
          visited.add(key)
          if (
            allowed.has(key) &&
            visibleSource.has(key) &&
            !batch.additions.has(key) &&
            !fixed.has(key)
          )
            movable.add(key)
          if (hop < policy.maxHops)
            for (const neighbor of adjacency.get(key) ?? [])
              queue.push({ key: neighbor, hop: hop + 1 })
        }
      }
      const unplaced = view.nodes.filter(
        (node) => node.position === null && !movable.has(node.key)
      )
      // A graph that starts with one node often has no positions at all. That
      // node then stays in the middle of the picture, and others join it there.
      const start =
        unplaced.length === 1 &&
        movable.size > 0 &&
        visibleSource.has(unplaced[0].key) &&
        !fixed.has(unplaced[0].key) &&
        view.nodes.every((node) => node.position === null)
          ? { ...unplaced[0], position: { ...target.getViewport().center } }
          : undefined
      if (movable.size > policy.limits.movableNodes) {
        finish(batch, 'limited', 'movable-capacity')
        return
      }
      if (unplaced.length > 0 && !start) {
        finish(batch, 'conflict', 'unpositioned-protected', undefined, {
          message: describeUnplaced(unplaced.map(({ key }) => key))
        })
        return
      }
      const insertionAdded = policy.insertion
        ? [...batch.additions.keys()].filter((key) => visibleSource.has(key))
        : []
      if (policy.insertion ? !insertionAdded.length : !movable.size) {
        finish(
          batch,
          'no-op',
          hidden
            ? 'hidden-additions'
            : policy.insertion
              ? 'no-additions'
              : 'authoritative-or-fixed',
          undefined,
          {
            authoritativeCount: authoritative,
            hiddenCount: hidden,
            movedCount: 0,
            movedNodeIds: Object.freeze([]),
            sourceVersion: source.version,
            viewVersion: view.view?.version ?? null
          }
        )
        return
      }
      publish(
        {
          status: 'running',
          reason: null,
          sourceVersion: source.version,
          viewVersion: view.view?.version ?? null,
          movedCount: 0,
          movedNodeIds: Object.freeze([]),
          authoritativeCount: authoritative,
          hiddenCount: hidden,
          outsideCount: null
        },
        batch
      )
      if (!fresh(batch)) return
      if (!currentRequests(batch)) {
        finish(batch, 'stale', 'placement-context-changed')
        return
      }
      if (batch.expectedPosition !== target.getPositionRevision()) {
        finish(batch, 'stale', 'position-owner-changed')
        return
      }
      const anchors = new Set(
        batch.waiting.flatMap((request) =>
          request.input?.anchorNodeId === undefined
            ? []
            : [String(request.input.anchorNodeId)]
        )
      )
      const anchor =
        anchors.size === 1
          ? source.nodes.find((node) => node.key === [...anchors][0])?.position
          : undefined
      const solverOptions = {
        movableNodeKeys: [...movable],
        fixedNodeKeys: view.nodes
          .filter((node) => !movable.has(node.key))
          .map((node) => node.key),
        controlledNodeKeys: policy.controlled.map(String),
        regions: policy.regions,
        origin: policy.origin ?? anchor ?? start?.position,
        iterations: policy.limits.iterations
      }
      const solver = policy.insertion
        ? createLocalInsertionLayout<N, E>({
            ...solverOptions,
            ...policy.insertion,
            addedNodeKeys: insertionAdded,
            limits: {
              ...policy.insertion.limits,
              nodes: Math.min(
                policy.limits.nodes,
                policy.insertion.limits!.nodes!
              ),
              edges: Math.min(
                policy.limits.edges,
                policy.insertion.limits!.edges!
              ),
              movableNodes: Math.min(
                policy.limits.movableNodes,
                policy.insertion.limits!.movableNodes!
              )
            }
          })
        : createIncrementalLayout<N, E>(solverOptions)
      batch.solver = solver
      batch.deadline = setTimeout(
        () => stop(batch, 'cancelled', 'timeout'),
        policy.limits.timeoutMs
      )
      batch.acquiring = true
      batch.handle = target.startLayout(
        {
          name: batch.layoutName,
          capabilities: { nodeGeometry: 'required', abortSignal: true },
          async run(snapshot, context) {
            const abort = () => solver.cancel()
            context?.signal?.addEventListener('abort', abort, { once: true })
            try {
              if (
                !fresh(batch) ||
                context?.signal?.aborted ||
                !currentRequests(batch)
              )
                throw stalePlacement
              const input = start
                ? {
                    ...snapshot,
                    nodes: snapshot.nodes.map((node) =>
                      node.key === start.key
                        ? { ...node, position: start.position }
                        : node
                    )
                  }
                : snapshot
              const result = await solver.run(input, context)
              if (!currentRequests(batch) || context?.signal?.aborted)
                throw stalePlacement
              if (!start) return result
              const { id, key, position } = start
              return {
                ...result,
                positions: [
                  ...result.positions.filter((node) => node.key !== key),
                  { id, key, position }
                ]
              }
            } finally {
              context?.signal?.removeEventListener('abort', abort)
            }
          }
        },
        {
          expectedPositionRevision: batch.expectedPosition,
          measureNodes: policy.measureNodes,
          fitToView: false
        }
      )
      batch.acquiring = false
      if (!fresh(batch)) batch.handle.cancel()
      const applied = await batch.handle.finished
      if (batch.settled) return
      if (!fresh(batch)) {
        finish(batch, 'applied', 'superseded-after-apply', undefined, {
          sourceVersion: applied.appliedVersion,
          movedCount: applied.appliedNodeCount,
          movedNodeIds: Object.freeze(
            applied.result.positions.map((node) => node.id)
          ),
          authoritativeCount: authoritative,
          hiddenCount: hidden
        })
        return
      }
      const geometry = target.getLayoutGeometry(),
        current = target.getViewState(),
        viewport = target.getViewport()
      let outside: number | null = null
      if (
        current.status === 'current' &&
        geometry?.provenance.graphVersion === target.snapshot().version
      ) {
        const sizes = new Map(
          geometry.nodes.map((node) => [node.key, node.size])
        )
        outside = 0
        for (const node of current.snapshot.nodes)
          if (batch.additions.has(node.key) && node.position) {
            const size = sizes.get(node.key)
            if (!size) {
              outside = null
              break
            }
            const center = worldToScreen(viewport, node.position)
            if (
              center.x + (size.width * viewport.zoom) / 2 < 0 ||
              center.x - (size.width * viewport.zoom) / 2 > viewport.width ||
              center.y + (size.height * viewport.zoom) / 2 < 0 ||
              center.y - (size.height * viewport.zoom) / 2 > viewport.height
            )
              outside++
          }
      }
      const insertionReport =
        'getReport' in solver ? solver.getReport() : undefined
      finish(
        batch,
        insertionReport?.status === 'no-op' ? 'no-op' : 'applied',
        insertionReport?.status === 'no-op'
          ? 'verified-no-movement'
          : applied.appliedVersion === target.snapshot().version
            ? 'placed'
            : 'superseded-after-apply',
        undefined,
        {
          sourceVersion: applied.appliedVersion,
          movedCount: applied.appliedNodeCount,
          movedNodeIds: Object.freeze(
            applied.result.positions.map((node) => node.id)
          ),
          authoritativeCount: authoritative,
          hiddenCount: hidden,
          outsideCount: outside
        }
      )
    } catch (error) {
      batch.acquiring = false
      if (!batch.settled) {
        if (batch.stop) finish(batch, batch.stop.status, batch.stop.reason)
        else if (error === stalePlacement)
          finish(batch, 'stale', 'placement-context-changed')
        else if (
          fresh(batch) &&
          error instanceof LocalInsertionFailure &&
          ['conflict', 'limited', 'cancelled'].includes(error.report.status)
        )
          finish(
            batch,
            error.report.status as 'conflict' | 'limited' | 'cancelled',
            error.report.reason ?? 'insertion-failed',
            undefined,
            {
              insertion: error.report,
              authoritativeCount: authoritative,
              hiddenCount: hidden
            }
          )
        else if (fresh(batch)) {
          let message = 'Placement callback or algorithm failed.'
          try {
            if (error instanceof Error) message = error.message.slice(0, 256)
          } catch {
            /* Preserve the original failure. */
          }
          finish(
            batch,
            'error',
            'placement-failed',
            { cause: error },
            { message }
          )
        } else finish(batch, 'stale', 'placement-context-changed')
      }
    }
  }
  const enqueue = (added: readonly GraphId[], kind: 'new-nodes' | 'local') => {
    if (!host || !enabled || disposed)
      throw new Error('Layout update controller is disabled or disposed.')
    if (active) stop(active, 'stale', 'new-placement-request')
    if (!host || !enabled || disposed)
      throw new Error('Layout update controller changed during cancellation.')
    let batch = pending
    if (!batch) {
      batch = {
        id: ++sequence,
        generation,
        policyRevision,
        mode: policy.mode,
        expectedPosition: host.getPositionRevision(),
        additions: new Map(),
        waiting: [],
        kind,
        settled: false,
        layoutName: `${id}:job:${sequence}`
      }
      pending = batch
      stateBatch = batch.id
      batch.queue = setTimeout(() => {
        void flush(batch!)
      }, policy.limits.queueMs)
    }
    if (kind === 'local') batch.kind = kind
    for (const node of added) {
      if (typeof node === 'string' && node.length > 4096) {
        finish(batch, 'limited', 'id-length')
        return batch
      }
      if (
        !batch.additions.has(String(node)) &&
        batch.additions.size >= policy.limits.pendingNodes
      ) {
        finish(batch, 'limited', 'pending-capacity')
        return batch
      }
      batch.additions.set(String(node), node)
    }
    publish(
      {
        status: 'pending',
        reason: null,
        message: null,
        addedCount: batch.additions.size,
        addedNodeIds: Object.freeze([...batch.additions.values()]),
        movedCount: 0,
        movedNodeIds: Object.freeze([]),
        authoritativeCount: 0,
        hiddenCount: 0,
        outsideCount: null,
        insertion: undefined
      },
      batch
    )
    return batch
  }
  /** Places new nodes that a filter or closed group hid until now. */
  const placeRevealed = () => {
    if (deferred.size === 0 || !host || !enabled || disposed || !automatic())
      return
    const view = host.getViewState()
    if (view.status !== 'current') return
    const visible = new Set(view.snapshot.nodes.map((node) => node.key))
    const source = new Map(
      host.snapshot().nodes.map((node) => [node.key, node])
    )
    const revealed: GraphId[] = []
    for (const [key, nodeId] of deferred) {
      const node = source.get(key)
      if (node && node.position === null && !visible.has(key)) continue
      deferred.delete(key)
      if (node?.position === null) revealed.push(nodeId)
    }
    if (revealed.length > 0)
      enqueue(revealed, policy.mode === 'local' ? 'local' : 'new-nodes')
  }
  const baselineFromSource = () => {
    if (!host) return false
    const source = host.snapshot()
    if (
      source.nodes.length > policy.limits.nodes ||
      source.edges.length > policy.limits.edges
    ) {
      baseline.clear()
      baselineReady = false
      publish({ status: 'limited', reason: 'graph-admission' })
      return false
    }
    baseline = new Set(source.nodes.map((node) => node.key))
    baselineReady = true
    return true
  }
  let extension: GraphExtensionHandle | null = null
  const controller: LayoutUpdateController = {
    request(input) {
      if (!input || typeof input !== 'object')
        throw new TypeError('Expected placement request.')
      if (!host || !enabled || disposed)
        throw new Error('Layout update controller is disabled or disposed.')
      const {
        addedNodeIds,
        anchorNodeId,
        signal,
        isCurrent,
        kind: requestedKind
      } = input
      if (!Array.isArray(addedNodeIds))
        throw new TypeError('Expected addedNodeIds array.')
      if (anchorNodeId !== undefined) ids([anchorNodeId], 1)
      const kind =
        requestedKind ?? (policy.mode === 'local' ? 'local' : 'new-nodes')
      if (!['new-nodes', 'local'].includes(kind))
        throw new TypeError('Unknown placement kind.')
      if (signal !== undefined && !(signal instanceof AbortSignal))
        throw new TypeError('Expected AbortSignal.')
      if (isCurrent !== undefined && typeof isCurrent !== 'function')
        throw new TypeError('isCurrent must be a function.')
      if (addedNodeIds.length > policy.limits.pendingNodes) {
        // Admission only: do not inspect/copy/retain the oversized array or
        // interrupt an already-admitted pending/active placement.
        const patch: Partial<LayoutUpdateState> = {
          status: 'limited',
          reason: 'request-node-capacity',
          mode: policy.mode,
          policyRevision,
          message: `${addedNodeIds.length} requested IDs exceed capacity ${policy.limits.pendingNodes}; no IDs were inspected.`,
          sourceVersion: host.snapshot().version,
          viewVersion: null,
          addedCount: 0,
          addedNodeIds: Object.freeze([]),
          movedCount: 0,
          movedNodeIds: Object.freeze([]),
          authoritativeCount: 0,
          hiddenCount: 0,
          outsideCount: null
        }
        const result =
          pending || active
            ? Object.freeze({ ...state, ...patch })
            : publish(patch)
        return Object.freeze({
          finished: Promise.resolve(result),
          cancel: noCancel
        })
      }
      const added = ids(addedNodeIds, policy.limits.pendingNodes)
      let resolve!: Waiting['resolve'], reject!: Waiting['reject']
      const finished = new Promise<LayoutUpdateState>((yes, no) => {
        resolve = yes
        reject = no
      })
      void finished.catch(() => undefined)
      const binding = { cancel: null as (() => void) | null }
      const request: Waiting = {
        input: { addedNodeIds: added, anchorNodeId, signal, isCurrent, kind },
        resolve,
        reject,
        binding
      }
      const batch = enqueue(added, kind)
      if (batch.settled) {
        request.input = null
        resolve(batch.terminal!)
        return { finished, cancel() {} }
      }
      if (batch.waiting.length >= policy.limits.requests) {
        request.input = null
        finish(batch, 'limited', 'request-capacity')
        resolve(batch.terminal!)
        return { finished, cancel() {} }
      }
      batch.waiting.push(request)
      binding.cancel = () =>
        stop(batch, 'cancelled', 'placement-request-cancelled')
      if (signal) {
        const abort = () => binding.cancel?.()
        request.cleanup = () => signal.removeEventListener('abort', abort)
        try {
          signal.addEventListener('abort', abort, { once: true })
          if (signal.aborted) abort()
        } catch (error) {
          finish(batch, 'error', 'abort-listener-failed', { cause: error })
        }
      }
      return Object.freeze({ finished, cancel: () => binding.cancel?.() })
    },
    async place(context) {
      const result = await controller.request({
        addedNodeIds: context.addedNodeIds,
        anchorNodeId: context.nodeId,
        signal: context.signal,
        isCurrent: context.isCurrent
      }).finished
      if (!['applied', 'no-op'].includes(result.status))
        throw new Error(
          `Neighbor placement ${result.status}: ${result.reason}` +
            (result.message ? `. ${result.message}` : '')
        )
    },
    setPolicy(input) {
      const next = normalize(input)
      if (disposed) throw new Error('Layout update controller is disposed.')
      if (equalPolicy(policy, next)) return
      const samePins = (a: readonly GraphId[], b: readonly GraphId[]) => {
        const keys = new Set(a.map(String))
        return keys.size === b.length && b.every((id) => keys.has(String(id)))
      }
      const pinsChanged =
        !samePins(policy.fixed, next.fixed) ||
        !samePins(policy.controlled, next.controlled)
      const ownGeneration = ++generation
      if (pinsChanged) host?.cancelPositionWork()
      if (disposed || generation !== ownGeneration) return
      policy = next
      policyRevision++
      baseline.clear()
      deferred.clear()
      baselineReady = false
      cancelAll('policy-changed')
      if (disposed || generation !== ownGeneration) return
      if (enabled && policy.mode !== 'manual') baselineFromSource()
      if (generation === ownGeneration && !pending && !active)
        publish({ status: enabled ? 'idle' : 'disabled', reason: null })
    },
    getState: () => state,
    subscribe(listener) {
      if (disposed) throw new Error('Layout update controller is disposed.')
      if (typeof listener !== 'function')
        throw new TypeError('Expected placement listener.')
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    cancel: () => cancelAll('cancelled'),
    enable: () => {
      if (!extension) throw new Error('Layout update controller is disposed.')
      extension.enable()
    },
    disable: () => extension?.disable(),
    dispose: () => {
      const previous = extension
      extension = null
      previous?.dispose()
    }
  }
  extension = installGraphExtension(engine, {
    id,
    category: 'behavior',
    activate(scope) {
      const target = host
      if (!target) throw new Error('Layout update controller is disposed.')
      generation++
      enabled = true
      const admitted = !automatic() || baselineFromSource()
      scope.onCleanup(() => {
        enabled = false
        const ownGeneration = ++generation
        cancelAll('disabled')
        if (generation !== ownGeneration) return
        baseline.clear()
        deferred.clear()
        baselineReady = false
        if (!disposed) publish({ status: 'disabled', reason: null })
      })
      scope.onCleanup(
        target.onAny((event) => {
          if (event.type === 'graph:batch-applied') {
            batchVersion = event.version
            batchReasons = [...event.reasons]
            return
          }
          if (event.type !== 'graph:changed' || disposed || !enabled) return
          const ownGeneration = generation
          const reasons =
            event.reason === 'batch' && batchVersion === event.version
              ? batchReasons
              : [event.reason]
          if (reasons.every((reason) => reason === 'position:update')) return
          if (policy.mode === 'manual') {
            cancelAll('source-changed', 'stale')
            return
          }
          const old = baseline,
            ready = baselineReady
          const source = target.snapshot()
          const added = source.nodes
            .filter((node) => !old.has(node.key))
            .map((node) => node.id)
          if (!baselineFromSource()) {
            if (
              generation !== ownGeneration ||
              target.snapshot().version !== source.version
            )
              return
            cancelAll('graph-admission', 'limited')
            return
          }
          const replaced = reasons.includes('load') || reasons.includes('clear')
          const retired =
            replaced ||
            reasons.includes('node:remove') ||
            !reasons.includes('node:add')
          let due = [
            ...(active?.additions.values() ?? []),
            ...((retired && pending?.additions.values()) || []),
            ...added
          ]
          if (retired) {
            // The jobs are obsolete, but nodes they had yet to place still
            // need a position. Nothing else would ask for one.
            const unplaced = new Set(
              source.nodes
                .filter((node) => !replaced && node.position === null)
                .map((node) => node.key)
            )
            due = due.filter((id) => unplaced.has(String(id)))
            cancelAll('source-changed', 'stale')
          } else if (active) stop(active, 'stale', 'source-changed')
          if (
            ready &&
            due.length &&
            host &&
            enabled &&
            !disposed &&
            generation === ownGeneration &&
            automatic()
          )
            enqueue(due, policy.mode === 'local' ? 'local' : 'new-nodes')
        })
      )
      scope.onCleanup(
        target.onAnyLifecycle((event) => {
          if (disposed || !enabled) return
          if (
            (event.type === 'view:changed' && event.reason !== 'source') ||
            event.type === 'view:error'
          ) {
            const view = target.getViewState()
            if (automatic() && view.status === 'current') {
              // Whatever this change hides still needs a place when it returns.
              const visible = new Set(view.snapshot.nodes.map(({ key }) => key))
              for (const batch of [pending, active])
                for (const [key, nodeId] of batch?.additions ?? [])
                  if (!visible.has(key)) deferred.set(key, nodeId)
            }
            cancelAll('view-changed', 'stale')
            placeRevealed()
          }
          if (event.type === 'layout:started') {
            if (active && event.layoutName === active.layoutName)
              active.ownRunId = event.runId
            else cancelAll('manual-layout-started', 'stale')
          }
          if (
            (event.type === 'layout:stale' ||
              event.type === 'layout:cancelled') &&
            active?.ownRunId === event.runId
          )
            stop(
              active,
              event.type === 'layout:stale' ? 'stale' : 'cancelled',
              event.reason
            )
          if (event.type === 'simulation:started')
            cancelAll('simulation-started', 'stale')
        })
      )
      if (admitted && enabled) publish({ status: 'idle', reason: null })
    },
    dispose() {
      disposed = true
      enabled = false
      generation++
      cancelAll('disposed')
      host = null
      extension = null
      observerError = undefined
      baseline.clear()
      deferred.clear()
      listeners.clear()
      publish({ status: 'disposed', reason: null })
    }
  })
  return Object.freeze(controller)
}
