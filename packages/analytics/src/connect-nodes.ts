import type { GraphEdge, GraphId, GraphSnapshot } from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { invalid, positiveInteger } from './paths-and-flows.js'
import { createQueue } from './queue.js'
import { readTopology, type Arcs, type Topology } from './topology.js'

export interface ConnectNodesOptions<EdgeData = unknown> {
  /**
   * `both` ignores the directions of the edges. `out` leads from the first
   * chosen node along the edges to all others, `in` from all others to the
   * first one. Edges without a direction can always be crossed both ways.
   * Defaults to `both`.
   */
  readonly direction?: TraversalDirection
  /** Cost of an edge, a number from 0. Defaults to 1 for every edge. */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  /** Leaves out every edge for which it returns false. */
  readonly edgeFilter?: (edge: GraphEdge<EdgeData>) => boolean
  /**
   * Work to spend on the best answer; defaults to 100000000, about a second.
   * That is enough for 7 chosen nodes in a graph with 10,000 nodes. When it does
   * not suffice, the answer is a good one, but maybe not the best.
   */
  readonly maxSteps?: number
}

export interface ConnectNodesResult {
  /** The chosen nodes that are connected, and the nodes between them. */
  readonly nodeIds: readonly GraphId[]
  /** The edges that connect them. They form no cycle. */
  readonly edgeIds: readonly GraphId[]
  /** Sum of the weights, or the number of edges without `weight`. */
  readonly totalWeight: number
  /**
   * The chosen nodes in parts that are connected. A single part means that all
   * of them are. With a direction, the first part belongs to the first chosen
   * node, and every node that it does not reach is a part of its own.
   */
  readonly parts: readonly (readonly GraphId[])[]
  /** Whether no other answer weighs less. */
  readonly isBest: boolean
}

interface Search extends Pick<Topology, 'sources' | 'targets'> {
  readonly arcs: Arcs
  readonly weights: Float64Array
}

/**
 * Finds a small set of edges that connects all chosen nodes, for example the
 * people and accounts between five suspects. The best answer can lead through
 * nodes that no shortest path between two of them passes. Returns null when a
 * chosen node is missing in the graph.
 */
export function connectNodes<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  nodeIds: readonly GraphId[],
  options: ConnectNodesOptions<E> = {}
): ConnectNodesResult | null {
  const { direction = 'both', weight, edgeFilter } = options
  if (!['out', 'in', 'both'].includes(direction))
    invalid('direction', 'Invalid traversal direction.')
  const maxSteps = positiveInteger(options.maxSteps, 100_000_000, 'maxSteps')
  const { positions, arcs: arcsOf, sources, targets } = readTopology(graph)
  const chosen: number[] = []
  for (const key of new Set(nodeIds.map(String))) {
    const node = positions.get(key)
    if (node === undefined) return null
    chosen.push(node)
  }

  const weights = new Float64Array(graph.edges.length).fill(Infinity)
  graph.edges.forEach((edge, index) => {
    if (sources[index] === -1 || (edgeFilter && !edgeFilter(edge))) return
    const value = weight ? weight(edge) : 1
    if (typeof value !== 'number' || !(value >= 0 && value < Infinity))
      invalid('weight', 'The weight of an edge must be a number from 0.')
    weights[index] = value
  })
  const search: Search = { arcs: arcsOf(direction), weights, sources, targets }

  const parts: number[][] = []
  const nodes = new Set<number>()
  const edges = new Set<number>()
  let isBest = true
  let totalWeight = 0
  const waiting = new Set(chosen)
  for (const first of waiting) {
    waiting.delete(first)
    const isStart = direction === 'both' || parts.length === 0
    const reached = isStart ? reach(search, first) : new Set([first])
    const part = [first, ...[...waiting].filter((node) => reached.has(node))]
    for (const node of part) waiting.delete(node)
    parts.push(part)
    if (part.length === 1) {
      nodes.add(first)
      continue
    }
    const best = findBest(search, part, reached, arcsOf, direction, maxSteps)
    isBest &&= best !== null
    for (const edge of best ?? grow(search, part)) {
      totalWeight += weights[edge]
      edges.add(edge)
      nodes.add(sources[edge]).add(targets[edge])
    }
  }

  const inOrder = (places: Set<number>) => [...places].sort((a, b) => a - b)
  const idOf = (node: number) => graph.nodes[node].id
  return Object.freeze({
    nodeIds: Object.freeze(inOrder(nodes).map(idOf)),
    edgeIds: Object.freeze(inOrder(edges).map((edge) => graph.edges[edge].id)),
    totalWeight,
    parts: Object.freeze(parts.map((part) => Object.freeze(part.map(idOf)))),
    isBest
  })
}

