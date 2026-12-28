import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { Community } from './ranking.js'
import { readTopology } from './topology.js'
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

const MAX_ROUNDS = 10
/**
 * Small graphs are cheap, so more visiting orders are tried and the best is kept.
 * In large ones, that takes many times as long and hardly finds better groups.
 */
const MAX_STARTS = 10
const MORE_STARTS_BELOW = 200_000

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
  if (options?.projection !== 'undirected') invalid('projection')
  const { weight, resolution = 1, seed = 0, maxEdgeVisits = 5e7 } = options
  if (weight !== undefined && typeof weight !== 'function') invalid('weight')
  if (!Number.isFinite(resolution) || resolution <= 0) invalid('resolution')
  if (!isSeed(seed)) invalid('seed')
  if (!Number.isSafeInteger(maxEdgeVisits) || maxEdgeVisits < 0)
    invalid('maxEdgeVisits')

  const base = readGraph(graph, weight)
  const total = base.strength.reduce((sum, value) => sum + value, 0)
  const random = createSeededRandom(seed)
  const budget = { left: maxEdgeVisits }
  const single = Int32Array.from(graph.nodes, (_, index) => index)
  let groups: Int32Array = single
  let score = total > 0 ? modularityOf(base, single, total, resolution) : null

  for (let start = 0; score !== null && start < MAX_STARTS; start += 1) {
    const found = runAtOnce(
      climb(base, single, total, resolution, random, budget)
    )
    if (found.score > score + 1e-10) {
      groups = found.groups
      score = found.score
    }
    if (budget.left <= 0 || maxEdgeVisits - budget.left > MORE_STARTS_BELOW)
      break
  }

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
    modularity: score,
    status: budget.left > 0 || score === null ? 'converged' : 'edges',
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
  const single = Int32Array.from({ length: size }, (_, index) => index)
  if (ends.length === 0) return single
  const values = new Array<number>(ends.length / 2).fill(1)
  const base = createLevel(size, ends, values, null)
  const budget = { left: 5e7 }
  const random = createSeededRandom(0)
  yield
  const { groups } = yield* climb(base, single, ends.length, 1, random, budget)
  return groups
}

/**
 * Improves the grouping until a round gains nothing. Every round goes back to
 * the single nodes, so that a node can leave a group that was merged too early.
 */
function* climb(
  base: Level,
  start: Int32Array,
  total: number,
  resolution: number,
  random: () => number,
  budget: { left: number }
): Work<{ groups: Int32Array; score: number }> {
  let groups = start
  let score = -Infinity
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const next = yield* improve(base, groups, total, resolution, random, budget)
    yield
    const nextScore = modularityOf(base, next, total, resolution)
    yield
    if (nextScore <= score + 1e-10) break
    groups = next
    score = nextScore
    if (budget.left <= 0) break
  }
  return { groups, score }
}

function readGraph<N, E>(
  graph: GraphSnapshot<N, E>,
  weight: ((edge: GraphEdge<E>) => number) | undefined
): Level {
  const { sources, targets } = readTopology(graph)
  const ends: number[] = []
  const values: number[] = []
  let largest = 0
  for (let edge = 0; edge < sources.length; edge += 1) {
    const value = weight ? weight(graph.edges[edge]) : 1
    if (!Number.isFinite(value) || value < 0) invalid('weight')
    const source = sources[edge]
    const target = targets[edge]
    if (source === -1 || source === target) continue
    ends.push(source, target)
    values.push(value)
    largest = Math.max(largest, value)
  }
  // Only ratios count. Scaling keeps sums of huge weights finite.
  if (largest > 0)
    for (let i = 0; i < values.length; i += 1) values[i] /= largest
  return createLevel(graph.nodes.length, ends, values, null)
}

function createLevel(
  size: number,
  ends: readonly number[],
  values: readonly number[],
  strength: Float64Array | null
): Level {
  const offsets = new Int32Array(size + 1)
  for (const node of ends) offsets[node + 1] += 1
  for (let node = 0; node < size; node += 1) offsets[node + 1] += offsets[node]
  const cursor = offsets.slice(0, size)
  const targets = new Int32Array(ends.length)
  const weights = new Float64Array(ends.length)
  const sums = strength ?? new Float64Array(size)
  for (let i = 0; i < values.length; i += 1) {
    const source = ends[2 * i]
    const target = ends[2 * i + 1]
    const value = values[i]
    targets[cursor[source]] = target
    weights[cursor[source]++] = value
    targets[cursor[target]] = source
    weights[cursor[target]++] = value
    if (!strength) {
      sums[source] += value
      sums[target] += value
    }
  }
  return { offsets, targets, weights, strength: sums }
}

