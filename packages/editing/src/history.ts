import type {
  GraphAttributeValue,
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  GraphStore,
  InternalGraphId,
  NodePositionUpdate,
  Point
} from '@graphspotlight/core'
import type { EdgeEditPlan, EdgeEditCommitResult } from './connections.js'
import { isFieldKey } from './dom-events.js'
import {
  currentSplitEntry,
  type EdgeSplitFailure,
  type EdgeSplitPlan
} from './edge-split.js'
import {
  arrangementIsCurrent,
  type NodeArrangementFailure,
  type NodeArrangementPlan
} from './node-arrangement.js'

// Shared only by the Core batch implementation and the SDK's edit history.
const captureBatchCommit = Symbol.for(
  '@graphspotlight/internal/capture-history-batch'
)
const restoreGeneratedEdgeId = Symbol.for(
  '@graphspotlight/internal/restore-generated-edge-id'
)

/**
 * Recorded state of one touched item before and after an entry.
 * @inline
 */
interface ItemChange<T> {
  readonly id: GraphId
  readonly before: T | undefined
  readonly after: T | undefined
}

/**
 * One undoable step: every node and edge it touched, before and after.
 *
 * @experimental
 */
export interface EditHistoryEntry {
  readonly label: string
  readonly nodes: readonly ItemChange<GraphNode<unknown>>[]
  readonly edges: readonly ItemChange<GraphEdge<unknown>>[]
  /** Set for a change outside the graph data. */
  readonly change?: EditHistoryChange
}

/**
 * How to take back and repeat a change outside the graph data, for example to a
 * drawing. Return false when something else has changed it in the meantime.
 *
 * @experimental
 */
export interface EditHistoryChange {
  undo(): boolean | void
  redo(): boolean | void
}

/** @experimental */
export interface EditHistoryState {
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly undoLabel: string | null
  readonly redoLabel: string | null
  readonly undoCount: number
  readonly redoCount: number
  /** True while a transaction (for example a node drag) is open. */
  readonly recording: boolean
}

/** @experimental */
export type EditHistoryResult =
  | {
      readonly ok: true
      readonly label: string
      /** Without operations for a change outside the graph data. */
      readonly result: GraphBatchMutationResult
    }
  | {
      readonly ok: false
      readonly reason: 'empty' | 'conflict' | 'busy'
      readonly message: string
    }

/**
 * An open recording; everything mutated until `end()` becomes one step.
 *
 * @experimental
 */
export interface EditTransaction {
  readonly label: string
  /** Close and record. Returns null when nothing changed. */
  end(): EditHistoryEntry | null
  /** Close and restore the state from the transaction start. */
  rollback(): void
}

/**
 * The items that belong to a transaction. Changes to other items, for example
 * by a data update that arrives in the meantime, stay out of the step.
 *
 * @experimental
 */
export interface EditTransactionScope {
  readonly nodeIds?: readonly GraphId[]
  readonly edgeIds?: readonly GraphId[]
}

/** @experimental */
export interface EditHistoryOptions {
  /** Oldest entries are dropped beyond this. Default 100. */
  readonly limit?: number
}

/**
 * Data undo/redo over a graph store. Each entry stores the touched items'
 * before/after records, so undo and redo are exact inverse batches. Changes
 * made outside the history to other items do not block undo; a change to an
 * item an entry touched makes that entry a conflict, which is refused and
 * dropped instead of overwriting newer data. The new place that a layout gives
 * a node is no such change. A missing dependency outside the
 * step is a retryable conflict. Loading or clearing the graph
 * resets the history, including during an undo or redo. Nested undo or redo
 * calls from store listeners return a busy result while a restore publishes.
 *
 * @experimental
 */
