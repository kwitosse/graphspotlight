import {
  compareGraphSourceContents,
  createGraphStore,
  GraphStore,
  type GraphBatchOperation,
  type GraphId,
  type GraphEventTarget,
  type GraphSnapshot,
  type Point,
  type RawGraphInput
} from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import {
  LARGE_GRAPH_ITEMS,
  largeGraphTools,
  markCheckedGraph
} from '@graphspotlight/renderer/internal'
import type { GraphInputController } from './pointer-controller.js'

// Shared with Core only. An older Core checks a replacement graph twice.
const prepareLoad = Symbol.for('@graphspotlight/internal/prepare-load')

interface SourceSnapshot<N, E> {
  readonly snapshot: GraphSnapshot<N, E>
}

interface PreparedLoad<N, E> extends SourceSnapshot<N, E> {
  load(publish: () => void): void
}

function prepareGraphLoad<N, E>(
  graph: RawGraphInput<N, E>
): PreparedLoad<N, E> {
  const internal = GraphStore as unknown as {
    [prepareLoad]?: (graph: RawGraphInput<N, E>) => PreparedLoad<N, E>
  }
  return (
    internal[prepareLoad]?.(graph) ?? {
      snapshot: createGraphStore(graph).snapshot(),
      load: (publish) => publish()
    }
  )
}

export type GraphSourceUpdatePolicy = 'preserve' | 'replace'
export type GraphSourceUpdateResult =
  'applied' | 'unchanged' | 'deferred' | 'disposed' | 'unsupported-host'

/** @internal */
export interface GraphSourceUpdateHost<N = unknown, E = unknown> {
  snapshot(): GraphSnapshot<N, E>
  loadGraph(graph: RawGraphInput<N, E>): unknown
  /** Optional engine publication scope for extensions that have their own capture. */
  loadGraphForInput?(
    graph: RawGraphInput<N, E>,
    /** All that differs from the current graph, if there is little. */
    changes?: readonly GraphBatchOperation<N, E>[]
  ): unknown
  /** Observe direct reloads and clears when supported by the host. */
  on?: GraphEventTarget<N, E>['on']
  getInteractionState(): InteractionRenderState
}

/** @internal */
export interface GraphSourceUpdateOptions<N = unknown, E = unknown> {
  readonly initialGraph?: RawGraphInput<N, E>
  readonly isCurrent?: (graph: RawGraphInput<N, E>) => boolean
  readonly preparePreservedGraph?: (
    graph: RawGraphInput<N, E>,
    snapshot: GraphSnapshot<N, E>
  ) => RawGraphInput<N, E>
  readonly onPublished?: (graph: RawGraphInput<N, E>) => void
  readonly onDeferredError?: (error: unknown) => void
}

/** @internal */
export interface GraphSourceUpdates<N = unknown, E = unknown> {
  updateGraph(
    graph: RawGraphInput<N, E>,
    policy?: GraphSourceUpdatePolicy
  ): GraphSourceUpdateResult
  captureReleased(): void
  discardPending(): void
  dispose(): void
}

/**
 * Shared preserve-mode refresh ownership for a DOM surface or framework binding.
 *
 * @internal
 */
