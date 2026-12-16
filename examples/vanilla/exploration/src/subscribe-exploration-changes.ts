import type { GraphId } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'

function sameIds(previous: readonly GraphId[], current: readonly GraphId[]) {
  return (
    previous === current ||
    (previous.length === current.length &&
      previous.every((id, index) => id === current[index]))
  )
}

/** Refresh for source, view, selection and focus changes. */
export function subscribeExplorationChanges<N, E>(
  engine: GraphEngine<N, E>,
  refresh: () => void
): () => void {
  let previous = engine.getInteractionState()
  const refreshCurrent = () => {
    previous = engine.getInteractionState()
    refresh()
  }
  const stopView = engine.onAnyLifecycle((event) => {
    if (event.type === 'view:changed' || event.type === 'view:error') {
      refreshCurrent()
      return
    }
    if (event.type !== 'render:after') return
    // The engine can paint a frame for hover, resizing or camera movement.
    const current = engine.getInteractionState()
    if (
      previous.focusedNodeId !== current.focusedNodeId ||
      previous.focusedEdgeId !== current.focusedEdgeId ||
      !sameIds(previous.selectedNodeIds, current.selectedNodeIds) ||
      !sameIds(previous.selectedEdgeIds, current.selectedEdgeIds)
    )
      refreshCurrent()
  })
  const stopSource = engine.onAny(refreshCurrent)
  return () => {
    stopView()
    stopSource()
  }
}
