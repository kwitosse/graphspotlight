import type { GraphBounds, GraphId, Point } from '@graphspotlight/core'
import type { ScreenPoint, ViewportState } from '@graphspotlight/renderer'
import { screenToWorld, worldToScreen } from '@graphspotlight/renderer/internal'
import {
  replaceSelection,
  type SelectionState,
  type SelectionStateUpdate,
  toggleNodeIds,
  uniqueIds
} from './selection.js'
import {
  areNullableBoundsEqual,
  areNullablePointsEqual,
  arePointArraysEqual,
  distanceBetweenPoints,
  freezeNullablePoint,
  freezePoint,
  validateFiniteNumber,
  validatePoint
} from './state-utils.js'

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

/**
 * Starts a rectangle or polygon selection at a screen point. Rectangle is the
 * default.
 */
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

/**
 * Extends the selection area to the current pointer position. Ignores other
 * pointers.
 */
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

export function reprojectLasso(
  state: LassoState,
  previous: ViewportState,
  viewport: ViewportState
): LassoState {
  const project = (point: ScreenPoint | null) =>
    point ? worldToScreen(viewport, screenToWorld(previous, point)) : null
  const points = state.worldPoints.map((point) =>
    worldToScreen(viewport, point)
  )
  return freezeLassoState({
    ...state,
    startScreenPoint: project(state.startScreenPoint),
    currentScreenPoint: project(state.currentScreenPoint),
    screenPoints: points,
    screenBounds: boundsForPoints(points)
  })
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

/** The ids of the nodes inside the selection area. */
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

/**
 * Replaces the selected nodes with `nodeIds`, or adds or subtracts them,
 * depending on `mode`.
 */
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
