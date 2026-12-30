import type { graphlib } from '@dagrejs/dagre'

import {
  findGroupOrder,
  findOrder,
  type Layers
} from './hierarchical-crossings.js'
import type { OrderTree } from './hierarchical-group-order.js'
import {
  keepPairs,
  neighbors,
  withoutContradictions,
  type RulePair
} from './hierarchical-rules.js'
import { isDue, type Work } from './slices.js'

/**
 * Up to so many nodes and bends, open groups take part in the search. In larger
 * graphs, they are put in order after their nodes. That is quicker and keeps
 * the picture lower, but edges run through foreign groups.
 */
const MAX_GROUPED = 15_000
/** Edge visits that the search may take. This bounds its time on any device. */
const MAX_WORK = 300_000
/** Different starts, apart from the order of the input. */
const MAX_STARTS = 8
/** Passes over all ranks without a better order before a start gives up. */
const PATIENCE = 4
const MAX_SWEEPS = 24
/** Enough for a tree and other graphs that need no crossings. */
const FIRST_SWEEPS = 2

/** Open groups may take several searches, with other ranks for each. */
export interface GroupSearchStep {
  /** Whether each node has its `order` from the search before. */
  readonly isNext: boolean
  /** Whether another search can follow if edges run through groups. */
  readonly isDraft: boolean
}

/** What the order of a rank depends on besides crossings. */
export interface OrderRules {
  /** Nodes that keep this order wherever they share a rank. */
  readonly order: readonly (readonly string[])[]
  /** Edges inside a rank. Their ends stay close to each other. */
  readonly level: readonly RulePair<string>[]
}

type Link = readonly [other: number, weight: number]

interface Candidate {
  readonly ranks: readonly (readonly number[])[]
  readonly crossings: number
}

/**
 * Orders the nodes of every rank so that few edges cross. It starts from the
 * order of the input, so siblings keep it unless another order has fewer
 * crossings. More starts follow while the work allows it. The same graph always
 * gets the same order.
 *
 * `inputIndex` tells the place of a node in the input. Dagre adds nodes of its
 * own where an edge passes a rank. They take the place of the edge's target.
 *
 * `previousPlace` tells where a node was in the last picture. Such nodes keep
 * their order in a rank, even when another order has fewer crossings.
 *
 * An order in `rules` wins over both.
 *
 * With `isPinned`, only those nodes keep their order, also against the rules.
 * For all others, `previousPlace` is just where the search starts.
 *
 * With `tree`, open groups take part in the search, unless there are rules or
 * known places, or the graph is large. Returns whether they did. `order` then
 * is one order for the nodes of all ranks.
 */
