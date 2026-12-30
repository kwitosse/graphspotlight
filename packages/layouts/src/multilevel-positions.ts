import {
  arrangeByDistance,
  createRandom,
  type Neighbors
} from './distance-positions.js'
import { applyFlatForces, type FlatLinks } from './flat-forces.js'

/** Graphs are merged until this few nodes are left. */
const COARSEST_NODES = 1500
/**
 * Trees are merged further. In larger ones, the distances to a few chosen nodes
 * do not tell enough branches apart.
 */
const COARSEST_TREE_NODES = 400
/** A part with fewer links per node than this is close to a tree. */
const TREE_DENSITY = 1.1
/** Steps get fewer as levels grow, so that every level takes similar time. */
const MIN_TICKS = 20
const MAX_TICKS = 150
const MOVES_PER_LEVEL = 1_000_000
/** Merging stops when it no longer removes at least this share. */
const MIN_REDUCTION = 0.1
/** Neighbors merge when their link has this share of the strongest one. */
const STRONG_LINK = 0.25
const LINKS_PER_TURN = 100_000
/** Room for a node without a size, as a share of the length of a link. */
const POINT_ROOM = 0.1

interface Level {
  readonly count: number
  /** Neighbors of node `n` are `targets[offsets[n]]` to `offsets[n + 1]`. */
  readonly offsets: Uint32Array
  readonly targets: Uint32Array
  /** How many links of the full graph each entry of `targets` stands for. */
  readonly weights: Float64Array
  /** How many nodes of the full graph each node stands for. */
  readonly mass: Float64Array
  readonly radius: Float64Array
  /** The node of the next smaller level that each node was merged into. */
  parents?: Uint32Array
}

/**
 * Arranges one large connected part of a graph. It merges neighbors again and
 * again, arranges the small graph that is left, and undoes the merges step by
 * step. The overall shape is found on a few hundred nodes, so only the
 * surroundings of each node are left to settle at full size.
 */
export function* arrangeByMerging(
  nodes: readonly number[],
  neighbors: Neighbors,
  radii: ArrayLike<number>,
  linkGap: number,
  charge: number,
  x: Float64Array,
  y: Float64Array
): Generator<void, void> {
  const random = createRandom()
  const levels = [firstLevel(nodes, neighbors, radii)]
  yield
  const isTree = levels[0]!.targets.length / 2 < nodes.length * TREE_DENSITY
  const coarsest = isTree ? COARSEST_TREE_NODES : COARSEST_NODES
  for (;;) {
    const level = levels.at(-1)!
    if (level.count <= coarsest) break
    const smaller = yield* merge(level, random)
    if (smaller.count > level.count * (1 - MIN_REDUCTION)) {
      level.parents = undefined
      break
    }
    levels.push(smaller)
  }

  let level = levels.pop()!
  let links = linksOf(level, linkGap)
  const start = yield* arrangeByDistance(
    level.count,
    Array.from(links.source, (source, at) => [source, links.target[at]!]),
    links.length.reduce((sum, value) => sum + value, 0) /
      Math.max(1, links.length.length)
  )
  let atX: Float64Array = Float64Array.from(start, (point) => point.x)
  let atY: Float64Array = Float64Array.from(start, (point) => point.y)
  for (;;) {
    yield* applyFlatForces(
      { x: atX, y: atY, mass: level.mass, radius: level.radius },
      links,
      {
        ticks: Math.max(
          MIN_TICKS,
          Math.min(MAX_TICKS, Math.round(MOVES_PER_LEVEL / level.count))
        ),
        startAlpha: 0.2,
        finalAlpha: 0.02,
        charge,
        centerStrength: 0.01,
        collisionTicks: 0
      }
    )
    // A part that is small already was never merged.
    const larger = levels.pop()
    if (!larger) break
    ;[atX, atY] = spreadOut(larger, atX, atY, level, linkGap, random)
    yield
    if (levels.length === 0) break
    level = larger
    links = linksOf(level, linkGap)
    yield
  }
  for (const [index, node] of nodes.entries()) {
    x[node] = atX[index]!
    y[node] = atY[index]!
  }
}

function firstLevel(
  nodes: readonly number[],
  neighbors: Neighbors,
  radii: ArrayLike<number>
): Level {
  const count = nodes.length
  const indexes = new Uint32Array(neighbors.offsets.length - 1)
  const offsets = new Uint32Array(count + 1)
  for (const [index, node] of nodes.entries()) {
    indexes[node] = index
    offsets[index + 1] =
      offsets[index]! + neighbors.offsets[node + 1]! - neighbors.offsets[node]!
  }
  const targets = new Uint32Array(offsets[count]!)
  let next = 0
  for (const node of nodes)
    for (
      let at = neighbors.offsets[node]!;
      at < neighbors.offsets[node + 1]!;
      at++
    )
      targets[next++] = indexes[neighbors.targets[at]!]!
  return {
    count,
    offsets,
    targets,
    weights: new Float64Array(next).fill(1),
    mass: new Float64Array(count).fill(1),
    radius: Float64Array.from(nodes, (node) => radii[node]!)
  }
}

