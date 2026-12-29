import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { Community } from './ranking.js'
import { prepareTopology, readTopology } from './topology.js'
import { createSeededRandom, isSeed } from './seeded-random.js'
import { runAtOnce, STEPS_IN_ONE_GO, type Work } from './slices.js'

export interface ModularityOptions<EdgeData = unknown> {
  /** Edge direction is ignored. */
  readonly projection: 'undirected'
  /** Strength of an edge, finite and nonnegative. Defaults to 1. */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  /** Above 1 finds more and smaller groups, below 1 fewer and larger ones. Defaults to 1. */
  readonly resolution?: number
  /** Unsigned 32-bit seed for the visiting order. Defaults to 0. */
  readonly seed?: number
  /** Inspected adjacency entries. Defaults to 50,000,000. */
  readonly maxEdgeVisits?: number
}

export interface ModularityResult {
  /** Largest first. Each is connected. Isolated nodes stay on their own. */
  readonly communities: readonly Community[]
  /**
   * How much more weight lies inside the groups than chance would put there.
   * Uses the given resolution. Null when no edge connects two nodes.
   */
  readonly modularity: number | null
  /** `edges` when the budget ended the search. The groups are still valid. */
  readonly status: 'converged' | 'edges'
  readonly edgeVisits: number
  readonly seed: number
  /** Version of the analyzed snapshot. Recompute when its topology changes. */
  readonly graphVersion: number
}

/** Both directions of every edge in compressed rows. */
interface Level {
  readonly offsets: Int32Array
  readonly targets: Int32Array
  readonly weights: Float64Array
  /** Weight at each node, counting its inner edges twice. */
  readonly strength: Float64Array
}

/** What stays the same during one search. */
interface Search {
  readonly base: Level
  readonly total: number
  readonly resolution: number
  readonly random: () => number
  readonly budget: { left: number }
}

/** Groups are numbered from zero without gaps. */
interface Grouping {
  readonly groups: Int32Array
  readonly score: number
}

const MAX_ROUNDS = 10
/** Gains below it are left to the tries, which find more in the same time. */
const LEAST_GAIN = 1e-3
/**
 * More visiting orders are tried and combined with the best grouping so far.
 * One try pays off in every graph, further ones only where they are cheap.
 */
const MAX_TRIES = 15
const MORE_TRIES_BELOW = 60_000