export function* orderRanks(
  graph: graphlib.Graph,
  inputIndex: (key: string) => number | undefined,
  previousPlace?: (key: string) => number | undefined,
  rules?: OrderRules,
  isPinned?: (key: string) => boolean,
  tree?: OrderTree,
  groupSearch?: GroupSearchStep
): Work<boolean> {
  const keys: readonly string[] = graph.nodes()
  const indexes = new Map(keys.map((key, index) => [key, index]))
  const count = keys.length
  const rankOf = new Int32Array(count)
  const wanted = new Float64Array(count)
  /** Nodes from the last picture, which never pass each other. */
  const kept = new Uint8Array(count)
  let rankCount = 0
  keys.forEach((key, index) => {
    const node = graph.node(key)
    rankOf[index] = node.rank
    rankCount = Math.max(rankCount, node.rank + 1)
    // An edge that Dagre turned around belongs to its real target all the same.
    const edge = node.edgeObj as
      { readonly v: string; readonly w: string } | undefined
    const own = inputIndex(key)
    const target = edge && inputIndex(edge.w)
    wanted[index] = own ?? target ?? count + index
  })
  if (isDue()) yield
  const above: Link[][] = keys.map(() => [])
  const below: Link[][] = keys.map(() => [])
  const edges: [number, number, number][] = []
  for (const edge of graph.edges()) {
    const from = indexes.get(edge.v)!
    const to = indexes.get(edge.w)!
    const { weight }: { weight: number } = graph.edge(edge)
    below[from].push([to, weight])
    above[to].push([from, weight])
    edges.push([from, to, weight])
  }

  if (isDue()) yield
  /** Neighbors on the same rank. */
  const beside: number[][] | undefined =
    rules && rules.level.length > 0 ? keys.map(() => []) : undefined
  for (const [from, to] of rules?.level ?? []) {
    beside![indexes.get(from)!].push(indexes.get(to)!)
    beside![indexes.get(to)!].push(indexes.get(from)!)
  }
  /** Pairs that must keep their order, by rank. */
  const pairs = Array.from({ length: rankCount }, (): RulePair<number>[] => [])
  for (const list of rules?.order ?? []) {
    const byRank = new Map<number, number[]>()
    for (const key of list) {
      const node = indexes.get(key)
      if (node === undefined) continue
      const nodes = byRank.get(rankOf[node]) ?? []
      byRank.set(rankOf[node], nodes)
      nodes.push(node)
    }
    for (const [rank, nodes] of byRank) pairs[rank].push(...neighbors(nodes))
  }
  const fixed = new Set(pairs.flat().map(([a, b]) => a * count + b))

  if (isDue()) yield
  const place = new Int32Array(count)
  /** The middle of the neighbors on one side, or NaN without any. */
  const middle = new Float64Array(count)
  const inputOrder = Array.from({ length: count }, (_, index) => index).sort(
    (a, b) => wanted[a] - wanted[b] || a - b
  )
  for (const links of below) links.sort(([a], [b]) => wanted[a] - wanted[b])
  if (isDue()) yield
  let work = 0
  let random = 1
  if (previousPlace !== undefined) {
    const places = guessPlaces(graph, previousPlace)
    keys.forEach((key, index) => {
      if (isPinned?.(key) ?? previousPlace(key) !== undefined) kept[index] = 1
    })
    const ranks = Array.from({ length: rankCount }, (): number[] => [])
    for (const node of inputOrder) ranks[rankOf[node]].push(node)
    ranks.forEach((rank, at) => {
      rank.sort((a, b) => byPlace(places.get(keys[a])!, places.get(keys[b])!))
      if (pairs[at].length === 0) return
      if (isPinned)
        pairs[at] = withoutContradictions([
          ...neighbors(rank.filter((node) => kept[node])),
          ...pairs[at]
        ])
      keepRules(rank)
      // From now on, the rules also have to respect the known order.
      pairs[at].push(...neighbors(rank.filter((node) => kept[node])))
    })
    write(yield* settle(yield* improve(ranks, false)))
    return false
  }
  const isFree = beside === undefined && fixed.size === 0
  const layers = (): Layers => ({
    count,
    rankCount,
    rankOf,
    isPlace: keys.map((key) => graph.node(key).edgeObj !== undefined),
    edges,
    wanted
  })
  const { isNext = false, isDraft = false } = groupSearch ?? {}
  if (isFree && tree && (isNext || count <= MAX_GROUPED)) {
    const known = isNext ? keys.map((key) => graph.node(key).order) : undefined
    const found = yield* findGroupOrder(layers(), tree, { known, isDraft })
    if (isDue()) yield
    const ranks = Array.from({ length: rankCount }, (): number[] => [])
    for (const node of [...inputOrder].sort((a, b) => found[a] - found[b]))
      ranks[rankOf[node]].push(node)
    const turned = ranks.map((rank) => [...rank].reverse())
    const side = countTurned(turned) < countTurned(ranks) ? -1 : 1
    keys.forEach((key, index) => (graph.node(key).order = side * found[index]))
    return true
  }
  const first = firstOrder(inputOrder)
  if (isDue()) yield
  let best = yield* improve(first, false, isFree ? FIRST_SWEEPS : MAX_SWEEPS)
  if (isFree && best.crossings > 0) {
    const ranks = yield* findOrder(layers())
    if (isDue()) yield
    remember(ranks)
    const crossings = countCrossings(ranks)
    if (isDue()) yield
    if (crossings < best.crossings) best = { ranks, crossings }
  } else
    // `findOrder` knows no rules, so more starts have to do.
    for (let start = 1; start <= MAX_STARTS; start++) {
      // One more start costs about as much as the ones so far.
      if (best.crossings === 0 || work + work / start > MAX_WORK) break
      const found = yield* improve(
        firstOrder(shuffle(inputOrder)),
        start % 2 === 1
      )
      if (found.crossings < best.crossings) best = found
    }
  const mirrored = {
    ...best,
    ranks: best.ranks.map((rank) => {
      const turned = [...rank].reverse()
      keepRules(turned)
      return turned
    })
  }
  const candidates = [best]
  if (fixed.size === 0 || countCrossings(mirrored.ranks) <= best.crossings)
    candidates.push(mirrored)
  let chosen: readonly (readonly number[])[] = []
  let fewest = Infinity
  for (const candidate of candidates) {
    if (isDue()) yield
    const settled = yield* settle(candidate)
    if (isDue()) yield
    const turned = countTurned(settled)
    if (turned >= fewest) continue
    fewest = turned
    chosen = settled
  }
  write(chosen)
  return false

  function write(ranks: readonly (readonly number[])[]): void {
    for (const rank of ranks)
      rank.forEach((node, at) => {
        graph.node(keys[node]).order = at
      })
  }

  /** Puts the nodes of one rank into an order that the rules allow. */
  function keepRules(rank: number[]): void {
    if (rank.length < 2) return
    const own = pairs[rankOf[rank[0]]]
    if (own.length > 0) rank.splice(0, rank.length, ...keepPairs(rank, own))
  }

  /** Follows the edges down from each node, so that families stay together. */
  function firstOrder(order: readonly number[]): number[][] {
    const ranks = Array.from({ length: rankCount }, (): number[] => [])
    const seen = new Uint8Array(count)
    const open = [...order].sort((a, b) => rankOf[b] - rankOf[a]).reverse()
    const position = new Int32Array(count)
    order.forEach((node, at) => (position[node] = at))
    open.sort((a, b) => rankOf[a] - rankOf[b] || position[a] - position[b])
    for (const first of open) {
      const stack = [first]
      while (stack.length > 0) {
        const node = stack.pop()!
        if (seen[node]) continue
        seen[node] = 1
        ranks[rankOf[node]].push(node)
        const next = below[node].map(([other]) => other)
        next.sort((a, b) => position[b] - position[a])
        stack.push(...next, ...(beside?.[node] ?? []))
      }
    }
    ranks.forEach(keepRules)
    return ranks
  }

  /** Sorts ranks by their neighbors, down and up, until nothing gets better. */
  function* improve(
    ranks: number[][],
    reverseTies: boolean,
    maxSweeps = MAX_SWEEPS
  ): Work<Candidate> {
    remember(ranks)
    let crossings = countCrossings(ranks)
    if (isDue()) yield
    let found: Candidate = { ranks: ranks.map((rank) => [...rank]), crossings }
    let idle = 0
    for (
      let sweep = 0;
      sweep < maxSweeps && idle < PATIENCE && found.crossings > 0;
      sweep++
    ) {
      const down = sweep % 2 === 0
      const links = down ? above : below
      for (let step = 1; step < rankCount; step++) {
        if (isDue()) yield
        const rank = ranks[down ? step : rankCount - 1 - step]
        sortByNeighbors(rank, links, reverseTies && sweep % 4 >= 2)
      }
      for (const rank of ranks) yield* exchange(rank)
      if (isDue()) yield
      crossings = countCrossings(ranks)
      if (crossings < found.crossings) {
        found = { ranks: ranks.map((rank) => [...rank]), crossings }
        idle = 0
      } else idle++
    }
    return found
  }

  function remember(ranks: readonly (readonly number[])[]): void {
    for (const rank of ranks) rank.forEach((node, at) => (place[node] = at))
  }

  /** Nodes without a neighbor on this side stay where they are. */
  function sortByNeighbors(
    rank: number[],
    links: readonly (readonly Link[])[],
    reverseTies: boolean
  ): void {
    sortByMiddle(rank, links, reverseTies)
    if (fixed.size === 0) return
    keepRules(rank)
    rank.forEach((node, at) => (place[node] = at))
  }

  function sortByMiddle(
    rank: number[],
    links: readonly (readonly Link[])[],
    reverseTies: boolean
  ): void {
    for (const node of rank) {
      let sum = 0
      let total = 0
      for (const [other, weight] of links[node]) {
        sum += place[other] * weight
        total += weight
      }
      work += links[node].length
      middle[node] = sum / total
    }
    // A node that only has neighbors in its rank goes where they go.
    if (beside !== undefined)
      for (const node of rank) {
        if (links[node].length > 0) continue
        const known = beside[node].filter((other) => links[other].length > 0)
        if (known.length > 0)
          middle[node] = mean(known.map((other) => middle[other]))
      }
    if (previousPlace !== undefined) {
      sortAroundKept(rank)
      return
    }
    const sorted = rank.filter(hasMiddle)
    sorted.sort(
      (a, b) =>
        middle[a] - middle[b] ||
        (reverseTies ? place[b] - place[a] : place[a] - place[b])
    )
    let next = 0
    rank.forEach((node, at) => {
      if (hasMiddle(node)) rank[at] = sorted[next++]
    })
    rank.forEach((node, at) => (place[node] = at))
  }

  function hasMiddle(node: number): boolean {
    return !Number.isNaN(middle[node])
  }

  /**
   * Sorts a rank by the middle of the neighbors. Kept nodes in the wrong order
   * share one middle instead, which moves the other nodes around them the least.
   */
  function sortAroundKept(rank: number[]): void {
    const first = rank.find(hasMiddle)
    if (first === undefined) return
    let last = middle[first]
    for (const node of rank) {
      if (hasMiddle(node)) last = middle[node]
      middle[node] = last
    }
    const blocks: { nodes: number[]; sum: number }[] = []
    const average = ({ nodes, sum }: (typeof blocks)[number]) =>
      sum / nodes.length
    for (const node of rank) {
      if (!kept[node]) continue
      let block = { nodes: [node], sum: middle[node] }
      while (
        blocks.length > 0 &&
        average(blocks[blocks.length - 1]) > average(block)
      ) {
        const before = blocks.pop()!
        block = {
          nodes: [...before.nodes, ...block.nodes],
          sum: before.sum + block.sum
        }
      }
      blocks.push(block)
    }
    for (const block of blocks)
      for (const node of block.nodes) middle[node] = average(block)
    rank.sort((a, b) => middle[a] - middle[b] || place[a] - place[b])
    rank.forEach((node, at) => (place[node] = at))
  }

  /** Swaps neighbors in a rank as long as that removes crossings. */
  function* exchange(rank: number[], tieByInput = false): Work {
    for (const node of rank) {
      sortLinks(above[node])
      sortLinks(below[node])
    }
    // Without edges in the rank, two neighbors that stay need no second look.
    const isKnown = new Uint8Array(rank.length)
    let improved = true
    for (let round = 0; improved && round < rank.length; round++) {
      if (isDue()) yield
      improved = false
      for (let at = 1; at < rank.length; at++) {
        const left = rank[at - 1]
        const right = rank[at]
        if (
          isKnown[at] ||
          (kept[left] && kept[right]) ||
          fixed.has(left * count + right)
        )
          continue
        const gain =
          swapGain(above[left], above[right], place) +
          swapGain(below[left], below[right], place)
        work += above[left].length + above[right].length
        work += below[left].length + below[right].length
        const closer = beside && gain === 0 ? besideGain(left, right) : 0
        if (
          gain > 0 ||
          closer > 0 ||
          (tieByInput &&
            gain === 0 &&
            closer === 0 &&
            wanted[left] > wanted[right])
        ) {
          rank[at - 1] = right
          rank[at] = left
          if (beside !== undefined) {
            place[right] = at - 1
            place[left] = at
          }
          improved = true
          isKnown[at - 1] = isKnown[at] = 0
          if (at + 1 < rank.length) isKnown[at + 1] = 0
        } else if (beside === undefined) isKnown[at] = 1
      }
    }
    rank.forEach((node, at) => (place[node] = at))
  }

  /** How much shorter the edges inside the rank get when two nodes swap. */
  function besideGain(left: number, right: number): number {
    let gain = 0
    for (const other of beside![left])
      if (other !== right) gain += place[other] > place[left] ? 1 : -1
    for (const other of beside![right])
      if (other !== left) gain += place[other] < place[right] ? 1 : -1
    return gain
  }

  /** By place. The lists are short and mostly in order already. */
  function sortLinks(links: Link[]): void {
    for (let at = 1; at < links.length; at++) {
      const link = links[at]
      let to = at
      for (; to > 0 && place[links[to - 1][0]] > place[link[0]]; to--)
        links[to] = links[to - 1]
      links[to] = link
    }
  }

  /** Puts siblings back into the order of the input where nothing crosses. */
  function* settle({ ranks }: Candidate): Work<number[][]> {
    const settled = ranks.map((rank) => [...rank])
    remember(settled)
    for (const rank of settled) yield* exchange(rank, true)
    return settled
  }

  /** Neighboring children of one node against the order of the input. */
  function countTurned(ranks: readonly (readonly number[])[]): number {
    remember(ranks)
    let turned = 0
    for (const links of below) {
      const children = links
        .map(([other]) => other)
        .sort((a, b) => place[a] - place[b])
      for (let at = 1; at < children.length; at++)
        if (wanted[children[at - 1]] > wanted[children[at]]) turned++
    }
    return turned
  }

  function countCrossings(ranks: readonly (readonly number[])[]): number {
    let total = 0
    work += edges.length
    for (let index = 1; index < rankCount; index++) {
      const size = ranks[index].length
      const sums = new Float64Array(size + 1)
      let passed = 0
      for (const node of ranks[index - 1]) {
        const links = below[node]
        // The edges of one node do not cross each other.
        for (const [other, weight] of links) {
          let before = 0
          for (let slot = place[other] + 1; slot > 0; slot -= slot & -slot)
            before += sums[slot]
          total += weight * (passed - before)
        }
        for (const [other, weight] of links) {
          passed += weight
          for (let slot = place[other] + 1; slot <= size; slot += slot & -slot)
            sums[slot] += weight
        }
      }
    }
    return total
  }

  function shuffle(nodes: readonly number[]): number[] {
    const result = [...nodes]
    for (let at = result.length - 1; at > 0; at--) {
      random = (random * 48271) % 2147483647
      const other = random % (at + 1)
      ;[result[at], result[other]] = [result[other], result[at]]
    }
    return result
  }
}

