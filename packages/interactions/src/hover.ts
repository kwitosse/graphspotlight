import { type GraphId } from '@graphspotlight/core'
import { type LabelHit, type PickResult } from '@graphspotlight/renderer'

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
