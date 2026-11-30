import {
  compareGraphSourceContents,
  createGraphStore,
  type GraphId,
  type GraphSnapshot,
  type RawGraph
} from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import type { GraphInputController } from './pointer-controller.js'

export type GraphSourceUpdatePolicy = 'preserve' | 'replace'
export type GraphSourceUpdateResult =
  'applied' | 'unchanged' | 'deferred' | 'disposed' | 'unsupported-host'

export interface GraphSourceUpdateHost<N = unknown, E = unknown> {
  snapshot(): GraphSnapshot<N, E>
  loadGraph(graph: RawGraph<N, E>): unknown
  getInteractionState(): InteractionRenderState
}

export interface GraphSourceUpdateOptions<N = unknown, E = unknown> {
  readonly initialGraph?: RawGraph<N, E>
  readonly isCurrent?: (graph: RawGraph<N, E>) => boolean
  readonly preparePreservedGraph?: (
    graph: RawGraph<N, E>,
    snapshot: GraphSnapshot<N, E>
  ) => RawGraph<N, E>
  readonly onPublished?: (graph: RawGraph<N, E>) => void
  readonly onDeferredError?: (error: unknown) => void
}

export interface GraphSourceUpdates<N = unknown, E = unknown> {
  updateGraph(
    graph: RawGraph<N, E>,
    policy?: GraphSourceUpdatePolicy
  ): GraphSourceUpdateResult
  captureReleased(): void
  discardPending(): void
  dispose(): void
}

/** Shared preserve-mode refresh ownership for a DOM surface or framework binding. */
export function createGraphSourceUpdates<N, E>(
  host: GraphSourceUpdateHost<N, E>,
  input: Pick<GraphInputController, 'pointerCancel' | 'deferGraphUpdate'>,
  options: GraphSourceUpdateOptions<N, E> = {}
): GraphSourceUpdates<N, E> {
  let previous = options.initialGraph
    ? createGraphStore(options.initialGraph).snapshot()
    : host.snapshot()
  let pending: (() => void) | undefined
  let disposed = false,
    revision = 0
  const discardPending = () => {
    revision++
    pending = undefined
  }

  return {
    updateGraph(graph, policy = 'preserve') {
      if (disposed) return 'disposed'
      if (policy !== 'preserve' && policy !== 'replace')
        throw new TypeError('Unknown graph source update policy.')
      discardPending()
      const owner = revision
      const incoming = createGraphStore(graph).snapshot()
      const current = () =>
        !disposed && owner === revision && (options.isCurrent?.(graph) ?? true)
      if (policy === 'replace') {
        input.pointerCancel(undefined, 'graph-updated')
        if (!current()) return disposed ? 'disposed' : 'unchanged'
        previous = incoming
        options.onPublished?.(graph)
        host.loadGraph(graph)
        return 'applied'
      }

      const changes = compareGraphSourceContents(previous, incoming)
      if (!changes.changed) {
        if (current()) options.onPublished?.(graph)
        return 'unchanged'
      }
      const nodeChanged = (id: GraphId) => changes.nodeKeys.has(String(id))
      const edgeChanged = (id: GraphId) => {
        const prior = previous.edges.find((edge) => edge.key === String(id))
        return (
          changes.edgeKeys.has(String(id)) ||
          (prior !== undefined &&
            (nodeChanged(prior.source) || nodeChanged(prior.target)))
        )
      }
      const retain = input.deferGraphUpdate({
        node: nodeChanged,
        edge: edgeChanged
      })
      if (!current()) return disposed ? 'disposed' : 'unchanged'
      const apply = (retainedIds: readonly GraphId[]) => {
        if (!current()) return
        const live = host.snapshot()
        const retained = new Set(retainedIds.map(String))
        const positions = new Map(
          live.nodes.map((node) => [node.key, node.position])
        )
        const preserved = {
          ...graph,
          nodes: graph.nodes.map((node) => {
            const key = String(node.id)
            const position = positions.get(key)
            return position &&
              (node.position === undefined || retained.has(key))
              ? { ...node, position }
              : node
          })
        }
        const prepared =
          options.preparePreservedGraph?.(preserved, live) ?? preserved
        if (!current()) return
        previous = incoming
        options.onPublished?.(graph)
        host.loadGraph(prepared)
      }

      if (retain !== null) {
        pending = () => apply(retain)
        return 'deferred'
      }
      const dragging = host.getInteractionState().draggingNodeId
      apply(dragging !== null && !nodeChanged(dragging) ? [dragging] : [])
      return 'applied'
    },
    captureReleased() {
      const release = pending
      if (!release) return
      queueMicrotask(() => {
        if (pending !== release) return
        pending = undefined
        try {
          release()
        } catch (error) {
          if (options.onDeferredError) options.onDeferredError(error)
          else throw error
        }
      })
    },
    discardPending,
    dispose() {
      disposed = true
      discardPending()
    }
  }
}