function invalid(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid modularity ${field}.`
    }
  ])
}

/**
 * Finds groups with many edges inside and few between them, by moving nodes
 * while that raises the modularity (Louvain method). Unlike label propagation
 * it does not merge groups that are linked by a fair number of edges, and it
 * reports how clear the grouping is. It is a heuristic: other groupings can
 * score equally well, and very small groups in large graphs can be merged.
 */
export function optimizeModularity<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: ModularityOptions<E>
): ModularityResult {
  return runAtOnce(optimizeModularityInTurns(graph, options))
}

export function* optimizeModularityInTurns<N, E>(
  graph: GraphSnapshot<N, E>,
  options: ModularityOptions<E>
): Work<ModularityResult> {
  if (options?.projection !== 'undirected') invalid('projection')
  const { weight, resolution = 1, seed = 0, maxEdgeVisits = 5e7 } = options
  if (weight !== undefined && typeof weight !== 'function') invalid('weight')
  if (!Number.isFinite(resolution) || resolution <= 0) invalid('resolution')
  if (!isSeed(seed)) invalid('seed')
  if (!Number.isSafeInteger(maxEdgeVisits) || maxEdgeVisits < 0)
    invalid('maxEdgeVisits')

  yield* prepareTopology(graph)
  const base = readGraph(graph, weight)
  const total = base.strength.reduce((sum, value) => sum + value, 0)
  const budget = { left: maxEdgeVisits }
  const random = createSeededRandom(seed)
  const best =
    total > 0
      ? yield* findBest(
          { base, total, resolution, random, budget },
          maxEdgeVisits
        )
      : null
  const groups = best ? best.groups : numbered(graph.nodes.length)

  const members = new Map<number, GraphId[]>()
  graph.nodes.forEach(({ id }, index) => {
    const list = members.get(groups[index])
    if (list) list.push(id)
    else members.set(groups[index], [id])
  })
  return Object.freeze({
    communities: Object.freeze(
      [...members.values()]
        // Sorting is stable, so equal sizes keep the order of the snapshot.
        .sort((a, b) => b.length - a.length)
        .map((nodeIds) =>
          Object.freeze({ id: nodeIds[0], nodeIds: Object.freeze(nodeIds) })
        )
    ),
    modularity: best && best.score,
    status: budget.left > 0 || best === null ? 'converged' : 'edges',
    edgeVisits: maxEdgeVisits - Math.max(0, budget.left),
    seed,
    graphVersion: graph.version
  })
}

/**
 * The group of each node, for edges given as pairs of positions. Tries one
 * visiting order. Nodes without an edge stay on their own.
 */
export function* findGroups(
  size: number,
  ends: readonly number[]
): Work<Int32Array> {
  if (ends.length === 0) return numbered(size)
  const base = createLevel(size, ends)
  yield
  const { groups } = yield* climb(
    {
      base,
      total: ends.length,
      resolution: 1,
      random: createSeededRandom(0),
      budget: { left: 5e7 }
    },
    numbered(size),
    1e-10
  )
  return groups
}

function numbered(size: number): Int32Array {
  const numbers = new Int32Array(size)
  for (let i = 0; i < size; i += 1) numbers[i] = i
  return numbers
}

/**
 * Where two good groupings agree, they are mostly right. So each further try
 * keeps those parts together and only decides again about the rest. That finds
 * better groups in less time than starting over and keeping the best.
 */
function* findBest(search: Search, maxEdgeVisits: number): Work<Grouping> {
  const { base, budget } = search
  const single = numbered(base.strength.length)
  let best = yield* climb(search, single, LEAST_GAIN)
  const keep = (found: Grouping) => {
    if (found.score > best.score + 1e-10) best = found
  }
  for (let tries = 0; tries < MAX_TRIES; tries += 1) {
    const used = maxEdgeVisits - budget.left
    // A try can cost more than the first search. Without room for it, stop here.
    if (budget.left <= 2 * used || (tries > 0 && used > MORE_TRIES_BELOW)) break
    const other = yield* improve(search, single)
    const parts = findCommonParts(best.groups, other.groups)
    keep(other)
    yield
    const small = yield* mergeGroups(base, parts.groups, parts.count)
    const joined = yield* improve(
      { ...search, base: small },
      numbered(parts.count)
    )
    keep(yield* improve(search, follow(parts.groups, joined.groups)))
  }
  return best
}

/** The group of each node after its group went into another one. */
function follow(groups: Int32Array, next: Int32Array): Int32Array {
  const result = new Int32Array(groups.length)
  for (let node = 0; node < groups.length; node += 1)
    result[node] = next[groups[node]]
  return result
}

/** Puts nodes together that share a group in both groupings. */
function findCommonParts(
  a: Int32Array,
  b: Int32Array
): { groups: Int32Array; count: number } {
  const size = a.length
  const { first, members } = listMembers(a, size)
  const groups = new Int32Array(size)
  const parts = new Int32Array(size).fill(-1)
  let count = 0
  for (let group = 0; group < size; group += 1) {
    const before = count
    for (let i = first[group]; i < first[group + 1]; i += 1) {
      const node = members[i]
      // A smaller number is left from an earlier group.
      if (parts[b[node]] < before) parts[b[node]] = count++
      groups[node] = parts[b[node]]
    }
  }
  return { groups, count }
}

/** Group `i` owns the members from `first[i]` up to `first[i + 1]`. */
function listMembers(
  groups: Int32Array,
  count: number
): { first: Int32Array; members: Int32Array } {
  const first = new Int32Array(count + 1)
  for (let i = 0; i < groups.length; i += 1) first[groups[i] + 1] += 1
  for (let i = 0; i < count; i += 1) first[i + 1] += first[i]
  const cursor = first.slice(0, count)
  const members = new Int32Array(groups.length)
  for (let i = 0; i < groups.length; i += 1) members[cursor[groups[i]]++] = i
  return { first, members }
}

/**
 * Improves the grouping until a round gains too little. Every round goes back to
 * the single nodes, so that a node can leave a group that was merged too early.
 */
function* climb(
  search: Search,
  start: Int32Array,
  leastGain: number
): Work<Grouping> {
  let best = yield* improve(search, start)
  for (let round = 1; round < MAX_ROUNDS; round += 1) {
    if (search.budget.left <= 0) break
    const next = yield* improve(search, best.groups, best)
    const gain = next.score - best.score
    if (gain > 0) best = next
    if (gain < leastGain) break
  }
  return best
}

function readGraph<N, E>(
  graph: GraphSnapshot<N, E>,
  weight: ((edge: GraphEdge<E>) => number) | undefined
): Level {
  const topology = readTopology(graph)
  const { size, sources, targets: edgeTargets } = topology
  const { offsets, targets, edges } = topology.arcs('both')
  const values = new Float64Array(sources.length)
  let largest = 0
  for (let edge = 0; edge < values.length; edge += 1) {
    const value = weight ? weight(graph.edges[edge]) : 1
    if (!Number.isFinite(value) || value < 0) invalid('weight')
    // A loop connects nothing, whatever its weight is.
    if (sources[edge] === edgeTargets[edge]) continue
    values[edge] = value
    if (value > largest) largest = value
  }
  const weights = new Float64Array(targets.length)
  const strength = new Float64Array(size)
  for (let node = 0; node < size; node += 1) {
    let sum = 0
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
      // Only ratios count. Scaling keeps sums of huge weights finite.
      const value = values[edges[i]] === 0 ? 0 : values[edges[i]] / largest
      weights[i] = value
      sum += value
    }
    strength[node] = sum
  }
  return { offsets, targets, weights, strength }
}

/** Edges of weight 1, given as pairs of positions. */
function createLevel(size: number, ends: readonly number[]): Level {
  const strength = new Float64Array(size)
  for (const node of ends) strength[node] += 1
  const offsets = new Int32Array(size + 1)
  for (let node = 0; node < size; node += 1)
    offsets[node + 1] = offsets[node] + strength[node]
  const cursor = offsets.slice(0, size)
  const targets = new Int32Array(ends.length)
  for (let i = 0; i < ends.length; i += 2) {
    targets[cursor[ends[i]]++] = ends[i + 1]
    targets[cursor[ends[i + 1]]++] = ends[i]
  }
  const weights = new Float64Array(ends.length).fill(1)
  return { offsets, targets, weights, strength }
}

/** Moves nodes, then whole groups, then groups of groups, until nothing gains. */
function* improve(
  search: Search,
  start: Int32Array,
  known?: Grouping
): Work<Grouping> {
  const { base, budget } = search
  let level = base
  let groups: Int32Array = start.slice()
  let result = groups
  for (;;) {
    const moves = startMoves(level, groups, search)
    while (moves.length > 0 && budget.left > 0) {
      moveNodes(moves, budget)
      yield
    }
    // Nodes that stay in finished groups leave nothing to do for the groups.
    if (known && level === base && !moves.changed && budget.left > 0)
      return known
    const count = splitIntoConnected(level, groups)
    yield
    result = result === groups ? groups.slice() : follow(result, groups)
    if (budget.left <= 0)
      return { groups: result, score: modularityOf(search, result) }
    if (count === groups.length) break
    level = yield* mergeGroups(level, groups, count)
    groups = numbered(count)
  }
  return { groups: result, score: scoreOf(level, search) }
}

/** The modularity when every node of the level is a group of its own. */
function scoreOf(
  { weights, strength }: Level,
  { total, resolution }: Search
): number {
  let outside = 0
  for (let i = 0; i < weights.length; i += 1) outside += weights[i]
  let expected = 0
  for (let group = 0; group < strength.length; group += 1)
    expected += (strength[group] / total) ** 2
  return (total - outside) / total - resolution * expected
}

/** Nodes in the ring buffer `queue` wait, because their surroundings changed. */
interface Moves {
  readonly level: Level
  readonly groups: Int32Array
  readonly groupStrength: Float64Array
  readonly scale: number
  readonly queue: Int32Array
  readonly waiting: Uint8Array
  /** Weight from the current node to each group. Zero between two nodes. */
  readonly links: Float64Array
  readonly near: Int32Array
  head: number
  length: number
  changed: boolean
}

function startMoves(
  level: Level,
  groups: Int32Array,
  { total, resolution, random }: Search
): Moves {
  const size = groups.length
  const groupStrength = new Float64Array(size)
  for (let node = 0; node < size; node += 1)
    groupStrength[groups[node]] += level.strength[node]
  const queue = numbered(size)
  for (let i = size - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const node = queue[i]
    queue[i] = queue[j]
    queue[j] = node
  }
  return {
    level,
    groups,
    groupStrength,
    scale: resolution / total,
    queue,
    waiting: new Uint8Array(size).fill(1),
    links: new Float64Array(size),
    near: new Int32Array(size),
    head: 0,
    length: size,
    changed: false
  }
}

/** One slice of work. Not a generator, because engines run those much slower. */
function moveNodes(moves: Moves, budget: { left: number }): void {
  const { groups, groupStrength, scale, queue, waiting, links, near } = moves
  const { offsets, targets, weights, strength } = moves.level
  const size = groups.length
  let { head, length } = moves
  let left = budget.left
  for (let step = 0; step < STEPS_IN_ONE_GO && length > 0; step += 1) {
    const node = queue[head]
    head = head + 1 === size ? 0 : head + 1
    length -= 1
    waiting[node] = 0
    const from = offsets[node]
    const to = offsets[node + 1]
    left -= to - from
    if (left <= 0) break

    let count = 0
    for (let i = from; i < to; i += 1) {
      const weight = weights[i]
      if (weight === 0) continue
      const group = groups[targets[i]]
      if (links[group] === 0) near[count++] = group
      links[group] += weight
    }
    const own = groups[node]
    const pull = scale * strength[node]
    let best = own
    // The margin stops moves that only rounding makes look better.
    let bestGain =
      links[own] -
      pull * (groupStrength[own] - strength[node]) +
      1e-12 * strength[node]
    for (let i = 0; i < count; i += 1) {
      const group = near[i]
      const gain = links[group] - pull * groupStrength[group]
      links[group] = 0
      if (gain > bestGain && group !== own) {
        best = group
        bestGain = gain
      }
    }
    if (best === own) continue
    groupStrength[own] -= strength[node]
    groupStrength[best] += strength[node]
    groups[node] = best
    moves.changed = true
    for (let i = from; i < to; i += 1) {
      const neighbor = targets[i]
      if (waiting[neighbor] === 1 || groups[neighbor] === best) continue
      waiting[neighbor] = 1
      const end = head + length
      queue[end < size ? end : end - size] = neighbor
      length += 1
    }
  }
  moves.head = head
  moves.length = length
  budget.left = left
}

/**
 * A node that leaves can cut its old group in two. Splitting such groups never
 * lowers the modularity. Renumbers the groups from zero and returns their count.
 */
function splitIntoConnected(
  { offsets, targets, weights }: Level,
  groups: Int32Array
): number {
  const next = new Int32Array(groups.length).fill(-1)
  const stack = new Int32Array(groups.length)
  let count = 0
  for (let start = 0; start < groups.length; start += 1) {
    if (next[start] !== -1) continue
    const group = groups[start]
    next[start] = count
    stack[0] = start
    for (let waiting = 1; waiting > 0;) {
      const node = stack[--waiting]
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const target = targets[i]
        if (next[target] !== -1 || groups[target] !== group || weights[i] === 0)
          continue
        next[target] = count
        stack[waiting++] = target
      }
    }
    count += 1
  }
  groups.set(next)
  return count
}

interface Merge {
  readonly first: Int32Array
  readonly members: Int32Array
  readonly offsets: Int32Array
  readonly targets: Int32Array
  readonly weights: Float64Array
  /** Where the edge to each group was written last. */
  readonly slots: Int32Array
}

/** Every group becomes one node, and the edges between two groups one edge. */
function* mergeGroups(
  level: Level,
  groups: Int32Array,
  count: number
): Work<Level> {
  const strength = new Float64Array(count)
  for (let node = 0; node < groups.length; node += 1)
    strength[groups[node]] += level.strength[node]
  const merge: Merge = {
    ...listMembers(groups, count),
    offsets: new Int32Array(count + 1),
    targets: new Int32Array(level.targets.length),
    weights: new Float64Array(level.targets.length),
    slots: new Int32Array(count).fill(-1)
  }
  for (let from = 0; from < count; from += STEPS_IN_ONE_GO) {
    mergeRows(
      level,
      groups,
      merge,
      from,
      Math.min(count, from + STEPS_IN_ONE_GO)
    )
    yield
  }
  const end = merge.offsets[count]
  return {
    offsets: merge.offsets,
    targets: merge.targets.subarray(0, end),
    weights: merge.weights.subarray(0, end),
    strength
  }
}

function mergeRows(
  { offsets, targets, weights }: Level,
  groups: Int32Array,
  merge: Merge,
  from: number,
  to: number
): void {
  const { first, members, slots } = merge
  let end = merge.offsets[from]
  for (let group = from; group < to; group += 1) {
    const start = end
    for (let member = first[group]; member < first[group + 1]; member += 1) {
      const node = members[member]
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const other = groups[targets[i]]
        if (other === group || weights[i] === 0) continue
        const slot = slots[other]
        if (slot >= start) merge.weights[slot] += weights[i]
        else {
          slots[other] = end
          merge.targets[end] = other
          merge.weights[end++] = weights[i]
        }
      }
    }
    merge.offsets[group + 1] = end
  }
}

function modularityOf(
  { base, total, resolution }: Search,
  groups: Int32Array
): number {
  const { offsets, targets, weights, strength } = base
  const groupStrength = new Float64Array(groups.length)
  let inside = 0
  for (let node = 0; node < groups.length; node += 1) {
    groupStrength[groups[node]] += strength[node]
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1)
      if (groups[targets[i]] === groups[node]) inside += weights[i]
  }
  let expected = 0
  for (let group = 0; group < groups.length; group += 1)
    expected += (groupStrength[group] / total) ** 2
  return inside / total - resolution * expected
}