export interface EditHistory<NodeData = unknown, EdgeData = unknown> {
  getState(): EditHistoryState
  /** Apply operations as one atomic, undoable step. */
  apply(
    label: string,
    operations: readonly GraphBatchOperation<NodeData, EdgeData>[]
  ): GraphBatchMutationResult
  /** Commit a validated edge edit plan as one undoable step. */
  commit(plan: EdgeEditPlan<NodeData, EdgeData>): EdgeEditCommitResult
  /** Commit a current split as one undoable step. */
  commitEdgeSplit(
    plan: EdgeSplitPlan<NodeData, EdgeData>
  ):
    | { readonly ok: true; readonly result: GraphBatchMutationResult }
    | EdgeSplitFailure
  /** Commit a current node arrangement as one undoable step of position changes. */
  commitNodeArrangement(
    plan: NodeArrangementPlan
  ):
    | { readonly ok: true; readonly result: GraphBatchMutationResult }
    | NodeArrangementFailure
  /**
   * Record arbitrary store mutations, such as a node drag, as one step. With a
   * `scope`, only changes to its items are recorded and rolled back.
   */
  begin(label: string, scope?: EditTransactionScope): EditTransaction
  /**
   * Record that nodes have been moved already. Pass where they were before, as
   * the engine event `nodes:moved` does. Moves of the same nodes in quick
   * succession, for example with a held arrow key, become one step. Returns null
   * while another edit is open, which then contains the move.
   */
  recordMove(
    from: readonly NodePositionUpdate[],
    label?: string
  ): EditHistoryEntry | null
  /**
   * Add a change outside the graph data that has happened already, so that one
   * undo covers both. Returns null while another edit is open.
   */
  recordChange(
    label: string,
    change: EditHistoryChange
  ): EditHistoryEntry | null
  undo(): EditHistoryResult
  redo(): EditHistoryResult
  clear(): void
  onChange(listener: (state: EditHistoryState) => void): () => void
  dispose(): void
}

function plainEqual(
  a: GraphAttributeValue | undefined,
  b: GraphAttributeValue | undefined
): boolean {
  if (Object.is(a, b)) return true
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false
  if (Array.isArray(a)) {
    const other = b as readonly GraphAttributeValue[]
    return (
      a.length === other.length && a.every((v, i) => plainEqual(v, other[i]))
    )
  }
  const left = a as Record<string, GraphAttributeValue>
  const right = b as Record<string, GraphAttributeValue>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) => Object.hasOwn(right, key) && plainEqual(left[key], right[key])
    )
  )
}

const samePoint = (
  a: { x: number; y: number } | null,
  b: { x: number; y: number } | null
) => a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y)

function sameNode(
  a: GraphNode<unknown> | undefined,
  b: GraphNode<unknown> | undefined
): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined) return false
  return (
    Object.is(a.id, b.id) &&
    a.label === b.label &&
    Object.is(a.data, b.data) &&
    samePoint(a.position, b.position) &&
    plainEqual(a.attributes, b.attributes)
  )
}

function sameEdge(
  a: GraphEdge<unknown> | undefined,
  b: GraphEdge<unknown> | undefined
): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined) return false
  return (
    Object.is(a.id, b.id) &&
    a.generatedId === b.generatedId &&
    Object.is(a.source, b.source) &&
    Object.is(a.target, b.target) &&
    a.directed === b.directed &&
    a.label === b.label &&
    Object.is(a.data, b.data) &&
    plainEqual(a.attributes, b.attributes)
  )
}

function addEdgeOperation<N, E>(
  edge: GraphEdge<unknown>
): GraphBatchOperation<N, E> {
  return {
    type: 'add-edge',
    ...(edge.generatedId ? { [restoreGeneratedEdgeId]: true as const } : {}),
    edge: {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      directed: edge.directed,
      ...(edge.label === undefined ? {} : { label: edge.label }),
      ...(edge.data === undefined ? {} : { data: edge.data as E }),
      attributes: { ...edge.attributes }
    }
  }
}

function itemChanges<T extends { id: GraphId; key: InternalGraphId }>(
  before: readonly T[],
  after: readonly T[],
  equal: (before: T | undefined, after: T | undefined) => boolean,
  affectedIds?: readonly GraphId[]
): ItemChange<T>[] {
  const previous = new Map(before.map((item) => [item.key, item]))
  const current = new Map(after.map((item) => [item.key, item]))
  const keys = affectedIds
    ? new Set(affectedIds.map(String))
    : new Set([...previous.keys(), ...current.keys()])
  const changes: ItemChange<T>[] = []
  for (const key of keys) {
    const from = previous.get(key)
    const to = current.get(key)
    if (!equal(from, to))
      changes.push({ id: (from ?? to)!.id, before: from, after: to })
  }
  return changes
}