/** Merges each node that has no merged neighbor yet with its neighbors. */
function* merge(level: Level, random: () => number): Generator<void, Level> {
  const { count, offsets, targets, weights } = level
  const order = new Uint32Array(count)
  const strongest = new Float64Array(count)
  for (let node = 0; node < count; node++) {
    const other = Math.floor(random() * (node + 1))
    order[node] = order[other]!
    order[other] = node
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++)
      if (weights[at]! > strongest[node]!) strongest[node] = weights[at]!
  }
  yield
  const FREE = 0xffffffff
  const parents = new Uint32Array(count).fill(FREE)
  let parentCount = 0
  for (const node of order) {
    if (parents[node] !== FREE) continue
    let free = true
    const limit = strongest[node]! * STRONG_LINK
    for (let at = offsets[node]!; free && at < offsets[node + 1]!; at++)
      free = weights[at]! < limit || parents[targets[at]!] === FREE
    if (!free) continue
    parents[node] = parentCount
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++)
      if (weights[at]! >= limit) parents[targets[at]!] = parentCount
    parentCount++
  }
  yield
  // The rest joins the neighbor with the strongest link.
  const joined = parents.slice()
  for (const node of order) {
    if (joined[node] !== FREE) continue
    let best = -1
    let bestWeight = 0
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++)
      if (parents[targets[at]!] !== FREE && weights[at]! > bestWeight) {
        best = targets[at]!
        bestWeight = weights[at]!
      }
    joined[node] = best === -1 ? parentCount++ : parents[best]!
  }
  yield
  level.parents = joined
  return yield* combine(level, joined, parentCount)
}

function* combine(
  { count, offsets, targets, weights, mass, radius }: Level,
  parents: Uint32Array,
  parentCount: number
): Generator<void, Level> {
  const starts = new Uint32Array(parentCount + 1)
  for (const parent of parents) starts[parent + 1]!++
  for (let parent = 0; parent < parentCount; parent++)
    starts[parent + 1]! += starts[parent]!
  const next = starts.slice()
  const members = new Uint32Array(count)
  for (let node = 0; node < count; node++)
    members[next[parents[node]!]!++] = node

  const newOffsets = new Uint32Array(parentCount + 1)
  const newTargets = new Uint32Array(targets.length)
  const newWeights = new Float64Array(targets.length)
  const newMass = new Float64Array(parentCount)
  const newRadius = new Float64Array(parentCount)
  // Where the link to a parent was stored, plus one.
  const stored = new Uint32Array(parentCount)
  let size = 0
  let seen = 0
  for (let parent = 0; parent < parentCount; parent++) {
    const first = size
    let area = 0
    for (let at = starts[parent]!; at < starts[parent + 1]!; at++) {
      const node = members[at]!
      newMass[parent]! += mass[node]!
      area += radius[node]! * radius[node]!
      seen += offsets[node + 1]! - offsets[node]!
      for (let link = offsets[node]!; link < offsets[node + 1]!; link++) {
        const other = parents[targets[link]!]!
        if (other === parent) continue
        if (stored[other]! <= first) {
          newTargets[size++] = other
          stored[other] = size
        }
        newWeights[stored[other]! - 1]! += weights[link]!
      }
    }
    newRadius[parent] = Math.sqrt(area)
    newOffsets[parent + 1] = size
    if (seen > LINKS_PER_TURN) {
      seen = 0
      yield
    }
  }
  return {
    count: parentCount,
    offsets: newOffsets,
    targets: newTargets.slice(0, size),
    weights: newWeights.slice(0, size),
    mass: newMass,
    radius: newRadius
  }
}

function linksOf(
  { count, offsets, targets, weights, radius }: Level,
  gap: number
): FlatLinks {
  const size = targets.length / 2
  const source = new Uint32Array(size)
  const target = new Uint32Array(size)
  const weight = new Float64Array(size)
  const length = new Float64Array(size)
  let link = 0
  for (let node = 0; node < count; node++)
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const other = targets[at]!
      if (other <= node) continue
      source[link] = node
      target[link] = other
      weight[link] = weights[at]!
      length[link++] = radius[node]! + radius[other]! + gap
    }
  return { source, target, weight, length }
}

/** Places nodes between the places of their own and their neighbors' parents. */
function spreadOut(
  { count, offsets, targets, weights, parents }: Level,
  parentX: Float64Array,
  parentY: Float64Array,
  { radius, mass }: Level,
  linkGap: number,
  random: () => number
): [x: Float64Array, y: Float64Array] {
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  for (let node = 0; node < count; node++) {
    const own = parents![node]!
    let sumX = 0
    let sumY = 0
    let sum = 0
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const parent = parents![targets[at]!]!
      sumX += parentX[parent]! * weights[at]!
      sumY += parentY[parent]! * weights[at]!
      sum += weights[at]!
    }
    // Nodes with equal neighbors would share one place without some noise, and
    // no force parts nodes in one place. Points have no radius to take it from.
    const noise = radius[own]! || POINT_ROOM * linkGap * Math.sqrt(mass[own]!)
    x[node] = (parentX[own]! + sumX / sum) / 2 + (random() - 0.5) * noise
    y[node] = (parentY[own]! + sumY / sum) / 2 + (random() - 0.5) * noise
  }
  return [x, y]
}
