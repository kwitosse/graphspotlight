import type {
  GraphId,
  GraphMutationResult,
  GraphStore,
  Point
} from '@graphspotlight/core'
import type {
  InteractionRenderState,
  ScreenPoint,
  ViewportState
} from '@graphspotlight/renderer'
import { DEFAULT_INTERACTION_RENDER_STATE } from '@graphspotlight/renderer/internal'
import {
  areNullablePointsEqual,
  arePointsEqual,
  freezeNullablePoint,
  freezePoint,
  validatePoint,
  validateViewportZoom
} from './state-utils.js'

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

/**
 * Starts dragging a node from its current position. Pass the returned state to
 * `updateNodeDrag`.
 */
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

/**
 * Moves the dragged node with the pointer, taking the zoom into account.
 * Ignores other pointers.
 */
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

/**
 * Writes the current drag position to the store. Returns null when no node is
 * being dragged.
 */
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
