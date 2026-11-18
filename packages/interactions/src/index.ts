import {
  corePackageName,
  type GraphBounds,
  type GraphId,
  type GraphMutationResult,
  type GraphSnapshot,
  type GraphStore,
  type PackageInfo,
  type Point
} from '@graphora/core'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  fitBounds,
  panBy,
  rendererPackageName,
  screenToWorld,
  zoomAt,
  type FitBoundsOptions,
  type InteractionRenderState,
  type PickResult,
  type LabelHit,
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

export type HighlightSource =
  'hover' | 'focus' | 'selection' | 'programmatic' | null

export interface HighlightState {
  readonly highlightedNodeIds: readonly GraphId[]
  readonly highlightedEdgeIds: readonly GraphId[]
  readonly source: HighlightSource
}

export interface HighlightStateInput {
  readonly highlightedNodeIds?: readonly GraphId[]
  readonly highlightedEdgeIds?: readonly GraphId[]
  readonly source?: HighlightSource
}

export type NeighborhoodHighlightMode =
  'direct' | 'inbound' | 'outbound' | 'all'

export interface NeighborhoodHighlightInput {
  readonly nodeId: GraphId
  readonly mode?: NeighborhoodHighlightMode
  readonly source?: HighlightSource
}

export function createHighlightState(
  input: HighlightStateInput = {}
): HighlightState {
  return freezeHighlightState({
    highlightedNodeIds: uniqueHighlightIds(input.highlightedNodeIds),
    highlightedEdgeIds: uniqueHighlightIds(input.highlightedEdgeIds),
    source: input.source ?? null
  })
}

export function replaceHighlight(
  state: HighlightState,
  input: HighlightStateInput
): HighlightState {
  void state
  return createHighlightState(input)
}

export function clearHighlight(state?: HighlightState): HighlightState {
  void state
  return createHighlightState()
}

export function highlightExplicitTargets(
  input: HighlightStateInput
): HighlightState {
  return createHighlightState(input)
}

export function highlightNeighborhood<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  input: NeighborhoodHighlightInput
): HighlightState {
  const nodesByKey = new Map<string, (typeof graph.nodes)[number]>()
  for (const candidate of graph.nodes) {
    if (!nodesByKey.has(candidate.key)) {
      nodesByKey.set(candidate.key, candidate)
    }
  }

  const node = nodesByKey.get(String(input.nodeId))
  if (!node) {
    return createHighlightState({ source: input.source ?? 'programmatic' })
  }

  const mode = input.mode ?? 'direct'
  const nodeIds: GraphId[] = [node.id]
  const edgeIds: GraphId[] = []

  for (const edge of graph.edges) {
    const outbound = edge.sourceKey === node.key
    const inbound = edge.targetKey === node.key
    const include =
      mode === 'direct' || mode === 'all'
        ? outbound || inbound
        : mode === 'outbound'
          ? outbound || (!edge.directed && inbound)
          : inbound || (!edge.directed && outbound)

    if (!include) continue
    edgeIds.push(edge.id)
    const neighborKey = outbound ? edge.targetKey : edge.sourceKey
    const neighbor = nodesByKey.get(neighborKey)
    if (neighbor) nodeIds.push(neighbor.id)
  }

  return createHighlightState({
    highlightedNodeIds: nodeIds,
    highlightedEdgeIds: edgeIds,
    source: input.source ?? 'programmatic'
  })
}

export function highlightToInteractionRenderState(
  highlight: HighlightState,
  interaction: InteractionRenderState = DEFAULT_INTERACTION_RENDER_STATE
): InteractionRenderState {
  return {
    ...interaction,
    highlightedNodeIds: highlight.highlightedNodeIds,
    highlightedEdgeIds: highlight.highlightedEdgeIds
  }
}

function uniqueHighlightIds(
  ids: readonly GraphId[] | undefined
): readonly GraphId[] {
  return Object.freeze([...new Set(ids ?? [])])
}

function freezeHighlightState(state: HighlightState): HighlightState {
  return Object.freeze(state)
}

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

export type GraphContextMenuEvent<NodeData = unknown, EdgeData = unknown> =
  | NodeContextMenuEvent<NodeData>
  | EdgeContextMenuEvent<EdgeData>
  | CanvasContextMenuEvent

