import {
  corePackageName,
  type GraphId,
  type GraphMutationResult,
  type GraphStore,
  type PackageInfo,
  type Point
} from '@graphora/core'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  rendererPackageName,
  type InteractionRenderState,
  type PickResult,
  type ScreenPoint,
  type ViewportState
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

export type DragPointerId = string | number

export interface NodeDragState {
  readonly draggingNodeId: GraphId | null
  readonly pointerId: DragPointerId | null
  readonly startScreenPoint: ScreenPoint | null
  readonly currentScreenPoint: ScreenPoint | null
  readonly startNodePosition: Point | null
  readonly currentNodePosition: Point | null
  readonly delta: Point
  readonly viewportZoom: number | null
}

export interface NodeDragStartInput {
  readonly nodeId: GraphId
  readonly pointerId?: DragPointerId | null
  readonly screenPoint: ScreenPoint
  readonly nodePosition: Point
  readonly viewport: ViewportState
}

export interface NodeDragUpdateInput {
  readonly pointerId?: DragPointerId | null
  readonly screenPoint: ScreenPoint
  readonly viewport: ViewportState
}

export interface NodeDragEndInput {
  readonly pointerId?: DragPointerId | null
}

export interface NodeDragStateUpdate {
  readonly state: NodeDragState
  readonly previousState: NodeDragState
  readonly changed: boolean
}

export const DEFAULT_NODE_DRAG_STATE: NodeDragState = freezeNodeDragState({
  draggingNodeId: null,
  pointerId: null,
  startScreenPoint: null,
  currentScreenPoint: null,
  startNodePosition: null,
  currentNodePosition: null,
  delta: { x: 0, y: 0 },
  viewportZoom: null
})

export function startNodeDrag(input: NodeDragStartInput): NodeDragStateUpdate {
  const pointerId = input.pointerId ?? null
  validatePoint(input.screenPoint, 'Drag screen point')
  validatePoint(input.nodePosition, 'Drag node position')
  validateViewportZoom(input.viewport)

  return nodeDragUpdate(
    DEFAULT_NODE_DRAG_STATE,
    freezeNodeDragState({
      draggingNodeId: input.nodeId,
      pointerId,
      startScreenPoint: input.screenPoint,
      currentScreenPoint: input.screenPoint,
      startNodePosition: input.nodePosition,
      currentNodePosition: input.nodePosition,
      delta: { x: 0, y: 0 },
      viewportZoom: input.viewport.zoom
    })
  )
}

export function updateNodeDrag(
  state: NodeDragState,
  input: NodeDragUpdateInput
): NodeDragStateUpdate {
  if (!isNodeDragActive(state) || !isDragPointerMatch(state, input.pointerId)) {
    return nodeDragUpdate(state, state)
  }

  validatePoint(input.screenPoint, 'Drag screen point')
  validateViewportZoom(input.viewport)

  const startScreenPoint = state.startScreenPoint
  const startNodePosition = state.startNodePosition

  if (startScreenPoint === null || startNodePosition === null) {
    return nodeDragUpdate(state, state)
  }

  const delta = {
    x: (input.screenPoint.x - startScreenPoint.x) / input.viewport.zoom,
    y: (input.screenPoint.y - startScreenPoint.y) / input.viewport.zoom
  }
  const currentNodePosition = {
    x: startNodePosition.x + delta.x,
    y: startNodePosition.y + delta.y
  }

  return nodeDragUpdate(
    state,
    freezeNodeDragState({
      ...state,
      currentScreenPoint: input.screenPoint,
      currentNodePosition,
      delta,
      viewportZoom: input.viewport.zoom
    })
  )
}

export function endNodeDrag(
  state: NodeDragState,
  input: NodeDragEndInput = {}
): NodeDragStateUpdate {
  if (!isNodeDragActive(state) || !isDragPointerMatch(state, input.pointerId)) {
    return nodeDragUpdate(state, state)
  }

  return nodeDragUpdate(state, DEFAULT_NODE_DRAG_STATE)
}

export function cancelNodeDrag(
  state: NodeDragState,
  input: NodeDragEndInput = {}
): NodeDragStateUpdate {
  return endNodeDrag(state, input)
}

