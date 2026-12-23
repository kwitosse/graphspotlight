import type { GraphEdge } from '@graphspotlight/core'
import {
  createGraphExploration as createController,
  type ExplorationHost,
  type GraphExploration,
  type GraphExplorationOptions
} from './exploration.js'

interface CompanionSource {
  readonly singleSelection: boolean
  edges(): readonly GraphEdge[]
  subscribe(listener: () => void): () => void
}

const companionSources = new WeakMap<GraphExploration, CompanionSource>()

export const companionSource = (controller: GraphExploration) =>
  companionSources.get(controller)

/** Source-aware search, selection and logical focus, independent of DOM/React. */
export function createGraphExploration<NodeData, EdgeData>(
  host: ExplorationHost<NodeData, EdgeData>,
  options: GraphExplorationOptions<NodeData, EdgeData> = {}
): GraphExploration {
  const listeners = new Set<() => void>()
  // Endpoint changes can leave the exploration result and its announcement
  // byte-for-byte identical. Let the companion refresh its edge names anyway.
  const notifySource = () => {
    for (const listener of [...listeners]) listener()
  }
  let edges: readonly GraphEdge[] = []
  let queued = false
  const controller = createController(
    {
      snapshot() {
        const snapshot = host.snapshot()
        if (edges !== snapshot.edges) {
          edges = snapshot.edges
          // A host subscription can refresh internally. Wait for reconciliation
          // before publishing a source-only change to the companion.
          if (!queued && listeners.size > 0) {
            queued = true
            queueMicrotask(() => {
              queued = false
              notifySource()
            })
          }
        }
        return snapshot
      },
      getViewState: () => host.getViewState(),
      getInteractionState: () => host.getInteractionState(),
      setInteractionState: (state) => host.setInteractionState(state)
    },
    options
  )
  const exploration: GraphExploration = {
    ...controller,
    refresh() {
      controller.refresh()
      notifySource()
    },
    destroy() {
      listeners.clear()
      controller.destroy()
    }
  }
  companionSources.set(exploration, {
    singleSelection: options.singleSelection === true,
    edges: () => edges,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  })
  return exploration
}
