import type { Point } from '@graphspotlight/core'

import { startFromPrevious } from './previous-positions.js'

/** Up to this many nodes, every pair of nodes counts. */
const DENSE_NODE_LIMIT = 600
/** In larger graphs, distances to this many spread-out nodes stand in. */
const PIVOT_COUNT = 50
const PASSES = 30
const FINAL_STEP = 0.1
/** Small enough that nodes stay near the places they had before. */
const FIRST_KEEPING_STEP = 0.5
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
/** How many small steps to take before the caller may pause the work. */
const STEPS_PER_TURN = 20_000

/**
 * Finds starting positions whose distances match the number of links between
 * nodes. A force layout that starts here has little left to unfold. Started
 * from a circle, it often keeps folds and avoidable crossings.
 *
 * This is stress reduction by stochastic gradient descent. It is deterministic,
 * and it yields between chunks of work so that the caller can pause it.
 */
export function* arrangeByDistance(
  nodeCount: number,
  links: readonly (readonly [source: number, target: number])[],
  /** How far apart linked nodes should be. */
  linkLength: number,
  /** Where nodes were in an earlier arrangement by this function. */
  previous?: readonly (Point | undefined)[],
  /** Arranges one large connected part instead of the built-in method. */
  arrangeLarge?: (
    nodes: readonly number[],
    neighbors: Neighbors,
    x: Float64Array,
    y: Float64Array
  ) => Generator<void, void>,
  /** How long each link is, as a multiple of `linkLength`. Default 1. */
  lengths?: Float64Array,
  /** Improves a connected part that did not start from earlier places. */
  refine?: (
    nodes: readonly number[],
    neighbors: Neighbors,
    x: Float64Array,
    y: Float64Array
  ) => Generator<void, void>
): Generator<void, Point[]> {
  const neighbors = buildNeighbors(nodeCount, links, lengths)
  yield
  const random = createRandom()
  const x = new Float64Array(nodeCount)
  const y = new Float64Array(nodeCount)
  const components = findComponents(nodeCount, neighbors)
  const distances = lengths
    ? new Float64Array(nodeCount)
    : new Int32Array(nodeCount)
  components.sort((a, b) => b.length - a.length)
  yield

  let occupiedArea = 0
  for (const [index, nodes] of components.entries()) {
    if (arrangeLarge && nodes.length > DENSE_NODE_LIMIT) {
      const keeps =
        previous !== undefined &&
        startFromPrevious(nodes, neighbors, linkLength, previous, x, y)
      if (!keeps) yield* arrangeLarge(nodes, neighbors, x, y)
    } else {
      const keeps = yield* arrangeComponent(
        nodes,
        neighbors,
        linkLength,
        distances,
        x,
        y,
        random,
        previous
      )
      if (refine && !keeps) yield* refine(nodes, neighbors, x, y)
    }
    const radius = centerComponent(nodes, x, y) + linkLength / 2
    // The largest part sits in the middle, the others around it.
    const distance =
      index === 0 ? 0 : Math.sqrt(occupiedArea / Math.PI) + radius
    for (const node of nodes) {
      x[node] += Math.cos(index * GOLDEN_ANGLE) * distance
      y[node] += Math.sin(index * GOLDEN_ANGLE) * distance
    }
    occupiedArea += Math.PI * radius * radius
  }
  return Array.from(x, (value, node) => ({ x: value, y: y[node]! }))
}

export interface Neighbors {
  /** Neighbors of node `n` are `targets[offsets[n]]` to `offsets[n + 1]`. */
  readonly offsets: Uint32Array
  readonly targets: Uint32Array
  /** The length of the link to each target. Without it, every link counts 1. */
  readonly lengths?: Float64Array
}

export function buildNeighbors(
  nodeCount: number,
  links: readonly (readonly [number, number])[],
  lengths?: Float64Array
): Neighbors {
  const offsets = new Uint32Array(nodeCount + 1)
  for (const [source, target] of links) {
    offsets[source + 1]!++
    offsets[target + 1]!++
  }
  for (let node = 0; node < nodeCount; node++)
    offsets[node + 1]! += offsets[node]!
  const next = offsets.slice()
  const targets = new Uint32Array(links.length * 2)
  const ways = lengths && new Float64Array(targets.length)
  for (const [link, [source, target]] of links.entries()) {
    if (ways) {
      ways[next[source]!] = lengths![link]!
      ways[next[target]!] = lengths![link]!
    }
    targets[next[source]!++] = target
    targets[next[target]!++] = source
  }
  return { offsets, targets, ...(ways && { lengths: ways }) }
}

type Distances = Int32Array | Float64Array

/** Visits a component breadth first and records the distance of each node. */
function visitFrom(
  start: number,
  { offsets, targets }: Neighbors,
  distances: Distances
): number[] {
  const visited = [start]
  distances[start] = 0
  for (const node of visited)
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const neighbor = targets[at]!
      if (distances[neighbor] !== -1) continue
      distances[neighbor] = distances[node]! + 1
      visited.push(neighbor)
    }
  return visited
}

