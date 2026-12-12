// #region shared
import {
  reconcileGraph,
  type GraphReconciliationOptions,
  type GraphReconciliationResult,
  type RawGraph
} from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  replaceSelection,
  selectionToInteractionRenderState,
  type SelectionState
} from '@graphspotlight/interactions'
import type {
  GraphRenderer,
  InteractionRenderState
} from '@graphspotlight/renderer'

function removeDeletedItems(
  interaction: InteractionRenderState,
  result: GraphReconciliationResult,
  selection: SelectionState = interaction
) {
  const removedNodes = new Set(result.removedNodeIds.map(String))
  const removedEdges = new Set(result.removedEdgeIds.map(String))
  const { focusedNodeId, focusedEdgeId } = interaction
  const clearNodeFocus =
    focusedNodeId !== null && removedNodes.has(String(focusedNodeId))
  const clearEdgeFocus =
    focusedEdgeId !== null && removedEdges.has(String(focusedEdgeId))

  return {
    selection: replaceSelection(selection, {
      selectedNodeIds: selection.selectedNodeIds.filter(
        (id) => !removedNodes.has(String(id))
      ),
      selectedEdgeIds: selection.selectedEdgeIds.filter(
        (id) => !removedEdges.has(String(id))
      )
    }),
    focusChanged: clearNodeFocus || clearEdgeFocus,
    interaction: {
      ...interaction,
      focusedNodeId: clearNodeFocus ? null : focusedNodeId,
      focusedEdgeId: clearEdgeFocus ? null : focusedEdgeId
    }
  }
}

// #endregion shared

// #region vanilla
export function attachVanillaSourceSelection<N, E>(
  surface: HTMLElement,
  engine: GraphEngine<N, E>,
  renderer: GraphRenderer<N, E>,
  publishSelection: (selection: SelectionState) => void
) {
  const detach = attachGraphInput(surface, engine, renderer, {
    onSelectionChange(proposed) {
      const current = engine.getInteractionState()
      const update = replaceSelection(current, proposed)
      if (!update.changed) return
      engine.setInteractionState({ ...current, ...update.state })
      publishSelection(update.state)
    }
  })

  return {
    detach,
    reconcile(
      graph: RawGraph<N, E>,
      options?: GraphReconciliationOptions<N, E>
    ) {
      const result = reconcileGraph(engine.store, graph, options)
      const update = removeDeletedItems(engine.getInteractionState(), result)
      if (update.focusChanged || update.selection.changed) {
        engine.setInteractionState(
          selectionToInteractionRenderState(
            update.selection.state,
            update.interaction
          )
        )
      }
      if (update.selection.changed) publishSelection(update.selection.state)
      return result
    }
  }
}
// #endregion vanilla

// #region react
import type { GraphRef } from '@graphspotlight/react'

interface ControlledSelection {
  getSelection(): SelectionState
  commitSelection(selection: SelectionState): void
}

export function reconcileReactSourceSelection<N, E>(
  api: GraphRef<N, E>,
  graph: RawGraph<N, E>,
  controlled?: ControlledSelection,
  options?: GraphReconciliationOptions<N, E>
): GraphReconciliationResult {
  const engine = api.getEngine()
  if (!engine) throw new Error('Mount the graph before reconciling its source.')
  const result = reconcileGraph(engine.store, graph, options)
  const update = removeDeletedItems(
    engine.getInteractionState(),
    result,
    controlled ? controlled.getSelection() : api.getSelection()
  )
  if (update.focusChanged) engine.setInteractionState(update.interaction)
  if (update.selection.changed) {
    if (controlled) controlled.commitSelection(update.selection.state)
    else api.setSelection(update.selection.state)
  }
  return result
}
// #endregion react