function reach({ arcs, weights }: Search, start: number): Set<number> {
  const reached = new Set([start])
  for (const node of reached)
    for (let i = arcs.offsets[node]; i < arcs.offsets[node + 1]; i++)
      if (weights[arcs.edges[i]] < Infinity) reached.add(arcs.targets[i])
  return reached
}

/**
 * The method of Dreyfus and Wagner: the best way to connect nodes with a
 * further one consists of two smaller ones, or of one and an edge.
 */
function findBest(
  search: Search,
  part: readonly number[],
  reached: ReadonlySet<number>,
  arcsOf: (direction: TraversalDirection) => Arcs,
  direction: TraversalDirection,
  maxSteps: number
): Set<number> | null {
  const { weights, sources, targets } = search
  const [root, ...others] = part
  const size = reached.size
  const back = arcsOf(
    direction === 'both' ? 'both' : direction === 'out' ? 'in' : 'out'
  )
  const sets = 2 ** others.length
  // Each way to split the others counts once per node. An edge takes longer.
  if (3 ** others.length * size + 10 * sets * back.edges.length > maxSteps)
    return null
  const nodes = [...reached]
  const places = new Map(nodes.map((node, place) => [node, place]))
  // Answers grow from the chosen nodes back to the first one.
  const costs = new Float64Array(sets * size).fill(Infinity)
  /** The edge that led here, or the smaller set (as `-1 - set`), or 0 at a start. */
  const origins = new Float64Array(sets * size)
  const queue = createQueue()
  for (let set = 1; set < sets; set++) {
    const row = set * size
    const single = Math.log2(set)
    if (Number.isInteger(single)) costs[row + places.get(others[single])!] = 0
    else
      for (
        let half = (set - 1) & set;
        half > (set ^ half);
        half = (half - 1) & set
      )
        for (let place = 0; place < size; place++) {
          const cost =
            costs[half * size + place] + costs[(set ^ half) * size + place]
          if (cost < costs[row + place]) {
            costs[row + place] = cost
            origins[row + place] = -1 - half
          }
        }
    for (let place = 0; place < size; place++)
      if (costs[row + place] < Infinity) queue.push(place, costs[row + place])
    for (let entry; (entry = queue.pop());) {
      const { node: place, cost } = entry
      if (cost > costs[row + place]) continue
      const node = nodes[place]
      for (let i = back.offsets[node]; i < back.offsets[node + 1]; i++) {
        const total = cost + weights[back.edges[i]]
        const next = places.get(back.targets[i])
        if (next === undefined || !(total < costs[row + next])) continue
        costs[row + next] = total
        origins[row + next] = 1 + back.edges[i]
        queue.push(next, total)
      }
    }
  }

  const edges = new Set<number>()
  const open = [[sets - 1, places.get(root)!]]
  for (const [set, place] of open) {
    const origin = origins[set * size + place]
    if (origin > 0) {
      const edge = origin - 1
      edges.add(edge)
      const end = sources[edge]
      open.push([set, places.get(end === nodes[place] ? targets[edge] : end)!])
    } else if (origin < 0)
      open.push([-1 - origin, place], [set ^ (-1 - origin), place])
  }
  // Edges without a weight can close a cycle.
  return grow(
    {
      ...search,
      weights: weights.map((weight, edge) =>
        edges.has(edge) ? weight : Infinity
      )
    },
    part
  )
}

/**
 * Adds the nearest chosen node again and again. Without directions, the result
 * weighs less than twice the best one, and usually only a little more.
 */
function grow({ arcs, weights }: Search, part: readonly number[]): Set<number> {
  const missing = new Set(part)
  const count = arcs.offsets.length - 1
  const costs = new Float64Array(count).fill(Infinity)
  const parents = new Int32Array(count).fill(-1)
  const cameBy = new Int32Array(count).fill(-1)
  const edges = new Set<number>()
  const queue = createQueue()
  const join = (node: number) => {
    costs[node] = 0
    cameBy[node] = -1
    queue.push(node, 0)
  }
  join(part[0])
  missing.delete(part[0])
  for (let entry; missing.size > 0 && (entry = queue.pop());) {
    const { node, cost } = entry
    if (cost > costs[node]) continue
    if (missing.delete(node)) {
      // Everything can now also begin at this node and on the way to it.
      for (let at = node; cameBy[at] !== -1;) {
        const before = parents[at]
        edges.add(cameBy[at])
        missing.delete(at)
        join(at)
        at = before
      }
      if (cost > 0) continue
    }
    for (let i = arcs.offsets[node]; i < arcs.offsets[node + 1]; i++) {
      const total = cost + weights[arcs.edges[i]]
      const next = arcs.targets[i]
      if (!(total < costs[next])) continue
      costs[next] = total
      parents[next] = node
      cameBy[next] = arcs.edges[i]
      queue.push(next, total)
    }
  }
  return edges
}
