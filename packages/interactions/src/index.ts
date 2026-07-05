import {
  corePackageName,
  type GraphBounds,
  type GraphId,
  type GraphMutationResult,
  type GraphStore,
  type PackageInfo,
  type Point
} from '@graphora/core'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  fitBounds,
  panBy,
  rendererPackageName,
  zoomAt,
  type FitBoundsOptions,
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

export type PanPointerId = string | number

export interface PanState {
  readonly pointerId: PanPointerId | null
  readonly startScreenPoint: ScreenPoint | null
  readonly currentScreenPoint: ScreenPoint | null
  readonly startViewport: ViewportState | null
  readonly currentViewport: ViewportState | null
  readonly delta: ScreenPoint
}

export interface PanStartInput {
  readonly pointerId?: PanPointerId | null
  readonly screenPoint: ScreenPoint
  readonly viewport: ViewportState
}

export interface PanUpdateInput {
  readonly pointerId?: PanPointerId | null
  readonly screenPoint: ScreenPoint
}

export interface PanEndInput {
  readonly pointerId?: PanPointerId | null
}

export interface PanStateUpdate {
  readonly state: PanState
  readonly previousState: PanState
  readonly viewport: ViewportState | null
  readonly previousViewport: ViewportState | null
  readonly changed: boolean
}

export interface ViewportControlUpdate {
  readonly viewport: ViewportState
  readonly previousViewport: ViewportState
  readonly changed: boolean
}

export interface WheelZoomInput {
  readonly screenPoint: ScreenPoint
  readonly deltaY: number
  readonly sensitivity?: number
}

export interface FitNodeInput {
  readonly position: Point
  readonly radius?: number
}

export type GraphClickEvent<NodeData = unknown, EdgeData = unknown> =
  NodeClickEvent<NodeData> | EdgeClickEvent<EdgeData> | CanvasClickEvent

export interface ClickEventBase {
  readonly screenPoint: ScreenPoint
  readonly worldPoint: Point
  readonly viewport: ViewportState
}

export interface NodeClickEvent<NodeData = unknown> extends ClickEventBase {
  readonly type: 'node:clicked'
  readonly nodeId: GraphId
  readonly node: Extract<PickResult<NodeData>, { type: 'node' }>['node']
}

export interface EdgeClickEvent<EdgeData = unknown> extends ClickEventBase {
  readonly type: 'edge:clicked'
  readonly edgeId: GraphId
  readonly edge: Extract<
    PickResult<unknown, EdgeData>,
    { type: 'edge' }
  >['edge']
}

export interface CanvasClickEvent extends ClickEventBase {
  readonly type: 'canvas:clicked'
}

export const DEFAULT_PAN_STATE: PanState = freezePanState({
  pointerId: null,
  startScreenPoint: null,
  currentScreenPoint: null,
  startViewport: null,
  currentViewport: null,
  delta: { x: 0, y: 0 }
})

export function startPan(input: PanStartInput): PanStateUpdate {
  validatePoint(input.screenPoint, 'Pan screen point')

  const state = freezePanState({
    pointerId: input.pointerId ?? null,
    startScreenPoint: input.screenPoint,
    currentScreenPoint: input.screenPoint,
    startViewport: input.viewport,
    currentViewport: input.viewport,
    delta: { x: 0, y: 0 }
  })

  return panStateUpdate(DEFAULT_PAN_STATE, state)
}

export function updatePan(
  state: PanState,
  input: PanUpdateInput
): PanStateUpdate {
  if (!isPanActive(state) || !isPanPointerMatch(state, input.pointerId)) {
    return panStateUpdate(state, state)
  }

  validatePoint(input.screenPoint, 'Pan screen point')

  if (state.startScreenPoint === null || state.startViewport === null) {
    return panStateUpdate(state, state)
  }

  const delta = {
    x: input.screenPoint.x - state.startScreenPoint.x,
    y: input.screenPoint.y - state.startScreenPoint.y
  }
  const viewport = panBy(state.startViewport, delta)

  return panStateUpdate(
    state,
    freezePanState({
      ...state,
      currentScreenPoint: input.screenPoint,
      currentViewport: viewport,
      delta
    })
  )
}

