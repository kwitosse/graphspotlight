import type { GraphBounds, Point } from '@graphspotlight/core'
import type {
  FitBoundsOptions,
  ScreenPoint,
  ViewportState
} from '@graphspotlight/renderer'
import { fitBounds, panBy, zoomAt } from '@graphspotlight/renderer/internal'
import {
  areNullablePointsEqual,
  arePointsEqual,
  freezeNullablePoint,
  freezePoint,
  validateFiniteNumber,
  validatePoint
} from './state-utils.js'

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

export const DEFAULT_PAN_STATE: PanState = freezePanState({
  pointerId: null,
  startScreenPoint: null,
  currentScreenPoint: null,
  startViewport: null,
  currentViewport: null,
  delta: { x: 0, y: 0 }
})

/**
 * Starts moving the camera from a screen point. Pass the returned state to
 * `updatePan`.
 */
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

/**
 * Moves the camera with the pointer since `startPan`. Ignores other pointers.
 */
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

/**
 * Zooms by a wheel distance and keeps the graph point under the pointer in
 * place.
 */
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

/**
 * Zooms until the node fills the view. To center a node and keep the graph
 * readable, call `engine.animateViewport({ center: node.position, zoom: 1.2 })`
 * or pass a `maxZoom`.
 */
export function focusViewportOnNode(
  viewport: ViewportState,
  input: FitNodeInput,
  options?: FitBoundsOptions
): ViewportControlUpdate {
  return fitViewportToNode(viewport, input, options)
}

/** Moves and zooms the camera so that all given nodes fit into the view. */
export function focusViewportOnNodes(
  viewport: ViewportState,
  nodes: readonly FitNodeInput[],
  options?: FitBoundsOptions
): ViewportControlUpdate {
  return fitViewportToBounds(viewport, boundsForNodes(nodes), options)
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
