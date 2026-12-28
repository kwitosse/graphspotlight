import { normalizeGraphId } from './ids.js'
import type { RawEdge, RawGraph, RawGraphInput, RawNode } from './types.js'

/** A node that another one takes in, and the edges between the two. */
export interface MergedNeighbor<NodeData = unknown, EdgeData = unknown> {
  readonly node: RawNode<NodeData>
  readonly edges: readonly RawEdge<EdgeData>[]
}

export interface MergeNeighborsOptions<NodeData = unknown, EdgeData = unknown> {
  /** True for the nodes that go into their neighbors, such as addresses. */
  readonly nodes: (node: RawNode<NodeData>) => boolean
  /** True for the neighbors that take them in. Defaults to all others. */
  readonly into?: (node: RawNode<NodeData>) => boolean
  /**
   * The fields that change on a node that takes others in. Return new objects
   * and leave the given ones as they are.
   */
  readonly merge: (
    node: RawNode<NodeData>,
    neighbors: readonly MergedNeighbor<NodeData, EdgeData>[]
  ) => Partial<Omit<RawNode<NodeData>, 'id'>>
}

/**
 * Returns a graph without the nodes of one kind. Each of their neighbors takes
 * them into its own data. All edges of a merged node go with it. A node without
 * a neighbor to go to stays. The given graph stays as it is.
 */
export function mergeNeighbors<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>,
  options: MergeNeighborsOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const leaving = new Map<string, RawNode<NodeData>>()
  const taking = new Map<
    string,
    Map<string, MergedNeighbor<NodeData, EdgeData>>
  >()
  for (const node of graph.nodes) {
    const key = normalizeGraphId(node.id)
    if (options.nodes(node)) leaving.set(key, node)
    else if (options.into?.(node) ?? true) taking.set(key, new Map())
  }

  const edges = graph.edges ?? []
  const merged = new Set<string>()
  const take = (host: string, guest: string, edge: RawEdge<EdgeData>) => {
    const node = leaving.get(guest)
    const guests = taking.get(host)
    if (!node || !guests) return
    merged.add(guest)
    guests.set(guest, {
      node,
      edges: [...(guests.get(guest)?.edges ?? []), edge]
    })
  }
  for (const edge of edges) {
    const source = normalizeGraphId(edge.source)
    const target = normalizeGraphId(edge.target)
    take(source, target, edge)
    take(target, source, edge)
  }

  return {
    nodes: graph.nodes.flatMap((node) => {
      const key = normalizeGraphId(node.id)
      if (merged.has(key)) return []
      const guests = taking.get(key)
      return guests?.size
        ? { ...node, ...options.merge(node, [...guests.values()]), id: node.id }
        : node
    }),
    edges: edges.filter(
      ({ source, target }) =>
        !merged.has(normalizeGraphId(source)) &&
        !merged.has(normalizeGraphId(target))
    )
  }
}