function captureEntry<N, E>(
  label: string,
  before: GraphSnapshot<N, E>,
  after: GraphSnapshot<N, E>,
  affected?: Pick<
    GraphBatchMutationResult,
    'affectedNodeIds' | 'affectedEdgeIds'
  >
): EditHistoryEntry | null {
  const nodes = itemChanges(
    before.nodes,
    after.nodes,
    sameNode,
    affected?.affectedNodeIds
  )
  const edges = itemChanges(
    before.edges,
    after.edges,
    sameEdge,
    affected?.affectedEdgeIds
  )
  return nodes.length || edges.length
    ? Object.freeze({
        label,
        nodes: Object.freeze(nodes),
        edges: Object.freeze(edges)
      })
    : null
}

/** Build the batch that turns the current state of touched items into `to`. */
function restoreOperations<N, E>(
  store: GraphStore<N, E>,
  entry: EditHistoryEntry,
  direction: 'undo' | 'redo',
  arranged: ReadonlyMap<InternalGraphId, Point | null>
):
  | { ok: true; operations: GraphBatchOperation<N, E>[] }
  | { ok: false; message: string; retryable?: boolean } {
  const from = <T>(change: ItemChange<T>) =>
    direction === 'undo' ? change.after : change.before
  const to = <T>(change: ItemChange<T>) =>
    direction === 'undo' ? change.before : change.after
  const touchedEdges = new Set<InternalGraphId>()
  for (const change of entry.edges) {
    const record = change.before ?? change.after
    if (record) touchedEdges.add(record.key)
  }
  // Conflict check: every touched item must still be exactly as recorded, except
  // for the place that a layout gave it.
  for (const change of entry.nodes) {
    const now = store.getNode(change.id) as GraphNode<unknown> | undefined
    const recorded = from(change)
    const inLayout =
      now !== undefined &&
      recorded !== undefined &&
      arranged.has(now.key) &&
      samePoint(now.position, arranged.get(now.key)!)
    if (
      !sameNode(
        inLayout ? { ...now, position: recorded.position } : now,
        recorded
      )
    )
      return {
        ok: false,
        message: `Node ${String(change.id)} changed after this step.`
      }
  }
  for (const change of entry.edges) {
    if (!sameEdge(store.getEdge(change.id) as GraphEdge<unknown>, from(change)))
      return {
        ok: false,
        message: `Edge ${String(change.id)} changed after this step.`
      }
  }
  const removeEdges: GraphBatchOperation<N, E>[] = []
  const replaceNodes: GraphBatchOperation<N, E>[] = []
  const removeNodes: GraphBatchOperation<N, E>[] = []
  const addNodes: GraphBatchOperation<N, E>[] = []
  const updateNodes: GraphBatchOperation<N, E>[] = []
  const addEdges: GraphBatchOperation<N, E>[] = []
  const updateEdges: GraphBatchOperation<N, E>[] = []
  const plannedNodes = new Map(
    entry.nodes.map((change) => [String(change.id), to(change)])
  )
  const plannedNode = (id: GraphId, key: InternalGraphId) =>
    plannedNodes.has(key) ? plannedNodes.get(key) : store.getNode(id)
  // `1` and `'1'` share a key. Turning one into the other replaces the node,
  // which removes its edges, so those are added again.
  const replacedNodes = new Set<InternalGraphId>()
  const untouchedEdges = new Map<InternalGraphId, GraphEdge<unknown>>()

  for (const change of entry.nodes) {
    const current = from(change)
    const target = to(change)
    if (current && !target) {
      // Removing a node must not silently take untracked edges with it.
      const foreign = store
        .getIncidentEdges(change.id)
        .find((edge) => !touchedEdges.has(edge.key))
      if (foreign)
        return {
          ok: false,
          message: `Node ${String(change.id)} gained edge ${String(foreign.id)} after this step.`
        }
      removeNodes.push({ type: 'remove-node', id: change.id })
      continue
    }
    const replaced = current && target && !Object.is(current.id, target.id)
    if (replaced) {
      replacedNodes.add(current.key)
      for (const edge of store.getIncidentEdges(change.id))
        if (!touchedEdges.has(edge.key)) untouchedEdges.set(edge.key, edge)
      replaceNodes.push({ type: 'remove-node', id: change.id })
    }
    if (target && (!current || replaced)) {
      addNodes.push({
        type: 'add-node',
        node: {
          id: target.id,
          ...(target.label === undefined ? {} : { label: target.label }),
          ...(target.data === undefined ? {} : { data: target.data as N }),
          ...(target.position === null ? {} : { position: target.position }),
          attributes: { ...target.attributes }
        }
      })
    } else if (current && target) {
      if (current.label !== target.label)
        updateNodes.push({
          type: 'update-node-label',
          id: change.id,
          label: target.label
        })
      if (!Object.is(current.data, target.data))
        updateNodes.push({
          type: 'update-node-data',
          id: change.id,
          data: target.data as N
        })
      if (!plainEqual(current.attributes, target.attributes))
        updateNodes.push({
          type: 'update-node-attributes',
          id: change.id,
          mode: 'replace',
          attributes: { ...target.attributes }
        })
      if (!samePoint(current.position, target.position))
        updateNodes.push({
          type: 'update-node-position',
          id: change.id,
          position: target.position
        })
    }
  }
  for (const change of entry.edges) {
    const current = from(change)
    const target = to(change)
    if (target) {
      for (const [id, key] of [
        [target.source, target.sourceKey],
        [target.target, target.targetKey]
      ] as const) {
        if (plannedNode(id, key) === undefined)
          return {
            ok: false,
            retryable: true,
            message: `Edge ${String(change.id)} requires missing node ${String(id)}.`
          }
      }
    }
    const replaceIdentity =
      current &&
      target &&
      (!Object.is(current.id, target.id) ||
        current.generatedId !== target.generatedId ||
        replacedNodes.has(current.sourceKey) ||
        replacedNodes.has(current.targetKey) ||
        // Rewiring in place takes the endpoint IDs from the nodes.
        ((!Object.is(current.source, target.source) ||
          !Object.is(current.target, target.target)) &&
          !(
            Object.is(
              plannedNode(target.source, target.sourceKey)?.id,
              target.source
            ) &&
            Object.is(
              plannedNode(target.target, target.targetKey)?.id,
              target.target
            )
          )))
    if (current && (!target || replaceIdentity))
      removeEdges.push({ type: 'remove-edge', id: change.id })
    if (target && (!current || replaceIdentity)) {
      addEdges.push(addEdgeOperation(target))
    } else if (current && target) {
      if (
        !Object.is(current.source, target.source) ||
        !Object.is(current.target, target.target) ||
        current.directed !== target.directed
      )
        updateEdges.push({
          type: 'update-edge-endpoints',
          id: change.id,
          source: target.source,
          target: target.target,
          directed: target.directed
        })
      if (current.label !== target.label)
        updateEdges.push({
          type: 'update-edge-label',
          id: change.id,
          label: target.label
        })
      if (!Object.is(current.data, target.data))
        updateEdges.push({
          type: 'update-edge-data',
          id: change.id,
          data: target.data as E
        })
      if (!plainEqual(current.attributes, target.attributes))
        updateEdges.push({
          type: 'update-edge-attributes',
          id: change.id,
          mode: 'replace',
          attributes: { ...target.attributes }
        })
    }
  }
  for (const edge of untouchedEdges.values())
    addEdges.push(addEdgeOperation(edge))
  return {
    ok: true,
    operations: [
      ...removeEdges,
      ...replaceNodes,
      ...addNodes,
      ...updateNodes,
      ...updateEdges,
      ...removeNodes,
      ...addEdges
    ]
  }
}

