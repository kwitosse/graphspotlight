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

type RemovedSourceIds = Pick<
  GraphReconciliationResult,
  'removedNodeIds' | 'removedEdgeIds'
>

function reconcileAndCleanSelection<N, E>(
  engine: GraphEngine<N, E>,
  graph: RawGraph<N, E>,
  options: GraphReconciliationOptions<N, E> | undefined,
  clean: (removed: RemovedSourceIds) => void
): GraphReconciliationResult {
  const { store } = engine
  const cleanMissing = ({
    removedNodeIds,
    removedEdgeIds
  }: RemovedSourceIds) => {
    const missing = {
      removedNodeIds: removedNodeIds.filter((id) => !store.getNode(id)),
      removedEdgeIds: removedEdgeIds.filter((id) => !store.getEdge(id))
    }
    if (missing.removedNodeIds.length || missing.removedEdgeIds.length) {
      clean(missing)
    }
  }
  const result = reconcileGraph(
    {
      snapshot: () => store.snapshot(),
      getVersion: () => store.getVersion(),
      applyBatch(operations) {
        // Capture at the apply boundary, after reconciliation validation and callbacks.
        const before = store.snapshot()
        try {
          return store.applyBatch(operations)
        } catch (sourceError) {
          try {
            if (store.getVersion() !== before.version) {
              cleanMissing({
                removedNodeIds: before.nodes.map(({ id }) => id),
                removedEdgeIds: before.edges.map(({ id }) => id)
              })
            }
          } catch (cleanupError) {
            // Report the secondary failure without replacing the source error.
            try {
              console.error(
                'Selection cleanup after source publication failed.',
                cleanupError
              )
            } catch {
              // A host-defined reporter can also throw.
            }
          }
          throw sourceError
        }
      }
    },
    graph,
    options
  )
  cleanMissing(result)
  return result
}

function removeDeletedItems(
  interaction: InteractionRenderState,
  result: RemovedSourceIds,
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
      return reconcileAndCleanSelection(engine, graph, options, (removed) => {
        const update = removeDeletedItems(engine.getInteractionState(), removed)
        if (update.focusChanged || update.selection.changed) {
          engine.setInteractionState(
            selectionToInteractionRenderState(
              update.selection.state,
              update.interaction
            )
          )
        }
        if (update.selection.changed) publishSelection(update.selection.state)
      })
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
  return reconcileAndCleanSelection(engine, graph, options, (removed) => {
    const update = removeDeletedItems(
      engine.getInteractionState(),
      removed,
      controlled ? controlled.getSelection() : api.getSelection()
    )
    if (update.focusChanged) engine.setInteractionState(update.interaction)
    if (update.selection.changed) {
      if (controlled) controlled.commitSelection(update.selection.state)
      else api.setSelection(update.selection.state)
    }
  })
}
// #endregion react