export function applyNodeDragPosition<NodeData = unknown, EdgeData = unknown>(
  store: GraphStore<NodeData, EdgeData>,
  state: NodeDragState
): GraphMutationResult | null {
  if (
    state.draggingNodeId === null ||
    state.currentNodePosition === null ||
    !isNodeDragActive(state)
  ) {
    return null
  }

  return store.updateNodePosition(
    state.draggingNodeId,
    state.currentNodePosition
  )
}

export function dragToInteractionRenderState(
  drag: NodeDragState,
  interaction: InteractionRenderState = DEFAULT_INTERACTION_RENDER_STATE
): InteractionRenderState {
  return Object.freeze({
    ...interaction,
    draggingNodeId: drag.draggingNodeId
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

function isNodeDragActive(state: NodeDragState): boolean {
  return state.draggingNodeId !== null
}

function isDragPointerMatch(
  state: NodeDragState,
  pointerId: DragPointerId | null | undefined
): boolean {
  return state.pointerId === (pointerId ?? null)
}

function nodeDragUpdate(
  previousState: NodeDragState,
  nextState: NodeDragState
): NodeDragStateUpdate {
  const changed = isNodeDragStateChanged(previousState, nextState)

  return Object.freeze({
    state: changed ? nextState : previousState,
    previousState,
    changed
  })
}

function isNodeDragStateChanged(
  previousState: NodeDragState,
  nextState: NodeDragState
): boolean {
  return (
    previousState.draggingNodeId !== nextState.draggingNodeId ||
    previousState.pointerId !== nextState.pointerId ||
    !areNullablePointsEqual(
      previousState.startScreenPoint,
      nextState.startScreenPoint
    ) ||
    !areNullablePointsEqual(
      previousState.currentScreenPoint,
      nextState.currentScreenPoint
    ) ||
    !areNullablePointsEqual(
      previousState.startNodePosition,
      nextState.startNodePosition
    ) ||
    !areNullablePointsEqual(
      previousState.currentNodePosition,
      nextState.currentNodePosition
    ) ||
    !arePointsEqual(previousState.delta, nextState.delta) ||
    previousState.viewportZoom !== nextState.viewportZoom
  )
}

function areNullablePointsEqual(
  previousPoint: Point | null,
  nextPoint: Point | null
): boolean {
  if (previousPoint === null || nextPoint === null) {
    return previousPoint === nextPoint
  }

  return arePointsEqual(previousPoint, nextPoint)
}

function arePointsEqual(previousPoint: Point, nextPoint: Point): boolean {
  return previousPoint.x === nextPoint.x && previousPoint.y === nextPoint.y
}

function freezeNodeDragState(state: NodeDragState): NodeDragState {
  return Object.freeze({
    draggingNodeId: state.draggingNodeId,
    pointerId: state.pointerId,
    startScreenPoint: freezeNullablePoint(state.startScreenPoint),
    currentScreenPoint: freezeNullablePoint(state.currentScreenPoint),
    startNodePosition: freezeNullablePoint(state.startNodePosition),
    currentNodePosition: freezeNullablePoint(state.currentNodePosition),
    delta: freezePoint(state.delta),
    viewportZoom: state.viewportZoom
  })
}

function freezeNullablePoint<TPoint extends Point | ScreenPoint>(
  point: TPoint | null
): TPoint | null {
  return point === null ? null : freezePoint(point)
}

function freezePoint<TPoint extends Point | ScreenPoint>(
  point: TPoint
): TPoint {
  return Object.freeze({
    x: point.x,
    y: point.y
  }) as TPoint
}

function validatePoint(point: Point | ScreenPoint, label: string): void {
  if (
    typeof point !== 'object' ||
    point === null ||
    typeof point.x !== 'number' ||
    !Number.isFinite(point.x) ||
    typeof point.y !== 'number' ||
    !Number.isFinite(point.y)
  ) {
    throw new Error(`${label} must contain finite x and y numbers.`)
  }
}

function validateViewportZoom(viewport: ViewportState): void {
  if (
    typeof viewport !== 'object' ||
    viewport === null ||
    typeof viewport.zoom !== 'number' ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0
  ) {
    throw new Error('Drag viewport zoom must be a positive finite number.')
  }
}