export function endPan(
  state: PanState,
  input: PanEndInput = {}
): PanStateUpdate {
  if (!isPanActive(state) || !isPanPointerMatch(state, input.pointerId)) {
    return panStateUpdate(state, state)
  }

  return panStateUpdate(state, DEFAULT_PAN_STATE)
}

export function cancelPan(
  state: PanState,
  input: PanEndInput = {}
): PanStateUpdate {
  return endPan(state, input)
}

export function zoomViewportByWheel(
  viewport: ViewportState,
  input: WheelZoomInput
): ViewportControlUpdate {
  validatePoint(input.screenPoint, 'Zoom screen point')
  validateFiniteNumber(input.deltaY, 'Wheel deltaY')

  const sensitivity = input.sensitivity ?? 0.002
  validateFiniteNumber(sensitivity, 'Wheel zoom sensitivity')

  if (sensitivity <= 0) {
    throw new Error('Wheel zoom sensitivity must be greater than 0.')
  }

  const nextZoom = viewport.zoom * Math.exp(-input.deltaY * sensitivity)

  return viewportControlUpdate(
    viewport,
    zoomAt(viewport, input.screenPoint, nextZoom)
  )
}

export function fitViewportToBounds(
  viewport: ViewportState,
  bounds: GraphBounds | null,
  options?: FitBoundsOptions
): ViewportControlUpdate {
  return viewportControlUpdate(viewport, fitBounds(viewport, bounds, options))
}

export function fitViewportToNode(
  viewport: ViewportState,
  input: FitNodeInput,
  options?: FitBoundsOptions
): ViewportControlUpdate {
  validatePoint(input.position, 'Fit node position')

  const radius = input.radius ?? 0
  validateFiniteNumber(radius, 'Fit node radius')

  if (radius < 0) {
    throw new Error('Fit node radius must be greater than or equal to 0.')
  }

  return fitViewportToBounds(
    viewport,
    {
      minX: input.position.x - radius,
      minY: input.position.y - radius,
      maxX: input.position.x + radius,
      maxY: input.position.y + radius,
      width: radius * 2,
      height: radius * 2
    },
    options
  )
}

export function focusViewportOnNode(
  viewport: ViewportState,
  input: FitNodeInput,
  options?: FitBoundsOptions
): ViewportControlUpdate {
  return fitViewportToNode(viewport, input, options)
}

export function focusViewportOnNodes(
  viewport: ViewportState,
  nodes: readonly FitNodeInput[],
  options?: FitBoundsOptions
): ViewportControlUpdate {
  return fitViewportToBounds(viewport, boundsForNodes(nodes), options)
}

export function isClickWithinDragThreshold(
  startPoint: ScreenPoint,
  endPoint: ScreenPoint,
  threshold = 4
): boolean {
  validatePoint(startPoint, 'Click start point')
  validatePoint(endPoint, 'Click end point')
  validateFiniteNumber(threshold, 'Click drag threshold')

  if (threshold < 0) {
    throw new Error('Click drag threshold must be greater than or equal to 0.')
  }

  return (
    Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) <=
    threshold
  )
}

export function clickEventFromPick<NodeData = unknown, EdgeData = unknown>(
  pick: PickResult<NodeData, EdgeData> | null | undefined,
  viewport: ViewportState
): GraphClickEvent<NodeData, EdgeData> | null {
  if (pick === null || pick === undefined || pick.type === 'miss') {
    return null
  }

  if (pick.type === 'node') {
    return Object.freeze({
      type: 'node:clicked',
      nodeId: pick.nodeId,
      node: pick.node,
      screenPoint: pick.screenPoint,
      worldPoint: pick.worldPoint,
      viewport
    })
  }

  if (pick.type === 'edge') {
    return Object.freeze({
      type: 'edge:clicked',
      edgeId: pick.edgeId,
      edge: pick.edge,
      screenPoint: pick.screenPoint,
      worldPoint: pick.worldPoint,
      viewport
    })
  }

  return Object.freeze({
    type: 'canvas:clicked',
    screenPoint: pick.screenPoint,
    worldPoint: pick.worldPoint,
    viewport
  })
}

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