export function createGraphSourceUpdates<N, E>(
  host: GraphSourceUpdateHost<N, E>,
  input: Pick<GraphInputController, 'pointerCancel' | 'deferGraphUpdate'>,
  options: GraphSourceUpdateOptions<N, E> = {}
): GraphSourceUpdates<N, E> {
  let previous = options.initialGraph
    ? createGraphStore(options.initialGraph).snapshot()
    : host.snapshot()
  let pending: (() => void) | undefined
  let publishingVersion: number | undefined
  let lastSourceVersion = host.snapshot().version
  let disposed = false,
    revision = 0
  const discardPending = () => {
    revision++
    pending = undefined
  }

  const sourceReset = (event: { readonly version: number }) => {
    // A reentrant newer reset can be delivered before the outer event.
    if (disposed || event.version <= lastSourceVersion) return
    lastSourceVersion = event.version
    if (event.version === publishingVersion) return
    discardPending()
    previous = host.snapshot()
  }
  const offLoaded = host.on?.('graph:loaded', sourceReset)
  const offCleared = host.on?.('graph:cleared', sourceReset)

  const publish = (
    graph: RawGraphInput<N, E>,
    preserve: boolean,
    changes?: readonly GraphBatchOperation<N, E>[]
  ) => {
    const outerVersion = publishingVersion
    publishingVersion = host.snapshot().version + 1
    try {
      if (preserve && host.loadGraphForInput)
        host.loadGraphForInput(graph, changes)
      else host.loadGraph(graph)
    } finally {
      publishingVersion = outerVersion
    }
  }

  return {
    updateGraph(graph, policy = 'preserve') {
      if (disposed) return 'disposed'
      if (policy !== 'preserve' && policy !== 'replace')
        throw new TypeError('Unknown graph source update policy.')
      const few =
        policy === 'preserve' && previous.nodes.length >= LARGE_GRAPH_ITEMS
          ? largeGraphTools()?.compareSource(previous, graph)
          : null
      const read: Partial<PreparedLoad<N, E>> & SourceSnapshot<N, E> =
        few ?? prepareGraphLoad(graph)
      const incoming = read.snapshot
      discardPending()
      const owner = revision
      const current = () =>
        !disposed && owner === revision && (options.isCurrent?.(graph) ?? true)
      const accept = () => {
        previous = incoming
        options.onPublished?.(graph)
      }
      if (policy === 'replace') {
        input.pointerCancel(undefined, 'graph-updated')
        if (!current()) return disposed ? 'disposed' : 'unchanged'
        accept()
        read.load!(() => publish(graph, false))
        return 'applied'
      }

      const changes =
        few?.changes ?? compareGraphSourceContents(previous, incoming)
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
      const isRemoved = (
        items: readonly { readonly key: string }[],
        id: GraphId
      ) => !items.some(({ key }) => key === String(id))
      const retain = input.deferGraphUpdate({
        node: nodeChanged,
        edge: edgeChanged,
        nodeRemoved: (id) => isRemoved(incoming.nodes, id),
        edgeRemoved: (id) => isRemoved(incoming.edges, id)
      })
      if (!current()) return disposed ? 'disposed' : 'unchanged'
      const apply = (retainedIds: readonly GraphId[]) => {
        if (!current()) return
        const live = host.snapshot()
        const retained = new Set(retainedIds.map(String))
        const finish = (
          next: RawGraphInput<N, E>,
          operations?: readonly GraphBatchOperation<N, E>[] | null
        ) => {
          accept()
          publish(next, true, operations ?? undefined)
        }
        // Nothing needs a place, so no one has to look at the other nodes.
        const operations = few?.listChanges(live, graph, retained)
        if (operations) return finish(graph, operations)
        let positions: Map<string, Point | null> | undefined
        /** Nearly all nodes have the same place in both graphs. */
        const positionOf = (key: string, place: number) => {
          const node = live.nodes[place]
          return node?.key === key
            ? node.position
            : (positions ??= new Map(
                live.nodes.map((node) => [node.key, node.position])
              )).get(key)
        }
        const preserved = {
          ...graph,
          nodes: graph.nodes.map((node, place) => {
            const key = String(node.id)
            const position = positionOf(key, place)
            return position &&
              (node.position === undefined || retained.has(key))
              ? { ...node, position }
              : node
          })
        }
        if (few) markCheckedGraph(preserved)
        const next =
          options.preparePreservedGraph?.(preserved, live) ?? preserved
        if (!current()) return
        finish(next, few?.listChanges(live, next))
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
      offLoaded?.()
      offCleared?.()
    }
  }
}
