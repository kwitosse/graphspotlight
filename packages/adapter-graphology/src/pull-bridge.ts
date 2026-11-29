import {
  reconcileGraph,
  type GraphStore,
  type GraphReconciliationOptions,
  type GraphReconciliationResult,
  type GraphReconciliationTarget
} from '@graphspotlight/core'
import {
  captureOptions,
  openGraphologyScope,
  collectGraphology,
  mapGraphologyRecords,
  GraphologyScopeCleanupError,
  type ObservableGraphologyLike,
  type GraphologyCaptureOptions,
  type GraphologySnapshotReport
} from './snapshot-capture.js'
import {
  JsonWork,
  GraphologySnapshotError,
  plainOptions
} from './snapshot-json.js'

export interface GraphologyPullBridgeOptions<
  N = unknown,
  E = unknown
> extends GraphologyCaptureOptions<N, E> {
  readonly source: ObservableGraphologyLike
  readonly store: GraphStore<N, E>
  readonly reconciliation?: GraphReconciliationOptions<N, E>
}
export interface GraphologyPullResult {
  readonly attempt: number
  readonly status:
    | 'applied'
    | 'unchanged'
    | 'rejected'
    | 'published-stale'
    | 'error'
    | 'disposed'
    | 'busy'
  readonly targetCommitted: boolean
  readonly targetVersion: number
  readonly phase?:
    'capture' | 'mapping' | 'comparison' | 'publication' | 'cleanup'
  readonly cause?: unknown
  readonly report?: GraphologySnapshotReport
  readonly reconciliation?: GraphReconciliationResult
}
export interface GraphologyPullBridge {
  pull(): GraphologyPullResult
  getReport(): GraphologyPullResult | null
  dispose(): void
}
/** Explicit, synchronous one-way adoption. No event replay, scheduler or reverse writer. */
export function createGraphologyPullBridge<N = unknown, E = unknown>(
  input: GraphologyPullBridgeOptions<N, E>
): GraphologyPullBridge {
  plainOptions(input, [
    'source',
    'store',
    'mapping',
    'limits',
    'reconciliation'
  ])
  plainOptions(input.reconciliation ?? {}, [
    'mode',
    'positions',
    'equalNodeData',
    'equalEdgeData'
  ])
  const { source, store } = input,
    options = captureOptions({ mapping: input.mapping, limits: input.limits }),
    reconciliation = Object.freeze({ ...input.reconciliation })
  if (
    (reconciliation.mode !== undefined &&
      !['replace', 'upsert'].includes(reconciliation.mode)) ||
    (reconciliation.positions !== undefined &&
      !['preserve', 'replace'].includes(reconciliation.positions))
  )
    throw new GraphologySnapshotError(
      'options',
      'Invalid pull reconciliation policy.'
    )
  for (const callback of [
    reconciliation.equalNodeData,
    reconciliation.equalEdgeData
  ])
    if (callback !== undefined && typeof callback !== 'function')
      throw new GraphologySnapshotError(
        'options',
        'Data comparator must be a function.'
      )
  let disposed = false,
    running = false,
    attempt = 0,
    last: GraphologyPullResult | null = null,
    lastTargetVersion = store.getVersion(),
    resources: {
      source: typeof source
      store: typeof store
      options: typeof options
      reconciliation: typeof reconciliation
    } | null = { source, store, options, reconciliation }
  const failure = (status: 'busy' | 'disposed') =>
    Object.freeze({
      attempt,
      status,
      targetCommitted: false,
      targetVersion: lastTargetVersion
    })
  return Object.freeze({
    getReport: () => last,
    dispose() {
      if (resources) lastTargetVersion = resources.store.getVersion()
      resources = null
      disposed = true
    },
    pull() {
      if (disposed) return failure('disposed')
      if (running) return failure('busy')
      const owner = resources
      if (!owner) return failure('disposed')
      const { source, store, options, reconciliation } = owner
      running = true
      attempt++
      const startVersion = store.getVersion(),
        work = new JsonWork(options.limits)
      lastTargetVersion = startVersion
      let phase: GraphologyPullResult['phase'] = 'capture',
        cause: unknown,
        failed = false,
        scope: ReturnType<typeof openGraphologyScope> | undefined,
        report: GraphologySnapshotReport | undefined,
        result: GraphReconciliationResult | undefined,
        committed = false,
        appliedVersion = startVersion
      const current = () => {
        if (disposed)
          throw new GraphologySnapshotError('disposed', 'Pull was disposed.')
        scope?.assertStable()
      }
      try {
        const target = store.snapshot()
        if (
          target.nodes.length > options.limits.maxNodes ||
          target.edges.length > options.limits.maxEdges
        )
          throw new GraphologySnapshotError(
            'target-budget',
            'Current target exceeds pull budgets.'
          )
        scope = openGraphologyScope(source, work)
        const records = collectGraphology(source, work)
        current()
        phase = 'mapping'
        const captured = mapGraphologyRecords(
          records,
          options.mapping,
          work,
          current
        )
        report = captured.report
        current()
        if (!work.equal(records, collectGraphology(source, work)))
          throw new GraphologySnapshotError(
            'source-changed',
            'Graphology content changed during mapping.'
          )
        current()
        if (store.getVersion() !== startVersion)
          throw new GraphologySnapshotError(
            'target-changed',
            'Target changed during mapping.'
          )
        const compare =
          <T>(
            callback:
              | ((previous: T | undefined, incoming: T | undefined) => boolean)
              | undefined
          ) =>
          (previous: T | undefined, incoming: T | undefined) => {
            phase = 'comparison'
            const equal = callback
              ? callback(previous, incoming)
              : work.equal(previous, incoming)
            if (typeof equal !== 'boolean')
              throw new GraphologySnapshotError(
                'comparison',
                'Data comparator must return a boolean.'
              )
            current()
            return equal
          }
        const facade: GraphReconciliationTarget<N, E> = {
          snapshot: () => store.snapshot(),
          getVersion: () => store.getVersion(),
          applyBatch(operations, settings) {
            current()
            if (store.getVersion() !== startVersion)
              throw new GraphologySnapshotError(
                'target-changed',
                'Target changed before pull publication.'
              )
            phase = 'publication'
            try {
              const published = store.applyBatch(operations, settings)
              committed = published.operationCount > 0
              appliedVersion = published.version
              return published
            } catch (error) {
              committed =
                operations.length > 0 && store.getVersion() > startVersion
              appliedVersion = committed ? startVersion + 1 : startVersion
              throw error
            }
          }
        }
        result = reconcileGraph(facade, captured.graph, {
          ...reconciliation,
          equalNodeData: compare(reconciliation.equalNodeData),
          equalEdgeData: compare(reconciliation.equalEdgeData)
        })
        current()
        if (store.getVersion() !== appliedVersion)
          throw new GraphologySnapshotError(
            'target-changed',
            'An observer changed target after pull publication.'
          )
      } catch (error) {
        if (error instanceof GraphologyScopeCleanupError) {
          disposed = true
          resources = null
          phase = 'cleanup'
        }
        failed = true
        cause = error
      }
      const failingPhase = phase
      try {
        scope?.close()
      } catch (error) {
        disposed = true
        resources = null
        cause = failed
          ? new AggregateError(
              [cause, error],
              'Pull failed with cleanup errors.'
            )
          : error
        failed = true
        phase = 'cleanup'
      }
      if (disposed && !failed) {
        failed = true
        phase = 'cleanup'
        cause = new GraphologySnapshotError(
          'disposed',
          'Pull disposed during cleanup.'
        )
      }
      const status: GraphologyPullResult['status'] = failed
        ? committed
          ? 'published-stale'
          : disposed
            ? 'disposed'
            : cause instanceof GraphologySnapshotError
              ? 'rejected'
              : 'error'
        : committed
          ? 'applied'
          : 'unchanged'
      lastTargetVersion = store.getVersion()
      last = Object.freeze({
        attempt,
        status,
        targetCommitted: committed,
        targetVersion: lastTargetVersion,
        ...(failed
          ? { phase: phase === 'cleanup' ? 'cleanup' : failingPhase, cause }
          : {}),
        ...(report ? { report } : {}),
        ...(result ? { reconciliation: result } : {})
      })
      running = false
      return last
    }
  })
}