function isPanActive(state: PanState): boolean {
  return state.startViewport !== null
}

function isPanPointerMatch(
  state: PanState,
  pointerId: PanPointerId | null | undefined
): boolean {
  return state.pointerId === (pointerId ?? null)
}

function panStateUpdate(
  previousState: PanState,
  nextState: PanState
): PanStateUpdate {
  const changed = isPanStateChanged(previousState, nextState)

  return Object.freeze({
    state: changed ? nextState : previousState,
    previousState,
    viewport: changed
      ? nextState.currentViewport
      : previousState.currentViewport,
    previousViewport: previousState.currentViewport,
    changed
  })
}

function isPanStateChanged(
  previousState: PanState,
  nextState: PanState
): boolean {
  return (
    previousState.pointerId !== nextState.pointerId ||
    !areNullablePointsEqual(
      previousState.startScreenPoint,
      nextState.startScreenPoint
    ) ||
    !areNullablePointsEqual(
      previousState.currentScreenPoint,
      nextState.currentScreenPoint
    ) ||
    !areNullableViewportsEqual(
      previousState.startViewport,
      nextState.startViewport
    ) ||
    !areNullableViewportsEqual(
      previousState.currentViewport,
      nextState.currentViewport
    ) ||
    !arePointsEqual(previousState.delta, nextState.delta)
  )
}

function viewportControlUpdate(
  previousViewport: ViewportState,
  viewport: ViewportState
): ViewportControlUpdate {
  return Object.freeze({
    viewport,
    previousViewport,
    changed: !areViewportsEqual(previousViewport, viewport)
  })
}

function boundsForNodes(nodes: readonly FitNodeInput[]): GraphBounds | null {
  if (nodes.length === 0) {
    return null
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const node of nodes) {
    validatePoint(node.position, 'Fit node position')

    const radius = node.radius ?? 0
    validateFiniteNumber(radius, 'Fit node radius')

    if (radius < 0) {
      throw new Error('Fit node radius must be greater than or equal to 0.')
    }

    minX = Math.min(minX, node.position.x - radius)
    minY = Math.min(minY, node.position.y - radius)
    maxX = Math.max(maxX, node.position.x + radius)
    maxY = Math.max(maxY, node.position.y + radius)
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  }
}

function areNullableViewportsEqual(
  previousViewport: ViewportState | null,
  nextViewport: ViewportState | null
): boolean {
  if (previousViewport === null || nextViewport === null) {
    return previousViewport === nextViewport
  }

  return areViewportsEqual(previousViewport, nextViewport)
}

function areViewportsEqual(
  previousViewport: ViewportState,
  nextViewport: ViewportState
): boolean {
  return (
    previousViewport.width === nextViewport.width &&
    previousViewport.height === nextViewport.height &&
    previousViewport.zoom === nextViewport.zoom &&
    previousViewport.minZoom === nextViewport.minZoom &&
    previousViewport.maxZoom === nextViewport.maxZoom &&
    arePointsEqual(previousViewport.center, nextViewport.center)
  )
}

function freezePanState(state: PanState): PanState {
  return Object.freeze({
    pointerId: state.pointerId,
    startScreenPoint: freezeNullablePoint(state.startScreenPoint),
    currentScreenPoint: freezeNullablePoint(state.currentScreenPoint),
    startViewport: state.startViewport,
    currentViewport: state.currentViewport,
    delta: freezePoint(state.delta)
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

function validateFiniteNumber(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`)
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
