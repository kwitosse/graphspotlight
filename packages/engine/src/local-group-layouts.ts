import type {
  GraphBounds,
  GraphId,
  Point,
  Unsubscribe
} from '@graphspotlight/core'
import type {
  LocalInsertionOptions,
  LocalInsertionReport
} from '@graphspotlight/layouts'
import {
  createLocalInsertionLayout,
  LocalInsertionFailure
} from '@graphspotlight/layouts/runtime'
import type { HtmlNodeMeasurementHost } from '@graphspotlight/renderer'
import type { GraphEngine, GraphEngineLayoutHandle } from './index.js'
import { groupViewNodeId } from './grouped-view.js'

/** World-space regions, not compound parent transforms or nested layout engines. */
export interface LocalGroupLayoutPolicy {
  readonly groupId: string
  readonly bounds: Pick<GraphBounds, 'minX' | 'minY' | 'maxX' | 'maxY'>
  readonly releaseNodeIds?: readonly GraphId[]
}
export interface LocalGroupLayoutOptions {
  readonly groups: readonly LocalGroupLayoutPolicy[]
  readonly reopen?: 'preserve-known'
  readonly fixedNodeIds?: readonly GraphId[]
  readonly controlledNodeIds?: readonly GraphId[]
  readonly requireMeasurements?: boolean
  readonly queueMs?: number
  readonly measurementTimeoutMs?: number
  readonly insertion?: Pick<
    LocalInsertionOptions,
    'candidateStep' | 'maxLocalDisplacement' | 'limits' | 'iterations'
  >
}
export interface LocalGroupLayoutState {
  readonly status:
    | 'idle'
    | 'pending'
    | 'running'
    | 'applied'
    | 'no-op'
    | 'conflict'
    | 'limited'
    | 'stale'
    | 'cancelled'
    | 'error'
    | 'disposed'
  readonly reason: string | null
  readonly groupIds: readonly string[]
  readonly report: LocalInsertionReport | null
}
export interface LocalGroupLayoutJob {
  readonly finished: Promise<LocalGroupLayoutState>
  cancel(): void
}
export interface LocalGroupLayoutController {
  /** Pass this to createHtmlNodeLayer or createReactHtmlNodeLayer. */
  readonly measurements: HtmlNodeMeasurementHost
  open(groupId: string): LocalGroupLayoutJob
  close(groupId: string): void
  /** Changed cards stay authoritative; only policy releaseNodeIds can move. */
  repair(
    groupId: string,
    changedNodeIds: readonly GraphId[]
  ): LocalGroupLayoutJob
  getState(): LocalGroupLayoutState
  subscribe(listener: (state: LocalGroupLayoutState) => void): Unsubscribe
  dispose(): void
}
interface Operation {
  readonly id: number
  readonly stamp: string
  readonly sourceVersion: number
  readonly positionRevision: number
}
interface Batch {
  groups: Set<string>
  affected: Set<string>
  origin?: Point
  stamp: string
  activeStamp?: string
  started: number
  timer?: ReturnType<typeof setTimeout>
  handle?: GraphEngineLayoutHandle
  solver?: ReturnType<typeof createLocalInsertionLayout>
  settled: boolean
  waiters: Array<(state: LocalGroupLayoutState) => void>
}

