import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalPath } from './neighborhood.js'
import { readTopology } from './topology.js'

export interface BipartiteOptions {
  /** Treat every connection as undirected, regardless of its source direction. */
  readonly projection: 'undirected'
}

export type BipartiteResult = {
  /** Version of the analyzed snapshot. Recompute when its topology changes. */
  readonly graphVersion: number
} & (
  | {
      readonly bipartite: true
      /**
       * Every edge runs between the two sides. Each side is in snapshot order.
       * In every connected part, the side where more directed edges start comes
       * first. In a tie it is the side of the earliest node.
       */
      readonly sides: readonly [readonly GraphId[], readonly GraphId[]]
    }
  | {
      readonly bipartite: false
      /**
       * A round trip with an odd number of edges, the reason why two sides
       * cannot work. The first node comes again at the end.
       */
      readonly oddCycle: TraversalPath
    }
)

/**
 * Checks whether the nodes fall into two sides with edges only between them,
 * such as customers and products. If not, it returns a cycle that shows why.
 *
 * Direction does not matter for the check. A loop is a cycle of one edge. The
 * result is exact, and time and memory grow linearly with the graph.
 */
export function analyzeBipartite(
  graph: GraphSnapshot,
  options: BipartiteOptions
): BipartiteResult {
  if (options?.projection !== 'undirected')
    throw new GraphError([
      {
        code: 'INVALID_GRAPH',
        itemType: 'graph',
        field: 'projection',
        message: 'An explicit undirected projection is required.'
      }
    ])
  const { nodes, edges, version: graphVersion } = graph
  const { size, sources, arcs } = readTopology(graph)
  const { offsets, targets, edges: arcEdges } = arcs('both')
  const depth = new Int32Array(size).fill(-1)
  const parent = new Int32Array(size)
  const parentEdge = new Int32Array(size)
  const queue = new Int32Array(size)
  const isSecond = new Uint8Array(size)
  let end = 0
  for (let root = 0; root < size; root += 1) {
    if (depth[root] !== -1) continue
    const start = end
    // Directed edges that start on the side of the root minus the others.
    let lead = 0
    depth[root] = 0
    queue[end++] = root
    for (let cursor = start; cursor < end; cursor += 1) {
      const node = queue[cursor]
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const target = targets[i]
        const edge = arcEdges[i]
        if (depth[target] === -1) {
          depth[target] = depth[node] + 1
          parent[target] = node
          parentEdge[target] = edge
          queue[end++] = target
        } else if (depth[target] === depth[node]) {
          return Object.freeze({
            bipartite: false,
            oddCycle: closeCycle(node, target, edge),
            graphVersion
          })
        }
        if (edges[edge].directed && sources[edge] === node)
          lead += depth[node] % 2 === 0 ? 1 : -1
      }
    }
    const first = lead < 0 ? 1 : 0
    for (let cursor = start; cursor < end; cursor += 1) {
      const node = queue[cursor]
      isSecond[node] = depth[node] % 2 === first ? 0 : 1
    }
  }
  const side = (second: number) =>
    Object.freeze(
      nodes.filter((_, node) => isSecond[node] === second).map(({ id }) => id)
    )
  return Object.freeze({
    bipartite: true,
    sides: Object.freeze([side(0), side(1)] as const),
    graphVersion
  })

  /** Both ends are equally deep, so their ways up meet at the same time. */
  function closeCycle(
    left: number,
    right: number,
    edge: number
  ): TraversalPath {
    const down: number[] = []
    const up: number[] = []
    const downEdges: number[] = []
    const upEdges = [edge]
    while (left !== right) {
      down.push(left)
      up.push(right)
      downEdges.push(parentEdge[left])
      upEdges.push(parentEdge[right])
      left = parent[left]
      right = parent[right]
    }
    return Object.freeze({
      nodeIds: Object.freeze(
        [left, ...down.reverse(), ...up, left].map((node) => nodes[node].id)
      ),
      edgeIds: Object.freeze(
        [...downEdges.reverse(), ...upEdges].map((edge) => edges[edge].id)
      )
    })
  }
}