/** The same for links of different lengths, nearest nodes first (Dijkstra). */
function measureFrom(
  start: number,
  { offsets, targets }: Neighbors,
  lengths: Float64Array,
  distances: Distances
): void {
  /** A binary heap of nodes with the distance they were added with. */
  const heap: { node: number; distance: number }[] = []
  const add = (node: number, distance: number) => {
    distances[node] = distance
    let at = heap.length
    for (; at > 0;) {
      const above = (at - 1) >> 1
      if (heap[above]!.distance <= distance) break
      heap[at] = heap[above]!
      at = above
    }
    heap[at] = { node, distance }
  }
  const take = () => {
    const first = heap[0]!
    const last = heap.pop()!
    if (heap.length === 0) return first
    let at = 0
    for (;;) {
      let below = at * 2 + 1
      if (below >= heap.length) break
      if (
        below + 1 < heap.length &&
        heap[below + 1]!.distance < heap[below]!.distance
      )
        below++
      if (heap[below]!.distance >= last.distance) break
      heap[at] = heap[below]!
      at = below
    }
    heap[at] = last
    return first
  }
  add(start, 0)
  while (heap.length > 0) {
    const { node, distance } = take()
    if (distance > distances[node]!) continue
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const neighbor = targets[at]!
      const way = distance + lengths[at]!
      if (distances[neighbor] === -1 || way < distances[neighbor]!)
        add(neighbor, way)
    }
  }
}

export function findComponents(
  nodeCount: number,
  neighbors: Neighbors
): number[][] {
  const distances = new Int32Array(nodeCount).fill(-1)
  const components: number[][] = []
  for (let node = 0; node < nodeCount; node++)
    if (distances[node] === -1)
      components.push(visitFrom(node, neighbors, distances))
  return components
}

/** Returns whether the part started from earlier places. */
function* arrangeComponent(
  nodes: readonly number[],
  neighbors: Neighbors,
  linkLength: number,
  /** Scratch space, shared because there can be thousands of parts. */
  distances: Distances,
  x: Float64Array,
  y: Float64Array,
  random: () => number,
  previous?: readonly (Point | undefined)[]
): Generator<void, boolean> {
  const size = nodes.length
  if (size === 1) return false
  const keeps =
    previous !== undefined &&
    startFromPrevious(nodes, neighbors, linkLength, previous, x, y)
  if (!keeps) {
    const spread = Math.sqrt(size) * linkLength
    for (const node of nodes) {
      x[node] = random() * spread
      y[node] = random() * spread
    }
  }

  const dense = size <= DENSE_NODE_LIMIT
  const pivotCount = dense ? size : PIVOT_COUNT
  const pivots = new Uint32Array(pivotCount)
  const { lengths } = neighbors
  const hops = lengths
    ? new Float64Array(size * pivotCount)
    : new Int32Array(size * pivotCount)
  const nearest = lengths
    ? new Float64Array(size).fill(Infinity)
    : new Int32Array(size).fill(size)
  let longest = 1
  let pivotIndex = 0
  for (let pivot = 0; pivot < pivotCount; pivot++) {
    pivots[pivot] = nodes[pivotIndex]!
    for (const node of nodes) distances[node] = -1
    if (lengths) measureFrom(nodes[pivotIndex]!, neighbors, lengths, distances)
    else visitFrom(nodes[pivotIndex]!, neighbors, distances)
    // The next pivot is the node farthest from all pivots so far.
    let farthest = -1
    for (let index = 0; index < size; index++) {
      const distance = distances[nodes[index]!]!
      hops[pivot * size + index] = distance
      if (distance > longest) longest = distance
      if (distance < nearest[index]!) nearest[index] = distance
      if (nearest[index]! > farthest) {
        farthest = nearest[index]!
        pivotIndex = index
      }
    }
    if ((pivot + 1) % Math.ceil(STEPS_PER_TURN / size) === 0) yield
  }

  const firstStep = keeps ? FIRST_KEEPING_STEP : longest * longest
  const decay = Math.log(firstStep / FINAL_STEP) / (PASSES - 1)
  const order = new Uint32Array(dense ? size * size : pivotCount)
  for (let at = 0; at < order.length; at++) order[at] = at
  /** Pulls a node, and with `both` also the pivot, to their distance. */
  const pull = (pivot: number, index: number, step: number, both: boolean) => {
    const hop = hops[pivot * size + index]!
    if (hop === 0) return
    const node = nodes[index]!
    const other = pivots[pivot]!
    const dx = x[node]! - x[other]!
    const dy = y[node]! - y[other]!
    const length = Math.sqrt(dx * dx + dy * dy) || 1e-9
    const share =
      (Math.min(1, step / (hop * hop)) * (length - hop * linkLength)) /
      (2 * length)
    x[node]! -= share * dx
    y[node]! -= share * dy
    if (!both) return
    x[other]! += share * dx
    y[other]! += share * dy
  }
  for (let pass = 0; pass < PASSES; pass++) {
    const step = firstStep * Math.exp(-decay * pass)
    // The order has to be random, or the drawing drifts into a fold.
    for (let at = order.length - 1; at >= 0; at--) {
      const other = Math.floor(random() * (at + 1))
      const next = order[other]!
      order[other] = order[at]!
      order[at] = next
      if (dense) {
        pull(Math.floor(next / size), next % size, step, true)
        if (at % STEPS_PER_TURN === 0) yield
      } else {
        // A pivot stands in for many nodes, so single nodes do not move it.
        for (let index = 0; index < size; index++)
          pull(next, index, step, false)
        yield
      }
    }
  }
  return keeps
}

/** Moves a component's center to the origin and returns its radius. */
function centerComponent(
  nodes: readonly number[],
  x: Float64Array,
  y: Float64Array
): number {
  let centerX = 0
  let centerY = 0
  for (const node of nodes) {
    centerX += x[node]! / nodes.length
    centerY += y[node]! / nodes.length
  }
  let radius = 0
  for (const node of nodes) {
    x[node]! -= centerX
    y[node]! -= centerY
    radius = Math.max(radius, Math.hypot(x[node]!, y[node]!))
  }
  return radius
}

/** A small seeded generator (mulberry32), so equal graphs look the same. */
export function createRandom(): () => number {
  let state = 1
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}
