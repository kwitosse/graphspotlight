import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import type { EngineState } from './engine-state.js'
import type { GraphFilterControl, GraphViewSnapshot } from './view.js'

/** The items that stay clear while everything else fades. */
export type ClearItems = Pick<
  InteractionRenderState,
  'highlightedNodeIds' | 'highlightedEdgeIds'
>

/** Keys of nodes and edges in the data. */
interface ClearKeys {
  readonly nodes: ReadonlySet<string>
  /** Without them, every edge between two clear nodes is clear. */
  readonly edges?: ReadonlySet<string>
}

/** An ID that no item has. It fades everything. */
const NOTHING: readonly GraphId[] = Object.freeze(['\0graphspotlight-nothing'])

/** The nodes and edges of the data behind a view, also those in closed groups. */
export function visibleSource<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  { provenance }: Pick<GraphViewSnapshot, 'provenance'>
): {
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
} {
  const { nodes, edges } = engine.snapshot()
  const nodeKeys = new Set(
    provenance.nodes.flatMap((item) => item.sourceNodeKeys)
  )
  const edgeKeys = new Set(
    [...provenance.nodes, ...provenance.edges].flatMap(
      (item) => item.sourceEdgeKeys
    )
  )
  return {
    nodes: nodes.filter(({ key }) => nodeKeys.has(key)),
    edges: edges.filter(({ key }) => edgeKeys.has(key))
  }
}

/**
 * Finds the items on screen that stay clear, once for each view. `select` gets
 * the nodes and edges of the data that are visible, and null fades nothing.
 */
export function createClearItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  select: (
    nodes: readonly GraphNode<NodeData>[],
    edges: readonly GraphEdge<EdgeData>[]
  ) => ClearKeys | null
): (view: GraphViewSnapshot<NodeData, EdgeData>) => ClearItems | null {
  let view: GraphViewSnapshot<NodeData, EdgeData> | undefined
  let clear: ClearItems | null = null
  return (next) => {
    if (next === view) return clear
    view = next
    clear = null
    const { provenance } = next
    const source = visibleSource(engine, next)
    const found = select(source.nodes, source.edges)
    if (found === null) return null
    const { nodes, edges } = found
    const visible = new Set(
      provenance.nodes
        .filter((item) => item.sourceNodeKeys.some((key) => nodes.has(key)))
        .map((item) => item.visibleKey)
    )
    const lines =
      edges &&
      new Set(
        provenance.edges
          .filter((item) => item.sourceEdgeKeys.some((key) => edges.has(key)))
          .map((item) => item.visibleKey)
      )
    clear = {
      highlightedNodeIds: next.nodes
        .filter(({ key }) => visible.has(key))
        .map(({ id }) => id),
      highlightedEdgeIds: next.edges
        .filter(
          ({ key, sourceKey, targetKey }) =>
            visible.has(sourceKey) &&
            visible.has(targetKey) &&
            (!lines || lines.has(key))
        )
        .map(({ id }) => id)
    }
    return clear
  }
}

/** Sets or removes what a control keeps clear, and draws again. */
export function setClearItems<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  control: GraphFilterControl,
  items: ReturnType<typeof createClearItems<NodeData, EdgeData>> | null
): void {
  if (items) state.clearItems.set(control, items)
  else if (!state.clearItems.delete(control)) return
  state.renderSnapshotCache = null
  state.engine.invalidateRender()
}

/**
 * What every control keeps clear, or null when nothing fades. `except` leaves
 * out one control, which wants to know what the others do.
 */
export function findClearItems<NodeData, EdgeData>(
  state: Pick<EngineState<NodeData, EdgeData>, 'clearItems'>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  except?: GraphFilterControl
): ClearItems | null {
  let clear: ClearItems | null = null
  for (const [control, find] of state.clearItems) {
    const next = control === except ? null : find(view)
    if (!next) continue
    if (!clear) {
      clear = next
      continue
    }
    const nodes = new Set(next.highlightedNodeIds)
    const edges = new Set(next.highlightedEdgeIds)
    clear = {
      highlightedNodeIds: clear.highlightedNodeIds.filter((id) =>
        nodes.has(id)
      ),
      highlightedEdgeIds: clear.highlightedEdgeIds.filter((id) => edges.has(id))
    }
  }
  return clear
}

/** Without any clear item, everything fades. */
export const fadeEverything = (
  interaction: InteractionRenderState
): InteractionRenderState => ({ ...interaction, highlightedNodeIds: NOTHING })

/**
 * Keys of the nodes and edges in the data that are neither hidden nor faded.
 * `except` leaves one control out.
 */
export function readClearKeys<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  except?: GraphFilterControl
): { readonly nodes: Set<string>; readonly edges: Set<string> } {
  const view = engine.viewSnapshot()
  const clearItems = new Map(engine['state'].clearItems)
  if (except) clearItems.delete(except)
  const clear = findClearItems({ clearItems }, view)
  let { provenance } = view
  if (clear) {
    const nodes = new Set(clear.highlightedNodeIds.map(String))
    const edges = new Set(clear.highlightedEdgeIds.map(String))
    provenance = {
      nodes: provenance.nodes.filter((item) => nodes.has(item.visibleKey)),
      edges: provenance.edges.filter((item) => edges.has(item.visibleKey))
    }
  }
  const { nodes, edges } = visibleSource(engine, { provenance })
  return {
    nodes: new Set(nodes.map(({ key }) => key)),
    edges: new Set(edges.map(({ key }) => key))
  }
}

/** The part of a graph with these items. Edges need both of their nodes. */
export function cutGraph<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  keys: {
    readonly nodes: ReadonlySet<string>
    readonly edges: ReadonlySet<string>
  }
): GraphSnapshot<NodeData, EdgeData> {
  const { version, bounds, nodes, edges } = snapshot
  if (keys.nodes.size === nodes.length && keys.edges.size === edges.length)
    return snapshot
  // The analyses keep what they read about frozen lists.
  return Object.freeze({
    version,
    bounds,
    nodes: Object.freeze(nodes.filter(({ key }) => keys.nodes.has(key))),
    edges: Object.freeze(
      edges.filter(
        ({ key, sourceKey, targetKey }) =>
          keys.edges.has(key) &&
          keys.nodes.has(sourceKey) &&
          keys.nodes.has(targetKey)
      )
    )
  })
}
