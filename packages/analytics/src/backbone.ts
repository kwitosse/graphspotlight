import type { GraphEdge, GraphId, GraphSnapshot } from '@graphspotlight/core'
import { readNeighbors } from './neighbors.js'
import { invalid } from './paths-and-flows.js'
import { readTopology } from './topology.js'

export interface BackboneOptions<EdgeData = unknown> {
  /**
   * Most edges to keep; defaults to two per node. More stay when they are
   * needed to hold connected parts together.
   */
  readonly maxEdges?: number
  /**
   * How much an edge matters, a number from 0. Without it, an edge matters more
   * when its two nodes have many neighbors in common.
   */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
}

export interface BackboneResult {
  /** The edges to show, in the order of the snapshot. */
  readonly keptEdgeIds: readonly GraphId[]
  /** All others, for a filter or a note in the picture. */
  readonly hiddenEdgeIds: readonly GraphId[]
  /** Version of the analyzed snapshot. Recompute when it changes. */
  readonly graphVersion: number
}

/**
 * Picks the edges that show the structure of a dense graph. Every node first
 * keeps the edges that matter most to it, so quiet corners stay visible next to
 * busy ones. Whatever is connected stays connected.
 *
 * Directions are ignored. Edges between the same two nodes stay or go together,
 * and loops always stay.
 */
export function findBackbone<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: BackboneOptions<E> = {}
): BackboneResult {
  const { maxEdges = 2 * graph.nodes.length, weight } = options
  if (!Number.isSafeInteger(maxEdges) || maxEdges < 0)
    invalid('maxEdges', 'Expected a whole number from 0.')
  const { size, sources, targets } = readTopology(graph)
  const { offsets, targets: neighbors } = readNeighbors(graph, 'both')
  const degree = (node: number) => offsets[node + 1] - offsets[node]

  // Each pair of connected nodes belongs to the one with fewer neighbors. Hubs
  // then own few pairs, which keeps the search for common neighbors short.
  const isLater = (node: number, other: number) =>
    degree(other) - degree(node) || other - node
  const starts = new Int32Array(size + 1)
  const others = new Int32Array(offsets[size] / 2)
  const owners = new Int32Array(others.length)
  let count = 0
  for (let node = 0; node < size; node++) {
    for (let i = offsets[node]; i < offsets[node + 1]; i++)
      if (isLater(node, neighbors[i]) > 0) {
        owners[count] = node
        others[count++] = neighbors[i]
      }
    starts[node + 1] = count
  }

  const strengths = new Float64Array(count)
  /** The pair of a node with the node that is being looked at. */
  const pairWith = new Int32Array(size).fill(-1)
  const mark = (node: number) => {
    for (let pair = starts[node]; pair < starts[node + 1]; pair++)
      pairWith[others[pair]] = pair
  }
  if (!weight) {
    for (let node = 0; node < size; node++) {
      mark(node)
      for (let one = starts[node]; one < starts[node + 1]; one++)
        for (
          let two = starts[others[one]];
          two < starts[others[one] + 1];
          two++
        ) {
          const three = pairWith[others[two]]
          if (three < starts[node]) continue
          strengths[one]++
          strengths[two]++
          strengths[three]++
        }
    }
    for (let pair = 0; pair < count; pair++) {
      const all = degree(owners[pair]) + degree(others[pair])
      strengths[pair] = (strengths[pair] + 2) / (all - strengths[pair])
    }
  }

  // Edges side by side share a pair.
  const pairs = new Int32Array(graph.edges.length).fill(-1)
  const sizes = new Int32Array(count)
  const leaving: number[][] = graph.nodes.map(() => [])
  const weights = graph.edges.map((edge, index) => {
    const source = sources[index]
    const target = targets[index]
    if (source !== target)
      leaving[isLater(source, target) > 0 ? source : target].push(index)
    const value = weight ? weight(edge) : 0
    if (typeof value !== 'number' || !(value >= 0 && value < Infinity))
      invalid('weight', 'The weight of an edge must be a number from 0.')
    return value
  })
  leaving.forEach((edges, node) => {
    mark(node)
    for (const edge of edges) {
      const pair =
        pairWith[sources[edge] === node ? targets[edge] : sources[edge]]
      pairs[edge] = pair
      sizes[pair]++
      strengths[pair] += weights[edge]
    }
  })

  // A node with 100 edges keeps its best 10 at 0.5, and one with 4 keeps 2. An
  // edge stays as soon as one of its nodes keeps it.
  const levels = new Float64Array(count).fill(Infinity)
  const byStrength = (a: number, b: number) =>
    strengths[b] - strengths[a] || a - b
  const own: number[][] = graph.nodes.map(() => [])
  for (const pair of Array.from(levels.keys()).sort(byStrength)) {
    for (const node of [owners[pair], others[pair]]) {
      own[node].push(pair)
      const rank = own[node].length
      const level = rank === 1 ? 0 : Math.log(rank) / Math.log(degree(node))
      levels[pair] = Math.min(levels[pair], level)
    }
  }
  const order = Array.from(levels.keys()).sort(
    (a, b) => levels[a] - levels[b] || byStrength(a, b)
  )

  const parents = Int32Array.from({ length: size }, (_, node) => node)
  const rootOf = (node: number) => {
    while (parents[node] !== node) node = parents[node] = parents[parents[node]]
    return node
  }
  const kept = new Uint8Array(count)
  let room = maxEdges - pairs.filter((pair) => pair === -1).length
  const keep = (pair: number) => {
    kept[pair] = 1
    room -= sizes[pair]
  }
  for (const pair of order) {
    const one = rootOf(owners[pair])
    const two = rootOf(others[pair])
    if (one === two) continue
    parents[one] = two
    keep(pair)
  }
  for (const pair of order) if (!kept[pair] && sizes[pair] <= room) keep(pair)

  const idsOf = (isKept: boolean) =>
    Object.freeze(
      graph.edges
        .filter(
          (_, edge) =>
            (pairs[edge] === -1 || kept[pairs[edge]] === 1) === isKept
        )
        .map(({ id }) => id)
    )
  return Object.freeze({
    keptEdgeIds: idsOf(true),
    hiddenEdgeIds: idsOf(false),
    graphVersion: graph.version
  })
}