export type GraphTooltipEvent<NodeData = unknown, EdgeData = unknown> =
  NodeTooltipEvent<NodeData> | EdgeTooltipEvent<EdgeData> | CanvasTooltipEvent

export type ContextMenuTrigger = 'pointer' | 'keyboard' | 'programmatic'
export type TooltipTrigger = 'hover' | 'focus' | 'click' | 'programmatic'

export interface ClickEventBase {
  readonly label?: LabelHit
  readonly screenPoint: ScreenPoint
  readonly worldPoint: Point
  readonly viewport: ViewportState
}

export interface ContextMenuOptions {
  readonly trigger?: ContextMenuTrigger
}

export interface ContextMenuEventBase extends ClickEventBase {
  readonly trigger: ContextMenuTrigger
}

export interface TooltipOptions {
  readonly trigger?: TooltipTrigger
  readonly showDelayMs?: number
  readonly hideDelayMs?: number
}

export interface TooltipEventBase extends ClickEventBase {
  readonly trigger: TooltipTrigger
  readonly showDelayMs: number
  readonly hideDelayMs: number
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

export interface NodeContextMenuEvent<
  NodeData = unknown
> extends ContextMenuEventBase {
  readonly type: 'node:context-menu'
  readonly nodeId: GraphId
  readonly node: Extract<PickResult<NodeData>, { type: 'node' }>['node']
}

export interface EdgeContextMenuEvent<
  EdgeData = unknown
> extends ContextMenuEventBase {
  readonly type: 'edge:context-menu'
  readonly edgeId: GraphId
  readonly edge: Extract<
    PickResult<unknown, EdgeData>,
    { type: 'edge' }
  >['edge']
}

export interface CanvasContextMenuEvent extends ContextMenuEventBase {
  readonly type: 'canvas:context-menu'
}

export interface NodeTooltipEvent<NodeData = unknown> extends TooltipEventBase {
  readonly type: 'node:tooltip'
  readonly nodeId: GraphId
  readonly node: Extract<PickResult<NodeData>, { type: 'node' }>['node']
}

export interface EdgeTooltipEvent<EdgeData = unknown> extends TooltipEventBase {
  readonly type: 'edge:tooltip'
  readonly edgeId: GraphId
  readonly edge: Extract<
    PickResult<unknown, EdgeData>,
    { type: 'edge' }
  >['edge']
}

export interface CanvasTooltipEvent extends TooltipEventBase {
  readonly type: 'canvas:tooltip'
}

export type LassoPointerId = string | number
export type LassoMode = 'rectangle' | 'polygon'
export type LassoSelectionMode = 'replace' | 'add' | 'toggle' | 'subtract'

export interface LassoState {
  readonly active: boolean
  readonly mode: LassoMode
  readonly pointerId: LassoPointerId | null
  readonly startScreenPoint: ScreenPoint | null
  readonly currentScreenPoint: ScreenPoint | null
  readonly screenPoints: readonly ScreenPoint[]
  readonly worldPoints: readonly Point[]
  readonly screenBounds: GraphBounds | null
  readonly worldBounds: GraphBounds | null
}

export interface LassoStartInput {
  readonly pointerId?: LassoPointerId | null
  readonly screenPoint: ScreenPoint
  readonly viewport: ViewportState
  readonly mode?: LassoMode
}

export interface LassoUpdateInput {
  readonly pointerId?: LassoPointerId | null
  readonly screenPoint: ScreenPoint
  readonly viewport: ViewportState
  readonly appendThreshold?: number
}

export interface LassoEndInput {
  readonly pointerId?: LassoPointerId | null
}

export interface LassoStateUpdate {
  readonly state: LassoState
  readonly previousState: LassoState
  readonly changed: boolean
}

export interface LassoSelectableNode {
  readonly id: GraphId
  readonly position: Point | null
  readonly radius?: number
}

export interface LassoSelectionOptions {
  readonly mode?: LassoSelectionMode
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
      ...(pick.label === undefined ? {} : { label: pick.label }),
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
      ...(pick.label === undefined ? {} : { label: pick.label }),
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

export function contextMenuEventFromPick<
  NodeData = unknown,
  EdgeData = unknown
>(
  pick: PickResult<NodeData, EdgeData> | null | undefined,
  viewport: ViewportState,
  options: ContextMenuOptions = {}
): GraphContextMenuEvent<NodeData, EdgeData> | null {
  if (pick === null || pick === undefined || pick.type === 'miss') {
    return null
  }

  const trigger = options.trigger ?? 'pointer'

  if (pick.type === 'node') {
    return Object.freeze({
      type: 'node:context-menu',
      nodeId: pick.nodeId,
      node: pick.node,
      ...(pick.label === undefined ? {} : { label: pick.label }),
      screenPoint: pick.screenPoint,
      worldPoint: pick.worldPoint,
      viewport,
      trigger
    })
  }

  if (pick.type === 'edge') {
    return Object.freeze({
      type: 'edge:context-menu',
      edgeId: pick.edgeId,
      edge: pick.edge,
      ...(pick.label === undefined ? {} : { label: pick.label }),
      screenPoint: pick.screenPoint,
      worldPoint: pick.worldPoint,
      viewport,
      trigger
    })
  }

  return Object.freeze({
    type: 'canvas:context-menu',
    screenPoint: pick.screenPoint,
    worldPoint: pick.worldPoint,
    viewport,
    trigger
  })
}

export function tooltipEventFromPick<NodeData = unknown, EdgeData = unknown>(
  pick: PickResult<NodeData, EdgeData> | null | undefined,
  viewport: ViewportState,
  options: TooltipOptions = {}
): GraphTooltipEvent<NodeData, EdgeData> | null {
  if (pick === null || pick === undefined || pick.type === 'miss') {
    return null
  }

  const trigger = options.trigger ?? 'hover'
  const showDelayMs = resolveTooltipDelay(
    options.showDelayMs,
    'Tooltip show delay'
  )
  const hideDelayMs = resolveTooltipDelay(
    options.hideDelayMs,
    'Tooltip hide delay'
  )
  const base = {
    screenPoint: pick.screenPoint,
    worldPoint: pick.worldPoint,
    viewport,
    trigger,
    showDelayMs,
    hideDelayMs
  }

  if (pick.type === 'node') {
    return Object.freeze({
      ...base,
      type: 'node:tooltip',
      nodeId: pick.nodeId,
      node: pick.node,
      ...(pick.label === undefined ? {} : { label: pick.label })
    })
  }

  if (pick.type === 'edge') {
    return Object.freeze({
      ...base,
      type: 'edge:tooltip',
      edgeId: pick.edgeId,
      edge: pick.edge,
      ...(pick.label === undefined ? {} : { label: pick.label })
    })
  }

  return Object.freeze({
    ...base,
    type: 'canvas:tooltip'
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

export const DEFAULT_LASSO_STATE: LassoState = freezeLassoState({
  active: false,
  mode: 'rectangle',
  pointerId: null,
  startScreenPoint: null,
  currentScreenPoint: null,
  screenPoints: [],
  worldPoints: [],
  screenBounds: null,
  worldBounds: null
})

export function startLasso(input: LassoStartInput): LassoStateUpdate {
  validatePoint(input.screenPoint, 'Lasso screen point')

  const worldPoint = screenToWorld(input.viewport, input.screenPoint)
  const state = freezeLassoState({
    active: true,
    mode: input.mode ?? 'rectangle',
    pointerId: input.pointerId ?? null,
    startScreenPoint: input.screenPoint,
    currentScreenPoint: input.screenPoint,
    screenPoints: [input.screenPoint],
    worldPoints: [worldPoint],
    screenBounds: boundsForPoints([input.screenPoint]),
    worldBounds: boundsForPoints([worldPoint])
  })

  return lassoUpdate(DEFAULT_LASSO_STATE, state)
}

export function updateLasso(
  state: LassoState,
  input: LassoUpdateInput
): LassoStateUpdate {
  if (!isLassoActive(state) || !isLassoPointerMatch(state, input.pointerId)) {
    return lassoUpdate(state, state)
  }

  validatePoint(input.screenPoint, 'Lasso screen point')

  if (state.startScreenPoint === null) {
    return lassoUpdate(state, state)
  }

  const worldPoint = screenToWorld(input.viewport, input.screenPoint)
  const points =
    state.mode === 'rectangle'
      ? [state.startScreenPoint, input.screenPoint]
      : nextPolygonPoints(state.screenPoints, input)
  const worldPoints =
    state.mode === 'rectangle'
      ? [screenToWorld(input.viewport, state.startScreenPoint), worldPoint]
      : nextPolygonWorldPoints(state, input, worldPoint)

  return lassoUpdate(
    state,
    freezeLassoState({
      ...state,
      currentScreenPoint: input.screenPoint,
      screenPoints: points,
      worldPoints,
      screenBounds: boundsForPoints(points),
      worldBounds: boundsForPoints(worldPoints)
    })
  )
}

export function endLasso(
  state: LassoState,
  input: LassoEndInput = {}
): LassoStateUpdate {
  if (!isLassoActive(state) || !isLassoPointerMatch(state, input.pointerId)) {
    return lassoUpdate(state, state)
  }

  return lassoUpdate(
    state,
    freezeLassoState({
      ...state,
      active: false,
      pointerId: null
    })
  )
}

export function cancelLasso(
  state: LassoState,
  input: LassoEndInput = {}
): LassoStateUpdate {
  if (!isLassoActive(state) || !isLassoPointerMatch(state, input.pointerId)) {
    return lassoUpdate(state, state)
  }

  return lassoUpdate(state, DEFAULT_LASSO_STATE)
}

export function nodeIdsInLasso(
  state: LassoState,
  nodes: readonly LassoSelectableNode[]
): readonly GraphId[] {
  if (state.worldBounds === null || state.worldPoints.length === 0) {
    return Object.freeze([])
  }

  const selectedNodeIds = nodes
    .filter((node) => isNodeInsideLasso(state, node))
    .map((node) => node.id)

  return Object.freeze(selectedNodeIds)
}

export function applyLassoSelection(
  selection: SelectionState,
  nodeIds: readonly GraphId[],
  options: LassoSelectionOptions = {}
): SelectionStateUpdate {
  const mode = options.mode ?? 'replace'
  const uniqueNodeIds = uniqueIds(nodeIds)
  if (mode === 'subtract') {
    const removed = new Set(uniqueNodeIds.map(String))
    return replaceSelection(selection, {
      selectedNodeIds: selection.selectedNodeIds.filter(
        (id) => !removed.has(String(id))
      ),
      selectedEdgeIds: selection.selectedEdgeIds
    })
  }

  if (mode === 'add') {
    return replaceSelection(selection, {
      selectedNodeIds: uniqueIds([
        ...selection.selectedNodeIds,
        ...uniqueNodeIds
      ]),
      selectedEdgeIds: selection.selectedEdgeIds
    })
  }

  if (mode === 'toggle') {
    return replaceSelection(selection, {
      selectedNodeIds: toggleNodeIds(selection.selectedNodeIds, uniqueNodeIds),
      selectedEdgeIds: selection.selectedEdgeIds
    })
  }

  return replaceSelection(selection, {
    selectedNodeIds: uniqueNodeIds,
    selectedEdgeIds: selection.selectedEdgeIds
  })
}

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
  | {
      readonly type: 'node'
      readonly nodeId: GraphId
      readonly label?: LabelHit
    }
  | {
      readonly type: 'edge'
      readonly edgeId: GraphId
      readonly label?: LabelHit
    }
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
      nodeId: pick.nodeId,
      ...(pick.label === undefined ? {} : { label: pick.label })
    }
  }

  if (pick?.type === 'edge') {
    return {
      type: 'edge',
      edgeId: pick.edgeId,
      ...(pick.label === undefined ? {} : { label: pick.label })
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

function toggleNodeIds(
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

function isLassoActive(state: LassoState): boolean {
  return state.active
}

function isLassoPointerMatch(
  state: LassoState,
  pointerId: LassoPointerId | null | undefined
): boolean {
  return state.pointerId === (pointerId ?? null)
}

function lassoUpdate(
  previousState: LassoState,
  nextState: LassoState
): LassoStateUpdate {
  const changed = isLassoStateChanged(previousState, nextState)

  return Object.freeze({
    state: changed ? nextState : previousState,
    previousState,
    changed
  })
}

function isLassoStateChanged(
  previousState: LassoState,
  nextState: LassoState
): boolean {
  return (
    previousState.active !== nextState.active ||
    previousState.mode !== nextState.mode ||
    previousState.pointerId !== nextState.pointerId ||
    !areNullablePointsEqual(
      previousState.startScreenPoint,
      nextState.startScreenPoint
    ) ||
    !areNullablePointsEqual(
      previousState.currentScreenPoint,
      nextState.currentScreenPoint
    ) ||
    !arePointArraysEqual(previousState.screenPoints, nextState.screenPoints) ||
    !arePointArraysEqual(previousState.worldPoints, nextState.worldPoints) ||
    !areNullableBoundsEqual(
      previousState.screenBounds,
      nextState.screenBounds
    ) ||
    !areNullableBoundsEqual(previousState.worldBounds, nextState.worldBounds)
  )
}

function nextPolygonPoints(
  previousPoints: readonly ScreenPoint[],
  input: LassoUpdateInput
): readonly ScreenPoint[] {
  const threshold = input.appendThreshold ?? 2
  validateFiniteNumber(threshold, 'Lasso append threshold')

  if (threshold < 0) {
    throw new Error(
      'Lasso append threshold must be greater than or equal to 0.'
    )
  }

  const lastPoint = previousPoints[previousPoints.length - 1]

  if (lastPoint === undefined) {
    return [input.screenPoint]
  }

  if (
    previousPoints.length === 1 ||
    distanceBetweenPoints(lastPoint, input.screenPoint) >= threshold
  ) {
    return [...previousPoints, input.screenPoint]
  }

  return [...previousPoints.slice(0, -1), input.screenPoint]
}

function nextPolygonWorldPoints(
  state: LassoState,
  input: LassoUpdateInput,
  worldPoint: Point
): readonly Point[] {
  if (state.screenPoints.length === 0 || state.worldPoints.length === 0) {
    return [worldPoint]
  }

  const threshold = input.appendThreshold ?? 2
  const lastPoint = state.screenPoints[state.screenPoints.length - 1]

  if (lastPoint === undefined) {
    return [worldPoint]
  }

  if (
    state.worldPoints.length === 1 ||
    distanceBetweenPoints(lastPoint, input.screenPoint) >= threshold
  ) {
    return [...state.worldPoints, worldPoint]
  }

  return [...state.worldPoints.slice(0, -1), worldPoint]
}

function isNodeInsideLasso(
  state: LassoState,
  node: LassoSelectableNode
): boolean {
  if (node.position === null || state.worldBounds === null) {
    return false
  }

  validatePoint(node.position, 'Lasso node position')

  const radius = node.radius ?? 0
  validateFiniteNumber(radius, 'Lasso node radius')

  if (radius < 0) {
    throw new Error('Lasso node radius must be greater than or equal to 0.')
  }

  if (state.mode === 'rectangle' || state.worldPoints.length < 3) {
    return isPointInsideBounds(node.position, state.worldBounds, radius)
  }

  return isPointInsidePolygon(node.position, state.worldPoints)
}

function isPointInsideBounds(
  point: Point,
  bounds: GraphBounds,
  radius = 0
): boolean {
  return (
    point.x >= bounds.minX - radius &&
    point.x <= bounds.maxX + radius &&
    point.y >= bounds.minY - radius &&
    point.y <= bounds.maxY + radius
  )
}

function isPointInsidePolygon(
  point: Point,
  polygon: readonly Point[]
): boolean {
  let inside = false

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const current = polygon[i]
    const previous = polygon[j]

    if (current === undefined || previous === undefined) {
      continue
    }

    const intersects =
      current.y > point.y !== previous.y > point.y &&
      point.x <
        ((previous.x - current.x) * (point.y - current.y)) /
          (previous.y - current.y) +
          current.x

    if (intersects) {
      inside = !inside
    }
  }

  return inside
}

function boundsForPoints(points: readonly Point[]): GraphBounds | null {
  if (points.length === 0) {
    return null
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const point of points) {
    validatePoint(point, 'Lasso point')

    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }

  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

function freezeLassoState(state: LassoState): LassoState {
  return Object.freeze({
    active: state.active,
    mode: state.mode,
    pointerId: state.pointerId,
    startScreenPoint: freezeNullablePoint(state.startScreenPoint),
    currentScreenPoint: freezeNullablePoint(state.currentScreenPoint),
    screenPoints: Object.freeze(state.screenPoints.map(freezePoint)),
    worldPoints: Object.freeze(state.worldPoints.map(freezePoint)),
    screenBounds: state.screenBounds,
    worldBounds: state.worldBounds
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

function arePointArraysEqual(
  previousPoints: readonly Point[],
  nextPoints: readonly Point[]
): boolean {
  if (previousPoints.length !== nextPoints.length) {
    return false
  }

  return previousPoints.every((point, index) => {
    const nextPoint = nextPoints[index]

    return nextPoint !== undefined && arePointsEqual(point, nextPoint)
  })
}

function arePointsEqual(previousPoint: Point, nextPoint: Point): boolean {
  return previousPoint.x === nextPoint.x && previousPoint.y === nextPoint.y
}

function areNullableBoundsEqual(
  previousBounds: GraphBounds | null,
  nextBounds: GraphBounds | null
): boolean {
  if (previousBounds === null || nextBounds === null) {
    return previousBounds === nextBounds
  }

  return (
    previousBounds.minX === nextBounds.minX &&
    previousBounds.minY === nextBounds.minY &&
    previousBounds.maxX === nextBounds.maxX &&
    previousBounds.maxY === nextBounds.maxY &&
    previousBounds.width === nextBounds.width &&
    previousBounds.height === nextBounds.height
  )
}

function distanceBetweenPoints(previousPoint: Point, nextPoint: Point): number {
  return Math.hypot(
    nextPoint.x - previousPoint.x,
    nextPoint.y - previousPoint.y
  )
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

function resolveTooltipDelay(value: number | undefined, label: string): number {
  const delay = value ?? 0
  validateFiniteNumber(delay, label)

  if (delay < 0) {
    throw new Error(`${label} must be greater than or equal to 0.`)
  }

  return delay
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

export { attachGraphInput } from './dom.js'
export { attachGraphResultList } from './result-list.js'
export type {
  GraphResultListRow,
  GraphResultListState,
  GraphResultListOptions,
  GraphResultListHandle
} from './result-list.js'
export { isGraphInputTarget, isGraphGestureEscape } from './dom.js'
export {
  resolveRegionSelectionPolicy,
  queryRegionSelection,
  applyRegionSelection,
  RegionSelectionError
} from './region-selection.js'
export { createGraphRegionOverlay } from './region-overlay.js'
export type { GraphRegionOverlay } from './region-overlay.js'
export type {
  RegionSelectionPolicy,
  ResolvedRegionSelectionPolicy,
  RegionSelectionOperation,
  RegionSelectionHits,
  GraphRegionEvent
} from './region-selection.js'
export { createGraphInputController } from './pointer-controller.js'
export type {
  GraphInputPolicy,
  GraphPointerInput,
  GraphInputController,
  GraphInputControllerOptions,
  GraphInputDragEvent
} from './pointer-controller.js'
export type { GraphInputHost } from './dom.js'

export {
  createFocusState,
  clearFocus,
  reconcileFocus,
  moveFocus,
  focusToInteractionRenderState,
  matchKeyboardShortcut,
  DEFAULT_GRAPH_SHORTCUTS
} from './keyboard.js'
export type {
  FocusTarget,
  GraphKeyboardCommand,
  KeyboardInput,
  KeyboardShortcut,
  KeyboardMatchOptions
} from './keyboard.js'

export { searchGraph, createGraphExploration } from './exploration.js'
export type {
  ExplorationTarget,
  GraphSearchOptions,
  GraphSearchResult,
  ExplorationHost,
  ExplorationItem,
  ExplorationState,
  GraphExplorationOptions,
  GraphExploration
} from './exploration.js'
export { attachGraphCompanion } from './companion.js'
export { attachGraphAnnotationEditor } from './annotation-editor.js'
export type { GraphAnnotationEditorOptions } from './annotation-editor.js'
export { sameLabelHit } from './label-hit.js'