/** Moves nodes, then whole groups, then groups of groups, until nothing gains. */
function* improve(
  base: Level,
  start: Int32Array,
  total: number,
  resolution: number,
  random: () => number,
  budget: { left: number }
): Work<Int32Array<ArrayBuffer>> {
  let level = base
  let groups = start.slice()
  let result: Int32Array<ArrayBuffer> | null = null
  for (;;) {
    yield* moveNodes(level, groups, total, resolution, random, budget)
    yield
    const count = splitIntoConnected(level, groups)
    yield
    result = result
      ? result.map((node) => groups[node])
      : (groups.slice() as Int32Array<ArrayBuffer>)
    if (count === groups.length || budget.left <= 0) return result
    yield
    level = yield* mergeGroups(level, groups, count)
    groups = Int32Array.from({ length: count }, (_, index) => index)
  }
}

function* moveNodes(
  { offsets, targets, weights, strength }: Level,
  groups: Int32Array,
  total: number,
  resolution: number,
  random: () => number,
  budget: { left: number }
): Work {
  const size = groups.length
  const groupStrength = new Float64Array(size)
  for (let node = 0; node < size; node += 1)
    groupStrength[groups[node]] += strength[node]

  // A ring buffer of the nodes whose surroundings changed.
  const queue = Int32Array.from({ length: size }, (_, index) => index)
  for (let i = size - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const node = queue[i]
    queue[i] = queue[j]
    queue[j] = node
  }
  const waiting = new Uint8Array(size).fill(1)
  const links = new Float64Array(size)
  const near: number[] = []
  let head = 0
  let length = size
  for (let step = 0; length > 0; step += 1) {
    if (step % STEPS_IN_ONE_GO === 0) yield
    const node = queue[head]
    head = (head + 1) % size
    length -= 1
    waiting[node] = 0
    const from = offsets[node]
    const to = offsets[node + 1]
    if (from === to) continue
    budget.left -= to - from
    if (budget.left <= 0) return

    near.length = 0
    for (let i = from; i < to; i += 1) {
      const group = groups[targets[i]]
      if (links[group] === 0 && weights[i] > 0) near.push(group)
      links[group] += weights[i]
    }
    const own = groups[node]
    const pull = (resolution * strength[node]) / total
    groupStrength[own] -= strength[node]
    let best = own
    // The margin stops moves that only rounding makes look better.
    let bestGain =
      links[own] - pull * groupStrength[own] + 1e-12 * strength[node]
    for (const group of near) {
      const gain = links[group] - pull * groupStrength[group]
      if (gain > bestGain) {
        best = group
        bestGain = gain
      }
    }
    for (const group of near) links[group] = 0
    groupStrength[best] += strength[node]
    if (best === own) continue
    groups[node] = best
    for (let i = from; i < to; i += 1) {
      const neighbor = targets[i]
      if (waiting[neighbor] || groups[neighbor] === best) continue
      waiting[neighbor] = 1
      queue[(head + length) % size] = neighbor
      length += 1
    }
  }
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
  const stack: number[] = []
  let count = 0
  for (let start = 0; start < groups.length; start += 1) {
    if (next[start] !== -1) continue
    next[start] = count
    stack.push(start)
    while (stack.length > 0) {
      const node = stack.pop()!
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const target = targets[i]
        if (
          next[target] === -1 &&
          weights[i] > 0 &&
          groups[target] === groups[start]
        ) {
          next[target] = count
          stack.push(target)
        }
      }
    }
    count += 1
  }
  groups.set(next)
  return count
}

function* mergeGroups(
  level: Level,
  groups: Int32Array,
  count: number
): Work<Level> {
  const { offsets, targets, weights } = level
  const strength = new Float64Array(count)
  const members: number[][] = Array.from({ length: count }, () => [])
  for (let node = 0; node < groups.length; node += 1) {
    strength[groups[node]] += level.strength[node]
    members[groups[node]].push(node)
  }
  const ends: number[] = []
  const values: number[] = []
  const links = new Float64Array(count)
  const near: number[] = []
  for (let group = 0; group < count; group += 1) {
    if (group % STEPS_IN_ONE_GO === 0) yield
    near.length = 0
    for (const node of members[group])
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const other = groups[targets[i]]
        // Each pair of groups is seen from both sides. Keep one.
        if (other <= group || weights[i] === 0) continue
        if (links[other] === 0) near.push(other)
        links[other] += weights[i]
      }
    for (const other of near) {
      ends.push(group, other)
      values.push(links[other])
      links[other] = 0
    }
  }
  yield
  return createLevel(count, ends, values, strength)
}

function modularityOf(
  { offsets, targets, weights, strength }: Level,
  groups: Int32Array,
  total: number,
  resolution: number
): number {
  const groupStrength = new Float64Array(groups.length)
  let inside = 0
  for (let node = 0; node < groups.length; node += 1) {
    groupStrength[groups[node]] += strength[node]
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1)
      if (groups[targets[i]] === groups[node]) inside += weights[i]
  }
  let expected = 0
  for (const value of groupStrength) expected += (value / total) ** 2
  return inside / total - resolution * expected
}
