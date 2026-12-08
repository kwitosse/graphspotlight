import type {
  GraphAttributeValue,
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphEdge,
  GraphEvent,
  GraphId,
  GraphNode,
  GraphStore,
  InternalGraphId
} from '@graphspotlight/core'
import type { EdgeEditPlan, EdgeEditCommitResult } from './connections.js'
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

/**
 * Recorded state of one touched item before and after an entry.
 * @inline
 */
interface ItemChange<T> {
  readonly id: GraphId
  readonly before: T | undefined
  readonly after: T | undefined
}

/** One undoable step: every node and edge it touched, before and after. */
export interface EditHistoryEntry {
  readonly label: string
  readonly nodes: readonly ItemChange<GraphNode<unknown>>[]
  readonly edges: readonly ItemChange<GraphEdge<unknown>>[]
}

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

export type EditHistoryResult =
  | {
      readonly ok: true
      readonly label: string
      readonly result: GraphBatchMutationResult
    }
  | {
      readonly ok: false
      readonly reason: 'empty' | 'conflict' | 'busy'
      readonly message: string
    }

/** An open recording; everything mutated until `end()` becomes one step. */
export interface EditTransaction {
  readonly label: string
  /** Close and record. Returns null when nothing changed. */
  end(): EditHistoryEntry | null
  /** Close and restore the state from the transaction start. */
  rollback(): void
}

export interface EditHistoryOptions {
  /** Oldest entries are dropped beyond this. Default 100. */
  readonly limit?: number
}

/**
 * Data undo/redo over a graph store. Each entry stores the touched items'
 * before/after records, so undo and redo are exact inverse batches. Changes
 * made outside the history to other items do not block undo; a change to an
 * item an entry touched makes that entry a conflict, which is refused and
 * dropped instead of overwriting newer data. Loading or clearing the graph
 * resets the history, including during an undo or redo. Nested undo or redo
 * calls from store listeners return a busy result while a restore publishes.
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
  /** Record arbitrary store mutations, such as a node drag, as one step. */
  begin(label: string): EditTransaction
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
  if (a === undefined || b === undefined) return a === b
  return (
    a.key === b.key &&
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
  if (a === undefined || b === undefined) return a === b
  return (
    a.key === b.key &&
    a.sourceKey === b.sourceKey &&
    a.targetKey === b.targetKey &&
    a.directed === b.directed &&
    a.label === b.label &&
    Object.is(a.data, b.data) &&
    plainEqual(a.attributes, b.attributes)
  )
}

