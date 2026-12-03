import type { GraphEdge } from '@graphspotlight/core'
import {
  createGraphExploration as createController,
  type ExplorationHost,
  type GraphExploration,
  type GraphExplorationOptions
} from './exploration.js'

interface CompanionSource {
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
  const subscribe = options.subscribe
  const controller = createController(host, {
    ...options,
    subscribe: subscribe
      ? (refresh) =>
          subscribe.call(options, () => {
            refresh()
            notifySource()
          })
      : undefined
  })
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
    edges: () => host.snapshot().edges,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  })
  return exploration
}