/** Explicit optional workflow using the existing Engine atomic apply/geometry guards. */
export function createLocalGroupLayoutController<N = unknown, E = unknown>(
  engine: GraphEngine<N, E>,
  options: LocalGroupLayoutOptions
): LocalGroupLayoutController {
  if (!options || !Array.isArray(options.groups) || options.groups.length > 256)
    throw new RangeError('Expected at most 256 local group regions.')
  if (options.reopen !== undefined && options.reopen !== 'preserve-known')
    throw new TypeError('Only preserve-known reopening is supported.')
  const validateIds = (values: readonly GraphId[] = []) => {
    if (
      !Array.isArray(values) ||
      values.length > 2000 ||
      values.some(
        (id) =>
          !(typeof id === 'string' && id.length <= 4096) &&
          !(typeof id === 'number' && Number.isFinite(id))
      )
    )
      throw new TypeError('Expected bounded valid node IDs.')
    return Object.freeze([...new Set(values.map(String))])
  }
  const policies = new Map<string, LocalGroupLayoutPolicy>()
  for (const policy of options.groups) {
    if (
      typeof policy.groupId !== 'string' ||
      !policy.groupId ||
      policy.groupId.length > 4096 ||
      policies.has(policy.groupId)
    )
      throw new TypeError('Expected unique bounded group IDs.')
    const b = policy.bounds
    if (
      !b ||
      ![b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite) ||
      b.minX >= b.maxX ||
      b.minY >= b.maxY
    )
      throw new RangeError(
        'Expected a finite nonempty world-space group region.'
      )
    policies.set(
      policy.groupId,
      Object.freeze({
        groupId: policy.groupId,
        bounds: Object.freeze({ ...b }),
        releaseNodeIds: validateIds(policy.releaseNodeIds)
      })
    )
  }
  const fixed = validateIds(options.fixedNodeIds),
    controlled = validateIds(options.controlledNodeIds)
  const queueMs = options.queueMs ?? 16,
    timeoutMs = options.measurementTimeoutMs ?? 1000
  if (
    !Number.isSafeInteger(queueMs) ||
    queueMs < 0 ||
    queueMs > 100 ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 30000
  )
    throw new RangeError('Invalid local group scheduling bounds.')
  if (
    options.requireMeasurements !== undefined &&
    typeof options.requireMeasurements !== 'boolean'
  )
    throw new TypeError('requireMeasurements must be boolean.')
  // Validate and detach optional solver settings before retaining the controller.
  const insertion = structuredClone(options.insertion ?? {})
  createLocalInsertionLayout({ ...insertion, addedNodeKeys: [] }).dispose()
  const requireMeasurements = options.requireMeasurements ?? false
  let intent = 0
  let disposed = false,
    batch: Batch | null = null
  let state: LocalGroupLayoutState = Object.freeze({
    status: 'idle',
    reason: null,
    groupIds: Object.freeze([]),
    report: null
  })
  const listeners = new Set<(state: LocalGroupLayoutState) => void>()
  const publish = (
    status: LocalGroupLayoutState['status'],
    reason: string | null,
    b?: Batch,
    report: LocalInsertionReport | null = null
  ) => {
    state = Object.freeze({
      status,
      reason,
      groupIds: Object.freeze([...(b?.groups ?? [])]),
      report
    })
    const current = state
    for (const listener of [...listeners]) {
      if (state !== current) break
      try {
        listener(current)
      } catch (error) {
        globalThis.console?.error(error)
      }
    }
    return current
  }
  const stamp = () => {
    const view = engine.viewSnapshot()
    return JSON.stringify([
      engine.snapshot().version,
      view.view?.id,
      view.view?.version,
      engine.getPositionRevision()
    ])
  }
  const capture = (advance = true): Operation => ({
    id: advance ? ++intent : intent,
    stamp: stamp(),
    sourceVersion: engine.snapshot().version,
    positionRevision: engine.getPositionRevision()
  })
  const currentOperation = (operation: Operation, expected = operation.stamp) =>
    !disposed && operation.id === intent && stamp() === expected
  // Retired synchronous calls own their terminal result without publishing over
  // the newer operation's state or accidentally returning its pending snapshot.
  const retired = (
    operation: Operation,
    groupIds: readonly string[]
  ): LocalGroupLayoutJob => ({
    finished: Promise.resolve(
      Object.freeze({
        status:
          disposed || operation.id !== intent
            ? ('cancelled' as const)
            : ('stale' as const),
        reason: disposed
          ? 'controller-disposed'
          : operation.id !== intent
            ? 'newer-operation'
            : 'source-view-or-position-changed',
        groupIds: Object.freeze([...groupIds]),
        report: null
      })
    ),
    cancel() {}
  })
  const finish = (
    b: Batch,
    status: LocalGroupLayoutState['status'],
    reason: string | null = null,
    report: LocalInsertionReport | null = null
  ) => {
    if (b.settled) return
    b.settled = true
    if (b.timer !== undefined) clearTimeout(b.timer)
    if (batch === b) batch = null
    const result = publish(status, reason, b, report)
    for (const resolve of b.waiters.splice(0)) resolve(result)
    b.solver?.dispose()
  }
  const cancel = (reason: string) => {
    if (!batch) return
    const previous = batch
    previous.handle?.cancel()
    finish(previous, 'cancelled', reason)
  }
  const assertActive = () => {
    if (disposed) throw new Error('Local group controller is disposed.')
  }
  const grouping = (id: string) => {
    assertActive()
    const current = engine.getViewConfiguration().grouping
    if (!policies.has(id) || !current?.groups.some((g) => g.id === id))
      throw new Error('Group has no current grouping and local region policy.')
    return current
  }
  const run = async (b: Batch) => {
    if (b.settled || disposed) return
    try {
      if (stamp() !== b.stamp || engine.getViewState().status !== 'current') {
        finish(b, 'stale', 'source-view-or-position-changed')
        return
      }
      const view = engine.viewSnapshot()
      if (view.nodes.length > 2000 || view.edges.length > 6000) {
        finish(b, 'limited', 'input-capacity')
        return
      }
      const groupSnapshots = [...b.groups].map((id) =>
        view.groups?.find((g) => g.id === id)
      )
      if (
        groupSnapshots.some(
          (g) => !g || g.collapsed || !g.visibleNodeKeys.length
        )
      ) {
        finish(b, 'stale', 'group-hidden-or-empty')
        return
      }
      const memberKeys = new Set(
        groupSnapshots.flatMap((g) => g!.visibleNodeKeys)
      )
      const added = view.nodes
        .filter(
          (n) =>
            memberKeys.has(n.key) &&
            (n.position === null || b.affected.has(n.key))
        )
        .map((n) => n.key)
      if (!added.length) {
        finish(b, 'no-op', 'known-positions-preserved')
        return
      }
      if (requireMeasurements) {
        const measured = new Set(
          engine.getNodeMeasurements().map((n) => String(n.id))
        )
        if (view.nodes.some((n) => !measured.has(n.key))) {
          if (Date.now() - b.started >= timeoutMs) {
            finish(b, 'conflict', 'missing-measurement')
            return
          }
          b.timer = setTimeout(
            () => {
              void run(b)
            },
            Math.max(1, queueMs)
          )
          return
        }
      }
      const regions = [...b.groups].map((id) => ({
        nodeKeys: view.groups!.find((g) => g.id === id)!.visibleNodeKeys,
        bounds: {
          ...policies.get(id)!.bounds,
          width: policies.get(id)!.bounds.maxX - policies.get(id)!.bounds.minX,
          height: policies.get(id)!.bounds.maxY - policies.get(id)!.bounds.minY
        }
      }))
      const released = new Set(
        [...b.groups].flatMap((id) =>
          policies.get(id)!.releaseNodeIds!.map(String)
        )
      )
      const pinned = engine
        .getPinnedNodeIds()
        .map(String)
        .filter((key) => engine.store.getNode(key)?.position)
      const solver = createLocalInsertionLayout<N, E>({
        ...insertion,
        addedNodeKeys: added,
        movableNodeKeys: [...released].filter(
          (k) => memberKeys.has(k) && !pinned.includes(k)
        ),
        fixedNodeKeys: [...fixed.map(String), ...pinned],
        controlledNodeKeys: controlled,
        regions,
        origin: b.origin
      })
      b.solver = solver
      // The public Engine freezes geometry and retains source/view/position guards.
      const handle = engine.startLayout(solver, {
        expectedPositionRevision: engine.getPositionRevision(),
        measureNodes: {},
        fitToView: false
      })
      // startLayout publishes lifecycle events synchronously. A listener can
      // retire this batch before the handle is returned; never revive it.
      if (disposed || b.settled || batch !== b) {
        handle.cancel()
        return
      }
      b.handle = handle
      b.activeStamp = stamp()
      publish('running', null, b)
      const result = await handle.finished
      if (!b.settled)
        finish(
          b,
          result.appliedNodeCount ? 'applied' : 'no-op',
          null,
          solver.getReport()
        )
    } catch (error) {
      if (b.settled) return
      if (error instanceof LocalInsertionFailure)
        finish(
          b,
          error.report.status === 'limited' ? 'limited' : 'conflict',
          error.report.reason,
          error.report
        )
      else
        finish(
          b,
          'stale',
          error instanceof Error ? error.message : 'Layout job failed.'
        )
    }
  }
  const enqueue = (
    operation: Operation,
    groupIds: readonly string[],
    affected: readonly string[],
    origin?: Point
  ): LocalGroupLayoutJob => {
    if (!currentOperation(operation)) return retired(operation, groupIds)
    let b = batch
    if (b?.handle) {
      // A new measured body supersedes computation, not the outstanding repair
      // scope. Keep authoritative affected bodies until a successful result,
      // provided their source/view/position owner still belongs to this job.
      if (b.activeStamp === stamp()) {
        const view = engine.viewSnapshot()
        const visibleGroups = (view.groups ?? []).filter(
          (g) => b!.groups.has(g.id) && !g.collapsed && g.visibleNodeKeys.length
        )
        const visibleKeys = new Set(
          visibleGroups.flatMap((g) => g.visibleNodeKeys)
        )
        groupIds = [
          ...new Set([...groupIds, ...visibleGroups.map((g) => g.id)])
        ]
        affected = [
          ...new Set([
            ...affected,
            ...[...b.affected].filter((key) => visibleKeys.has(key))
          ])
        ]
        origin ??= b.origin
      }
      cancel('new-measurement-or-request')
      // A cancellation observer may have installed a newer operation.
      if (!currentOperation(operation) || batch !== null)
        return retired(operation, groupIds)
      b = null
    }
    if (!b) {
      b = {
        groups: new Set(),
        affected: new Set(),
        origin,
        stamp: stamp(),
        started: Date.now(),
        settled: false,
        waiters: []
      }
      batch = b
    }
    for (const id of groupIds) b.groups.add(id)
    for (const id of affected) b.affected.add(id)
    const owned = b
    const finished = new Promise<LocalGroupLayoutState>((resolve) =>
      owned.waiters.push(resolve)
    )
    if (b.affected.size > 2000) {
      finish(b, 'limited', 'measurement-capacity')
      return { finished, cancel() {} }
    }
    if (owned.timer !== undefined) clearTimeout(owned.timer)
    owned.timer = setTimeout(() => {
      void run(owned)
    }, queueMs)
    publish('pending', null, owned)
    return {
      finished,
      cancel() {
        if (!owned.settled) {
          owned.handle?.cancel()
          finish(owned, 'cancelled', 'job-cancelled')
        }
      }
    }
  }
  const measurements: HtmlNodeMeasurementHost = {
    getNodeMeasurements: () => engine.getNodeMeasurements(),
    clearNodeMeasurements: (ids, opts) =>
      engine.clearNodeMeasurements(ids, opts),
    updateNodeMeasurements(updates, opts) {
      if (disposed) return false
      const operation = capture(false)
      const previous = new Map(
        engine.getNodeMeasurements().map((n) => [String(n.id), n])
      )
      const accepted = engine.updateNodeMeasurements(updates, opts)
      if (!accepted) return false
      const changed = updates
        .filter((n) => {
          const p = previous.get(String(n.id))
          return !p || p.width !== n.width || p.height !== n.height
        })
        .map((n) => String(n.id))
      if (changed.length && currentOperation(operation)) {
        const measurementOperation = capture()
        const view = engine.viewSnapshot()
        const groups = (view.groups ?? []).filter(
          (g) =>
            !g.collapsed &&
            policies.has(g.id) &&
            g.visibleNodeKeys.some((k) => changed.includes(k))
        )
        if (groups.length)
          void enqueue(
            measurementOperation,
            groups.map((g) => g.id),
            changed.filter((key) => previous.has(key))
          ).finished
      }
      return true
    }
  }
  return {
    measurements,
    open(id) {
      assertActive()
      const operation = capture()
      const current = grouping(id)
      cancel('group-opened')
      if (!currentOperation(operation)) return retired(operation, [id])
      const view = engine.viewSnapshot()
      const anchor = view.nodes.find(
        (n) => n.key === groupViewNodeId(id)
      )?.position
      const members = new Set(
        view.groups?.find((g) => g.id === id)?.sourceNodeKeys
      )
      const located = engine
        .snapshot()
        .nodes.filter((n) => members.has(n.key) && n.position)
      const bounds = policies.get(id)!.bounds
      const origin =
        anchor ??
        (located.length
          ? {
              x: located.reduce(
                (s, n) => s + n.position!.x / located.length,
                0
              ),
              y: located.reduce((s, n) => s + n.position!.y / located.length, 0)
            }
          : {
              x: (bounds.minX + bounds.maxX) / 2,
              y: (bounds.minY + bounds.maxY) / 2
            })
      const result = engine.setViewGroups({
        ...current,
        collapsedGroupIds: (current.collapsedGroupIds ?? []).filter(
          (g) => g !== id
        )
      })
      if (disposed || operation.id !== intent) return retired(operation, [id])
      if (!result.ok) throw new Error('Group opening rejected by current view.')
      const expected = JSON.stringify([
        operation.sourceVersion,
        result.snapshot.view?.id,
        result.snapshot.view?.version,
        operation.positionRevision
      ])
      if (!currentOperation(operation, expected))
        return retired(operation, [id])
      return enqueue({ ...operation, stamp: expected }, [id], [], origin)
    },
    close(id) {
      assertActive()
      const operation = capture()
      const current = grouping(id)
      cancel('group-closed')
      if (!currentOperation(operation)) return
      const result = engine.setViewGroups({
        ...current,
        collapsedGroupIds: [
          ...new Set([...(current.collapsedGroupIds ?? []), id])
        ]
      })
      if (disposed || operation.id !== intent) return
      if (!result.ok) throw new Error('Group closing rejected by current view.')
    },
    repair(id, changed) {
      assertActive()
      const operation = capture()
      grouping(id)
      return enqueue(operation, [id], validateIds(changed))
    },
    getState: () => state,
    subscribe(listener) {
      assertActive()
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      if (disposed) return
      disposed = true
      intent++
      cancel('controller-disposed')
      publish('disposed', null)
      listeners.clear()
    }
  }
}
