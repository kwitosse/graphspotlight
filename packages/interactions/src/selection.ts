import type {
  GraphId,
  GraphSnapshot,
  NeighborDirection
} from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import { DEFAULT_INTERACTION_RENDER_STATE } from '@graphspotlight/renderer/internal'

export interface SelectionState {
  readonly selectedNodeIds: readonly GraphId[]
  readonly selectedEdgeIds: readonly GraphId[]
}

export interface SelectionStateInput {
  readonly selectedNodeIds?: readonly GraphId[]
  readonly selectedEdgeIds?: readonly GraphId[]
}

export type SelectionTarget =
  | { readonly type: 'node'; readonly nodeId: GraphId }
  | { readonly type: 'edge'; readonly edgeId: GraphId }

export interface SelectionStateUpdate {
  readonly state: SelectionState
  readonly previousState: SelectionState
  readonly changed: boolean
}

export const DEFAULT_SELECTION_STATE: SelectionState = freezeSelectionState({
  selectedNodeIds: [],
  selectedEdgeIds: []
})

/**
 * Creates an immutable selection from node and edge ids. Repeated ids are
 * dropped.
 */
export function createSelectionState(
  input: SelectionStateInput = {}
): SelectionState {
  const selectedNodeIds = uniqueIds(input.selectedNodeIds ?? [])
  const selectedEdgeIds = uniqueIds(input.selectedEdgeIds ?? [])

  if (selectedNodeIds.length === 0 && selectedEdgeIds.length === 0) {
    return DEFAULT_SELECTION_STATE
  }

  return freezeSelectionState({
    selectedNodeIds,
    selectedEdgeIds
  })
}

/** Adds a node or an edge to the selection. */
export function selectItem(
  state: SelectionState,
  target: SelectionTarget
): SelectionStateUpdate {
  if (isSelectionTargetSelected(state, target)) {
    return selectionUpdate(state, state)
  }

  return replaceSelection(state, addSelectionTarget(state, target))
}

export function deselectItem(
  state: SelectionState,
  target: SelectionTarget
): SelectionStateUpdate {
  if (!isSelectionTargetSelected(state, target)) {
    return selectionUpdate(state, state)
  }

  return replaceSelection(state, removeSelectionTarget(state, target))
}

/**
 * Adds a node or an edge to the selection, or removes it when it is already
 * selected.
 */
export function toggleSelection(
  state: SelectionState,
  target: SelectionTarget
): SelectionStateUpdate {
  return isSelectionTargetSelected(state, target)
    ? deselectItem(state, target)
    : selectItem(state, target)
}

/** Replaces the whole selection and reports whether it changed. */
export function replaceSelection(
  state: SelectionState,
  input: SelectionStateInput
): SelectionStateUpdate {
  return selectionUpdate(state, createSelectionState(input))
}

export function clearSelection(state: SelectionState): SelectionStateUpdate {
  return replaceSelection(state, DEFAULT_SELECTION_STATE)
}

/**
 * Adds the neighbors of the selected nodes and the edges to them. A selected
 * edge adds both of its ends. Every call goes one step further. Pass
 * `engine.viewSnapshot()` to follow only what filters and groups show, or
 * `engine.snapshot()` for the whole graph. Edges without a direction count both
 * ways.
 */
export function expandSelection(
  graph: Pick<GraphSnapshot, 'edges'>,
  state: SelectionState,
  options: { readonly direction?: NeighborDirection } = {}
): SelectionStateUpdate {
  const { direction = 'both' } = options
  // Ids 1 and '1' name the same item, and the selection keeps its own form.
  const nodes = new Map(state.selectedNodeIds.map((id) => [String(id), id]))
  const edges = new Map(state.selectedEdgeIds.map((id) => [String(id), id]))
  const add = (items: Map<string, GraphId>, key: string, id: GraphId) => {
    if (!items.has(key)) items.set(key, id)
  }
  const from = new Set(nodes.keys())
  for (const edge of graph.edges) {
    const leads =
      (from.has(edge.sourceKey) && (direction !== 'in' || !edge.directed)) ||
      (from.has(edge.targetKey) && (direction !== 'out' || !edge.directed))
    if (!leads && !edges.has(edge.key)) continue
    add(edges, edge.key, edge.id)
    add(nodes, edge.sourceKey, edge.source)
    add(nodes, edge.targetKey, edge.target)
  }
  return replaceSelection(state, {
    selectedNodeIds: [...nodes.values()],
    selectedEdgeIds: [...edges.values()]
  })
}