/** Steps of a held arrow key come faster than this. */
const MERGE_MOVES_MS = 600

/** @experimental */
export function createEditHistory<NodeData = unknown, EdgeData = unknown>(
  store: GraphStore<NodeData, EdgeData>,
  options: EditHistoryOptions = {}
): EditHistory<NodeData, EdgeData> {
  const limit = options.limit ?? 100
  if (!Number.isInteger(limit) || limit < 1)
    throw new TypeError('History limit must be a positive integer.')
  let undoStack: EditHistoryEntry[] = []
  let redoStack: EditHistoryEntry[] = []
  const listeners = new Set<(state: EditHistoryState) => void>()
  let open: {
    label: string
    before: ReturnType<GraphStore<NodeData, EdgeData>['snapshot']>
    scope: EditTransactionScope | undefined
  } | null = null
  let pendingApply: symbol | null = null
  let restoring = false
  let disposed = false
  let replacementVersion = store.getGraphReplacementVersion()
  let replacementPending = false
  /**
   * Where layouts have put nodes since the first recorded step, or where undo
   * and redo have put them after that.
   */
  let arranged = new Map<InternalGraphId, Point | null>()
  const recording = () => open !== null || pendingApply !== null

  const synchronizeReplacement = () => {
    const current = store.getGraphReplacementVersion()
    if (current === replacementVersion) return
    replacementVersion = current
    replacementPending = true
    arranged = new Map()
    undoStack = []
    redoStack = []
    open = null
    pendingApply = null
  }

  const state = (): EditHistoryState => {
    synchronizeReplacement()
    return Object.freeze({
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      undoLabel: undoStack.at(-1)?.label ?? null,
      redoLabel: redoStack.at(-1)?.label ?? null,
      undoCount: undoStack.length,
      redoCount: redoStack.length,
      recording: recording()
    })
  }
  const notify = () => {
    const current = state()
    replacementPending = false
    for (const listener of [...listeners]) listener(current)
  }
  const notifyReplacement = () => {
    synchronizeReplacement()
    if (replacementPending) notify()
  }
  const unsubscribe = store.onAny((event) => {
    if (
      event.type === 'node:positions-updated' &&
      event.source === 'layout' &&
      undoStack.length + redoStack.length > 0
    )
      for (const id of event.nodeIds) {
        const node = store.getNode(id)
        if (node) arranged.set(node.key, node.position)
      }
    notifyReplacement()
  })

  const assertUsable = () => {
    if (disposed) throw new Error('Edit history is disposed.')
  }

  const record = (entry: EditHistoryEntry) => {
    undoStack.push(entry)
    if (undoStack.length > limit) undoStack.shift()
    redoStack = []
  }

  const close = (): EditHistoryEntry | null => {
    const current = open!
    open = null
    const { label, before, scope } = current
    return captureEntry(
      label,
      before,
      store.snapshot(),
      scope && {
        affectedNodeIds: scope.nodeIds ?? [],
        affectedEdgeIds: scope.edgeIds ?? []
      }
    )
  }

  const assertCanRecord = (label: string) => {
    assertUsable()
    synchronizeReplacement()
    if (typeof label !== 'string' || label === '')
      throw new TypeError('History labels must be nonempty strings.')
    if (restoring || recording())
      throw new Error('A history transaction is already open.')
  }

  const begin = (
    label: string,
    scope?: EditTransactionScope
  ): EditTransaction => {
    assertCanRecord(label)
    const transaction = {
      label,
      before: store.snapshot(),
      scope: scope && {
        nodeIds: [...(scope.nodeIds ?? [])],
        edgeIds: [...(scope.edgeIds ?? [])]
      }
    }
    open = transaction
    try {
      notify()
    } catch (error) {
      if (open === transaction) open = null
      throw error
    }
    let finished = false
    return Object.freeze({
      label,
      end() {
        synchronizeReplacement()
        if (finished || open !== transaction) return null
        finished = true
        const entry = close()
        if (entry) record(entry)
        notify()
        return entry
      },
      rollback() {
        synchronizeReplacement()
        if (finished || open !== transaction) return
        finished = true
        const entry = close()
        try {
          if (entry) {
            const planned = restoreOperations(store, entry, 'undo', arranged)
            if (planned.ok) restore(entry.label, planned.operations, 'undo')
          }
        } catch (error) {
          try {
            notify()
          } catch {
            // Preserve the original store listener error.
          }
          throw error
        }
        notify()
      }
    })
  }

  const restore = (
    label: string,
    operations: readonly GraphBatchOperation<NodeData, EdgeData>[],
    direction: 'undo' | 'redo'
  ): EditHistoryResult => {
    restoring = true
    const version = store.getVersion()
    try {
      const result = store.applyBatch(operations, {
        id: `graphora-history:${direction}`
      })
      return { ok: true, label, result }
    } finally {
      restoring = false
      // Later steps know the place from the layout, not the older one that this
      // step brings back. A listener can throw after the batch is published.
      if (store.getVersion() > version)
        for (const operation of operations) {
          const placed =
            operation.type === 'add-node'
              ? operation.node
              : operation.type === 'update-node-position'
                ? operation
                : undefined
          const key = String(placed?.id)
          if (placed && arranged.has(key))
            arranged.set(key, placed.position ?? null)
        }
    }
  }

  const step = (direction: 'undo' | 'redo'): EditHistoryResult => {
    assertUsable()
    synchronizeReplacement()
    if (restoring || recording())
      return {
        ok: false,
        reason: 'busy',
        message: 'Finish the current edit first.'
      }
    const undoing = direction === 'undo'
    const stack = undoing ? undoStack : redoStack
    const entry = stack.at(-1)
    if (entry === undefined)
      return {
        ok: false,
        reason: 'empty',
        message: direction === 'undo' ? 'Nothing to undo.' : 'Nothing to redo.'
      }
    const finish = (applied: boolean) => {
      // A thrown replacement listener can prevent event delivery entirely.
      notifyReplacement()
      // A reset while publishing replaced this stack, even if the new graph
      // has the same IDs and positions.
      if (stack !== (undoing ? undoStack : redoStack)) return
      stack.pop()
      if (applied) (undoing ? redoStack : undoStack).push(entry)
      else if (undoing) redoStack = []
      notify()
    }

    if (entry.change) {
      let done: boolean | void
      restoring = true
      try {
        done = entry.change[direction]()
      } finally {
        restoring = false
      }
      finish(done !== false)
      return done === false
        ? {
            ok: false,
            reason: 'conflict',
            message: `${entry.label} changed after this step.`
          }
        : {
            ok: true,
            label: entry.label,
            result: {
              ok: true,
              version: store.getVersion(),
              batchId: `graphora-history:${direction}`,
              operationCount: 0,
              affectedNodeIds: [],
              affectedEdgeIds: []
            }
          }
    }
    const planned = restoreOperations(store, entry, direction, arranged)
    if (!planned.ok) {
      if (!planned.retryable) finish(false)
      return { ok: false, reason: 'conflict', message: planned.message }
    }
    const version = store.getVersion()
    let result: EditHistoryResult
    try {
      result = restore(entry.label, planned.operations, direction)
    } catch (error) {
      // Batch publication advances the version before calling listeners.
      // Keep the original stack on an error that preceded publication.
      if (store.getVersion() > version) {
        try {
          finish(true)
        } catch {
          // Preserve the original store listener exception.
        }
      }
      throw error
    }
    finish(result.ok)
    return result
  }

  function apply(
    label: string,
    operations: readonly GraphBatchOperation<NodeData, EdgeData>[],
    prepared?: EditHistoryEntry
  ): GraphBatchMutationResult {
    assertCanRecord(label)
    const token = Symbol()
    pendingApply = token
    let entry: EditHistoryEntry | null = null
    const finish = () => {
      synchronizeReplacement()
      if (pendingApply !== token) {
        notifyReplacement()
        return
      }
      pendingApply = null
      if (entry) record(entry)
      if (!prepared || entry) notify()
    }

    let result: GraphBatchMutationResult
    try {
      if (!prepared) notify()
      const before = store.snapshot()
      const options = {
        id: `graphora-history:${label}`,
        [captureBatchCommit]: (batch: GraphBatchMutationResult) => {
          entry =
            prepared ?? captureEntry(label, before, store.snapshot(), batch)
        }
      }
      result = store.applyBatch(operations, options)
    } catch (error) {
      try {
        finish()
      } catch {
        // Preserve the original store listener exception.
      }
      throw error
    }
    finish()
    return result
  }

  let lastMove: { entry: EditHistoryEntry; at: number } | null = null
  const recordMove = (
    from: readonly NodePositionUpdate[],
    label = 'Move'
  ): EditHistoryEntry | null => {
    assertUsable()
    synchronizeReplacement()
    if (recording() || restoring) return null
    const nodes = from.flatMap(({ id, position }) => {
      const after = store.getNode(id) as GraphNode<unknown> | undefined
      return after && !samePoint(after.position, position)
        ? [{ id, before: { ...after, position }, after }]
        : []
    })
    if (nodes.length === 0) return null
    const at = Date.now()
    const last = undoStack.at(-1)
    const continues =
      last !== undefined &&
      last === lastMove?.entry &&
      last.label === label &&
      at - lastMove.at < MERGE_MOVES_MS &&
      last.nodes.length === nodes.length &&
      nodes.every(({ before }, index) =>
        sameNode(last.nodes[index]!.after, before)
      )
    const entry: EditHistoryEntry = Object.freeze({
      label,
      nodes: Object.freeze(
        continues
          ? nodes.map((change, index) => ({
              ...change,
              before: last.nodes[index]!.before
            }))
          : nodes
      ),
      edges: Object.freeze([])
    })
    if (continues) undoStack.pop()
    record(entry)
    lastMove = { entry, at }
    notify()
    return entry
  }

  const recordChange = (
    label: string,
    change: EditHistoryChange
  ): EditHistoryEntry | null => {
    assertUsable()
    synchronizeReplacement()
    if (recording() || restoring) return null
    const entry: EditHistoryEntry = Object.freeze({
      label,
      nodes: [],
      edges: [],
      change
    })
    record(entry)
    notify()
    return entry
  }

  const commit = (
    plan: EdgeEditPlan<NodeData, EdgeData>
  ): EdgeEditCommitResult => {
    if (store.getVersion() !== plan.baseVersion)
      return {
        ok: false,
        reason: 'stale',
        message: 'The graph changed after this edit was planned.'
      }
    const label =
      plan.kind === 'create'
        ? 'Create connection'
        : plan.kind === 'delete'
          ? plan.edgeIds.length === 1
            ? 'Delete connection'
            : 'Delete connections'
          : 'Reconnect connection'
    return { ok: true, result: apply(label, plan.operations) }
  }

  return Object.freeze({
    getState: state,
    apply: (
      label: string,
      operations: readonly GraphBatchOperation<NodeData, EdgeData>[]
    ) => apply(label, operations),
    commit,
    commitEdgeSplit(plan: EdgeSplitPlan<NodeData, EdgeData>) {
      assertUsable()
      synchronizeReplacement()
      if (recording() || restoring)
        return {
          ok: false as const,
          reason: 'busy' as const,
          message: 'Finish the current edit first.'
        }
      const entry = currentSplitEntry(store, plan)
      if (!entry)
        return {
          ok: false as const,
          reason: 'stale' as const,
          message: 'Plan the split again against the current source graph.'
        }
      return {
        ok: true as const,
        result: apply(entry.label, plan.operations, entry)
      }
    },
    commitNodeArrangement(plan: NodeArrangementPlan) {
      assertUsable()
      synchronizeReplacement()
      if (recording() || restoring)
        return {
          ok: false as const,
          reason: 'busy' as const,
          message: 'Finish the current edit first.'
        }
      if (!arrangementIsCurrent(store, plan))
        return {
          ok: false as const,
          reason: 'stale' as const,
          message:
            'The source graph, measured geometry or node pins changed after planning.'
        }
      if (!plan.operations.length)
        return { ok: true as const, result: store.applyBatch([]) }

      const label =
        plan.guide.kind === 'align' ? 'Align nodes' : 'Distribute nodes'
      // Snapshot the exact records the position batch will publish. Later
      // writes from store listeners belong to their own edits.
      const entry: EditHistoryEntry = {
        label,
        nodes: plan.operations.map(({ id, position }) => {
          const before = store.getNode(id)!
          return {
            id,
            before,
            after: { ...before, position, needsLayout: position === null }
          }
        }),
        edges: []
      }
      return {
        ok: true as const,
        result: apply(entry.label, plan.operations, entry)
      }
    },
    begin,
    recordMove,
    recordChange,
    undo: () => step('undo'),
    redo: () => step('redo'),
    clear() {
      undoStack = []
      redoStack = []
      notify()
    },
    onChange(listener: (state: EditHistoryState) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      if (disposed) return
      disposed = true
      open = null
      pendingApply = null
      undoStack = []
      redoStack = []
      listeners.clear()
      unsubscribe()
    }
  })
}

/**
 * Bind Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z and Ctrl+Y on an element. Editable
 * descendants keep their own text undo.
 *
 * @experimental
 */
export function bindHistoryKeys(
  target: HTMLElement,
  history: Pick<EditHistory, 'undo' | 'redo'>,
  onResult?: (result: EditHistoryResult, direction: 'undo' | 'redo') => void
): () => void {
  const listener = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return
    if (
      isFieldKey(
        event,
        'input,textarea,select,[contenteditable]:not([contenteditable="false"])'
      )
    )
      return
    // Cyrillic or Greek layouts report their own letter for the Z and Y keys.
    const key = /^\P{ASCII}$/u.test(event.key)
      ? event.code.replace('Key', '').toLowerCase()
      : event.key.toLowerCase()
    const direction =
      key === 'z'
        ? event.shiftKey
          ? 'redo'
          : 'undo'
        : key === 'y'
          ? 'redo'
          : null
    if (direction === null) return
    event.preventDefault()
    const result = direction === 'undo' ? history.undo() : history.redo()
    onResult?.(result, direction)
  }
  target.addEventListener('keydown', listener)
  return () => target.removeEventListener('keydown', listener)
}