/** Crossings between the edges of two neighbors, minus those after a swap. */
function swapGain(
  left: readonly Link[],
  right: readonly Link[],
  place: Int32Array
): number {
  if (left.length === 0 || right.length === 0) return 0
  let gain = 0
  let from = 0
  let smaller = 0
  let total = 0
  for (const [, weight] of right) total += weight
  // For each edge of the left node, compare the edges of the right one before
  // and after it.
  for (const [other, weight] of left) {
    const own = place[other]
    while (from < right.length && place[right[from][0]] < own)
      smaller += right[from++][1]
    let same = 0
    for (let at = from; at < right.length && place[right[at][0]] === own; at++)
      same += right[at][1]
    gain += weight * (smaller - (total - smaller - same))
  }
  return gain
}

/** Passes that move a guessed place to the middle of its neighbors. */
const GUESSES = 12

/** Pairs of nodes or whole groups with the same parent that follow the rules. */
export function groupedPairs<T>(
  order: readonly (readonly T[])[],
  parentOf: (item: T) => T | undefined,
  rankOf: (item: T) => number
): RulePair<T>[] {
  const pairs: RulePair<T>[] = []
  for (const list of order) {
    // One sequence for each rank and parent, in which a group counts as one.
    const sequences = new Map<number, Map<T | undefined, T[]>>()
    for (const item of list) {
      const rank = rankOf(item)
      const byParent = sequences.get(rank) ?? new Map<T | undefined, T[]>()
      sequences.set(rank, byParent)
      for (let at = item; ;) {
        const parent = parentOf(at)
        const sequence = byParent.get(parent)
        if (sequence === undefined) byParent.set(parent, [at])
        else if (sequence[sequence.length - 1] !== at) sequence.push(at)
        if (parent === undefined) break
        at = parent
      }
    }
    for (const byParent of sequences.values())
      for (const sequence of byParent.values())
        pairs.push(...neighbors(sequence))
  }
  return withoutContradictions(pairs)
}

