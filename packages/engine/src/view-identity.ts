import type { GraphViewIdentity, GraphViewState } from './view.js'

export function sameViewIdentity(
  first: GraphViewIdentity | undefined,
  second: GraphViewIdentity | undefined
): boolean {
  return (
    first === second ||
    (first !== undefined &&
      second !== undefined &&
      first.id === second.id &&
      first.version === second.version)
  )
}

export function currentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>
): GraphViewIdentity | undefined {
  return state.status === 'current'
    ? state.snapshot.view
    : state.lastCommittedSnapshot.view
}

export function isCurrentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>,
  expected: GraphViewIdentity | undefined
): boolean {
  return (
    state.status === 'current' &&
    sameViewIdentity(state.snapshot.view, expected)
  )
}
