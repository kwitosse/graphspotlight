import { corePackageName, type GraphId, type PackageInfo } from '@graphora/core'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  rendererPackageName,
  type InteractionRenderState,
  type PickResult
} from '@graphora/renderer'

export const interactionsPackageName = '@graphora/interactions'

export const interactionsPackageInfo: PackageInfo = {
  name: interactionsPackageName,
  area: 'interactions'
}

export const interactionsPackageDependencies = [
  corePackageName,
  rendererPackageName
] as const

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

export function toggleSelection(
  state: SelectionState,
  target: SelectionTarget
): SelectionStateUpdate {
  return isSelectionTargetSelected(state, target)
    ? deselectItem(state, target)
    : selectItem(state, target)
}

export function replaceSelection(
  state: SelectionState,
  input: SelectionStateInput
): SelectionStateUpdate {
  return selectionUpdate(state, createSelectionState(input))
}

export function clearSelection(state: SelectionState): SelectionStateUpdate {
  return replaceSelection(state, DEFAULT_SELECTION_STATE)
}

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

export interface HoverState {
  readonly hoveredNodeId: GraphId | null
  readonly hoveredEdgeId: GraphId | null
}

export type HoverTarget =
  | { readonly type: 'node'; readonly nodeId: GraphId }
  | { readonly type: 'edge'; readonly edgeId: GraphId }
  | null

export interface HoverStateUpdate {
  readonly state: HoverState
  readonly previousState: HoverState
  readonly changed: boolean
}

export const DEFAULT_HOVER_STATE: HoverState = freezeHoverState({
  hoveredNodeId: null,
  hoveredEdgeId: null
})

export function createHoverState(target: HoverTarget = null): HoverState {
  if (target === null) {
    return DEFAULT_HOVER_STATE
  }

  if (target.type === 'node') {
    return freezeHoverState({
      hoveredNodeId: target.nodeId,
      hoveredEdgeId: null
    })
  }

  return freezeHoverState({
    hoveredNodeId: null,
    hoveredEdgeId: target.edgeId
  })
}

export function hoverTargetFromPick(
  pick: PickResult | null | undefined
): HoverTarget {
  if (pick?.type === 'node') {
    return {
      type: 'node',
      nodeId: pick.nodeId
    }
  }

  if (pick?.type === 'edge') {
    return {
      type: 'edge',
      edgeId: pick.edgeId
    }
  }

  return null
}

export function updateHover(
  state: HoverState,
  target: HoverTarget
): HoverStateUpdate {
  const nextState = createHoverState(target)
  const changed = isHoverStateChanged(state, nextState)

  return Object.freeze({
    state: changed ? nextState : state,
    previousState: state,
    changed
  })
}

export function updateHoverFromPick(
  state: HoverState,
  pick: PickResult | null | undefined
): HoverStateUpdate {
  return updateHover(state, hoverTargetFromPick(pick))
}

export function clearHover(state: HoverState): HoverStateUpdate {
  return updateHover(state, null)
}

function isHoverStateChanged(
  previousState: HoverState,
  nextState: HoverState
): boolean {
  return (
    previousState.hoveredNodeId !== nextState.hoveredNodeId ||
    previousState.hoveredEdgeId !== nextState.hoveredEdgeId
  )
}

function freezeHoverState(state: HoverState): HoverState {
  return Object.freeze({
    hoveredNodeId: state.hoveredNodeId,
    hoveredEdgeId: state.hoveredEdgeId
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

function uniqueIds(ids: readonly GraphId[]): readonly GraphId[] {
  return [...new Set(ids)]
}

function freezeSelectionState(state: SelectionState): SelectionState {
  return Object.freeze({
    selectedNodeIds: Object.freeze([...state.selectedNodeIds]),
    selectedEdgeIds: Object.freeze([...state.selectedEdgeIds])
  })
}