/** The places from the last picture, and one between the neighbors for others. */
export function guessPlaces(
  graph: graphlib.Graph,
  previousPlace: (key: string) => number | undefined
): Map<string, number | undefined> {
  const keys: readonly string[] = graph.nodes()
  const near = new Map(keys.map((key) => [key, [] as string[]]))
  for (const { v, w } of graph.edges()) {
    near.get(v)!.push(w)
    near.get(w)!.push(v)
  }
  const places = new Map(keys.map((key) => [key, previousPlace(key)]))
  const between = (key: string) => {
    const known = near.get(key)!.flatMap((other) => places.get(other) ?? [])
    return known.length > 0 ? mean(known) : undefined
  }
  const open = keys.filter((key) => places.get(key) !== undefined)
  const guessed: string[] = []
  for (const key of open)
    for (const other of near.get(key)!)
      if (places.get(other) === undefined) {
        places.set(other, between(other))
        guessed.push(other)
        open.push(other)
      }
  for (let pass = 0; pass < GUESSES; pass++)
    for (const key of pass % 2 === 0 ? guessed : [...guessed].reverse())
      places.set(key, between(key))
  return places
}

/** Nodes without a place come last. */
function byPlace(a: number | undefined, b: number | undefined): number {
  if (a === undefined || b === undefined)
    return Number(a === undefined) - Number(b === undefined)
  return a - b
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