/**
 * Copies the selected ids into the interaction state that a renderer draws.
 * Other fields of `interaction` are kept.
 */
export function selectionToInteractionRenderState(
  selection: SelectionState,
  interaction: InteractionRenderState = DEFAULT_INTERACTION_RENDER_STATE
): InteractionRenderState {
  return Object.freeze({
    ...interaction,
    selectedNodeIds: selection.selectedNodeIds,
    selectedEdgeIds: selection.selectedEdgeIds
  })
}

function addSelectionTarget(
  state: SelectionState,
  target: SelectionTarget
): SelectionStateInput {
  if (target.type === 'node') {
    return {
      selectedNodeIds: [...state.selectedNodeIds, target.nodeId],
      selectedEdgeIds: state.selectedEdgeIds
    }
  }

  return {
    selectedNodeIds: state.selectedNodeIds,
    selectedEdgeIds: [...state.selectedEdgeIds, target.edgeId]
  }
}

function removeSelectionTarget(
  state: SelectionState,
  target: SelectionTarget
): SelectionStateInput {
  if (target.type === 'node') {
    return {
      selectedNodeIds: state.selectedNodeIds.filter(
        (id) => id !== target.nodeId
      ),
      selectedEdgeIds: state.selectedEdgeIds
    }
  }

  return {
    selectedNodeIds: state.selectedNodeIds,
    selectedEdgeIds: state.selectedEdgeIds.filter((id) => id !== target.edgeId)
  }
}

function isSelectionTargetSelected(
  state: SelectionState,
  target: SelectionTarget
): boolean {
  return target.type === 'node'
    ? state.selectedNodeIds.includes(target.nodeId)
    : state.selectedEdgeIds.includes(target.edgeId)
}

function selectionUpdate(
  previousState: SelectionState,
  nextState: SelectionState
): SelectionStateUpdate {
  const changed = isSelectionStateChanged(previousState, nextState)

  return Object.freeze({
    state: changed ? nextState : previousState,
    previousState,
    changed
  })
}

function isSelectionStateChanged(
  previousState: SelectionState,
  nextState: SelectionState
): boolean {
  return (
    !areIdsEqual(previousState.selectedNodeIds, nextState.selectedNodeIds) ||
    !areIdsEqual(previousState.selectedEdgeIds, nextState.selectedEdgeIds)
  )
}

function areIdsEqual(
  previousIds: readonly GraphId[],
  nextIds: readonly GraphId[]
): boolean {
  if (previousIds.length !== nextIds.length) {
    return false
  }

  return previousIds.every((id, index) => id === nextIds[index])
}

export function uniqueIds(ids: readonly GraphId[]): readonly GraphId[] {
  return [...new Set(ids)]
}

export function toggleNodeIds(
  selectedNodeIds: readonly GraphId[],
  toggledNodeIds: readonly GraphId[]
): readonly GraphId[] {
  const toggled = new Set(toggledNodeIds)
  const remaining = selectedNodeIds.filter((id) => !toggled.has(id))
  const added = toggledNodeIds.filter((id) => !selectedNodeIds.includes(id))

  return uniqueIds([...remaining, ...added])
}

function freezeSelectionState(state: SelectionState): SelectionState {
  return Object.freeze({
    selectedNodeIds: Object.freeze([...state.selectedNodeIds]),
    selectedEdgeIds: Object.freeze([...state.selectedEdgeIds])
  })
}
