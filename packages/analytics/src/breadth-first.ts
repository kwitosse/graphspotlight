import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import type { TraversalOptions } from './index.js'
import { readTopology, type Arcs } from './topology.js'

export function createWeaklyConnectedComponents<
  NodeData = unknown,
  EdgeData = unknown
>(graph: GraphSnapshot<NodeData, EdgeData>): readonly (readonly GraphId[])[] {
  const { size, arcs } = readTopology(graph)
  const search = createBreadthFirstSearch(size, arcs('both'))
  const components: GraphId[][] = []
  for (let node = 0; node < size; node += 1) {
    if (search.visited(node)) continue
    components.push(toIds(graph, search.from(node)))
  }
  return components
}

export function breadthFirstTraversal<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  startNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] {
  const { size, positions, arcs } = readTopology(graph)
  const start = positions.get(String(startNodeId))
  if (start === undefined) return []
  const search = createBreadthFirstSearch(
    size,
    arcs(options.direction ?? 'out')
  )
  return toIds(graph, search.from(start))
}

/** One search can continue from several start nodes and visits each node once. */
function createBreadthFirstSearch(
  size: number,
  { offsets, targets }: Arcs
): {
  /** Newly visited nodes in the order of the visit. */
  from(start: number): Int32Array
  visited(node: number): boolean
} {
  const queue = new Int32Array(size)
  const seen = new Uint8Array(size)
  let end = 0
  return {
    from(start) {
      const first = end
      queue[end++] = start
      seen[start] = 1
      for (let cursor = first; cursor < end; cursor += 1) {
        const node = queue[cursor]
        for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
          const neighbor = targets[i]
          if (seen[neighbor] !== 0) continue
          seen[neighbor] = 1
          queue[end++] = neighbor
        }
      }
      return queue.subarray(first, end)
    },
    visited: (node) => seen[node] !== 0
  }
}

/** The ids of the nodes at these positions. */
export function toIds(
  graph: GraphSnapshot,
  nodes: Iterable<number>
): GraphId[] {
  return Array.from(nodes, (node) => graph.nodes[node].id)
}