/** Build the batch that turns the current state of touched items into `to`. */
function restoreOperations<N, E>(
  store: GraphStore<N, E>,
  entry: EditHistoryEntry,
  direction: 'undo' | 'redo'
):
  | { ok: true; operations: GraphBatchOperation<N, E>[] }
  | { ok: false; message: string } {
  const from = <T>(change: ItemChange<T>) =>
    direction === 'undo' ? change.after : change.before
  const to = <T>(change: ItemChange<T>) =>
    direction === 'undo' ? change.before : change.after
  const touchedEdges = new Set<InternalGraphId>()
  for (const change of entry.edges) {
    const record = change.before ?? change.after
    if (record) touchedEdges.add(record.key)
  }
  // Conflict check: every touched item must still be exactly as recorded.
  for (const change of entry.nodes) {
    if (!sameNode(store.getNode(change.id) as GraphNode<unknown>, from(change)))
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
  const removeNodes: GraphBatchOperation<N, E>[] = []
  const addNodes: GraphBatchOperation<N, E>[] = []
  const updateNodes: GraphBatchOperation<N, E>[] = []
  const addEdges: GraphBatchOperation<N, E>[] = []
  const updateEdges: GraphBatchOperation<N, E>[] = []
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
    } else if (!current && target) {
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
    if (current && !target) {
      // Edges cascaded away by a node removal in this same batch are gone.
      removeEdges.push({ type: 'remove-edge', id: change.id })
    } else if (!current && target) {
      addEdges.push({
        type: 'add-edge',
        edge: {
          id: target.id,
          source: target.source,
          target: target.target,
          directed: target.directed,
          ...(target.label === undefined ? {} : { label: target.label }),
          ...(target.data === undefined ? {} : { data: target.data as E }),
          attributes: { ...target.attributes }
        }
      })
    } else if (current && target) {
      if (
        current.sourceKey !== target.sourceKey ||
        current.targetKey !== target.targetKey ||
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
  return {
    ok: true,
    operations: [
      ...removeEdges,
      ...removeNodes,
      ...addNodes,
      ...updateNodes,
      ...addEdges,
      ...updateEdges
    ]
  }
}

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
    nodeIds: Map<InternalGraphId, GraphId>
    edgeIds: Map<InternalGraphId, GraphId>
  } | null = null
  let pendingEntry: EditHistoryEntry | null = null
  let restoring = false
  let disposed = false
  let replacementVersion = store.getGraphReplacementVersion()
  let replacementPending = false
  const recording = () => open !== null || pendingEntry !== null

  const synchronizeReplacement = () => {
    const current = store.getGraphReplacementVersion()
    if (current === replacementVersion) return
    replacementVersion = current
    replacementPending = true
    undoStack = []
    redoStack = []
    open = null
    pendingEntry = null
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
  const touchNode = (id: GraphId) => {
    const node =
      store.getNode(id) ?? open?.before.nodes.find((n) => n.id === id)
    if (open && node) open.nodeIds.set(node.key, node.id)
  }
  const touchEdge = (id: GraphId) => {
    const edge =
      store.getEdge(id) ?? open?.before.edges.find((e) => e.id === id)
    if (open && edge) open.edgeIds.set(edge.key, edge.id)
  }

  const unsubscribe = store.onAny((event: GraphEvent<NodeData, EdgeData>) => {
    notifyReplacement()
    if (restoring || open === null || event.version <= replacementVersion)
      return
    switch (event.type) {
      case 'node:added':
      case 'node:updated':
      case 'node:position-updated':
        open.nodeIds.set(event.nodeKey, event.nodeId)
        break
      case 'node:removed':
        open.nodeIds.set(event.nodeKey, event.nodeId)
        event.removedEdgeIds.forEach(touchEdge)
        break
      case 'node:positions-updated':
        event.nodeIds.forEach(touchNode)
        break
      case 'edge:added':
      case 'edge:updated':
      case 'edge:removed':
        open.edgeIds.set(event.edgeKey, event.edgeId)
        break
      case 'graph:batch-applied':
        event.affectedNodeIds.forEach(touchNode)
        event.affectedEdgeIds.forEach(touchEdge)
        break
    }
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
    const beforeNodes = new Map(current.before.nodes.map((n) => [n.key, n]))
    const beforeEdges = new Map(current.before.edges.map((e) => [e.key, e]))
    // Edges of removed nodes are part of the step even without events.
    for (const [key, id] of current.nodeIds)
      if (store.getNode(id) === undefined && beforeNodes.has(key))
        for (const edge of current.before.edges)
          if (edge.sourceKey === key || edge.targetKey === key)
            current.edgeIds.set(edge.key, edge.id)
    const nodes = [...current.nodeIds]
      .map(([key, id]) => ({
        id,
        before: beforeNodes.get(key) as GraphNode<unknown> | undefined,
        after: store.getNode(id) as GraphNode<unknown> | undefined
      }))
      .filter((change) => !sameNode(change.before, change.after))
    const edges = [...current.edgeIds]
      .map(([key, id]) => ({
        id,
        before: beforeEdges.get(key) as GraphEdge<unknown> | undefined,
        after: store.getEdge(id) as GraphEdge<unknown> | undefined
      }))
      .filter((change) => !sameEdge(change.before, change.after))
    if (nodes.length === 0 && edges.length === 0) {
      notify()
      return null
    }
    const entry: EditHistoryEntry = Object.freeze({
      label: current.label,
      nodes: Object.freeze(nodes),
      edges: Object.freeze(edges)
    })
    record(entry)
    notify()
    return entry
  }

  const begin = (label: string): EditTransaction => {
    assertUsable()
    synchronizeReplacement()
    if (typeof label !== 'string' || label === '')
      throw new TypeError('History labels must be nonempty strings.')
    if (restoring || recording())
      throw new Error('A history transaction is already open.')
    const transaction = {
      label,
      before: store.snapshot(),
      nodeIds: new Map(),
      edgeIds: new Map()
    }
    open = transaction
    notify()
    let finished = false
    return Object.freeze({
      label,
      end() {
        synchronizeReplacement()
        if (finished || open !== transaction) return null
        finished = true
        return close()
      },
      rollback() {
        synchronizeReplacement()
        if (finished || open !== transaction) return
        finished = true
        const entry = close()
        if (entry) {
          undoStack.pop()
          restore(entry, 'undo')
          notify()
        }
      }
    })
  }

  const restore = (
    entry: EditHistoryEntry,
    direction: 'undo' | 'redo'
  ): EditHistoryResult => {
    const planned = restoreOperations(store, entry, direction)
    if (!planned.ok)
      return { ok: false, reason: 'conflict', message: planned.message }
    restoring = true
    try {
      const result = store.applyBatch(planned.operations, {
        id: `graphora-history:${direction}`
      })
      return { ok: true, label: entry.label, result }
    } finally {
      restoring = false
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

    const version = store.getVersion()
    let result: EditHistoryResult
    try {
      result = restore(entry, direction)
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

  const apply = (
    label: string,
    operations: readonly GraphBatchOperation<NodeData, EdgeData>[]
  ): GraphBatchMutationResult => {
    const transaction = begin(label)
    try {
      const result = store.applyBatch(operations, {
        id: `graphora-history:${label}`
      })
      transaction.end()
      return result
    } catch (error) {
      if (open !== null) {
        // A thrown replacement listener can prevent the reset event from reaching history.
        synchronizeReplacement()
        const notifyingReplacement = replacementPending
        open = null
        try {
          notify()
        } catch (notificationError) {
          // Preserve the original graph listener error during a replacement.
          if (!notifyingReplacement) throw notificationError
        }
      }
      throw error
    }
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

  function applyPreparedEntry(
    entry: EditHistoryEntry,
    operations: readonly GraphBatchOperation<NodeData, EdgeData>[],
    baseVersion: number
  ) {
    pendingEntry = entry
    const finish = () => {
      notifyReplacement()
      if (pendingEntry !== entry) return
      pendingEntry = null
      // A listener can throw after the store advances its version.
      if (store.getVersion() > baseVersion) {
        record(entry)
        notify()
      }
    }
    let result: GraphBatchMutationResult
    try {
      result = store.applyBatch(operations, {
        id: `graphora-history:${entry.label}`
      })
    } catch (error) {
      try {
        finish()
      } catch {
        // Preserve the original store listener exception.
      }
      throw error
    }
    finish()
    return { ok: true as const, result }
  }

  return Object.freeze({
    getState: state,
    apply,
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
      return applyPreparedEntry(entry, plan.operations, plan.baseVersion)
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
      return applyPreparedEntry(entry, plan.operations, plan.baseVersion)
    },
    begin,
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
      pendingEntry = null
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
 */
export function bindHistoryKeys(
  target: HTMLElement,
  history: Pick<EditHistory, 'undo' | 'redo'>,
  onResult?: (result: EditHistoryResult, direction: 'undo' | 'redo') => void
): () => void {
  const listener = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return
    const element = event.target as Element | null
    if (
      element?.closest?.(
        'input,textarea,select,[contenteditable]:not([contenteditable="false"])'
      )
    )
      return
    const key = event.key.toLowerCase()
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
