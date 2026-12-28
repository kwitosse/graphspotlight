import type { graphlib } from '@dagrejs/dagre'

import { findOrder } from './hierarchical-crossings.js'
import {
  keepPairs,
  neighbors,
  withoutContradictions,
  type RulePair
} from './hierarchical-rules.js'
import { isDue, type Work } from './slices.js'

/** Edge visits that the search may take. This bounds its time on any device. */
const MAX_WORK = 300_000
/** Different starts, apart from the order of the input. */
const MAX_STARTS = 8
/** Passes over all ranks without a better order before a start gives up. */
const PATIENCE = 4
const MAX_SWEEPS = 24
/** Enough for a tree and other graphs that need no crossings. */
const FIRST_SWEEPS = 4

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
 */
export function* orderRanks(
  graph: graphlib.Graph,
  inputIndex: (key: string) => number | undefined,
  previousPlace?: (key: string) => number | undefined,
  rules?: OrderRules
): Work {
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
      if (previousPlace(key) !== undefined) kept[index] = 1
    })
    const ranks = Array.from({ length: rankCount }, (): number[] => [])
    for (const node of inputOrder) ranks[rankOf[node]].push(node)
    ranks.forEach((rank, at) => {
      rank.sort((a, b) => byPlace(places.get(keys[a])!, places.get(keys[b])!))
      if (pairs[at].length === 0) return
      keepRules(rank)
      // From now on, the rules also have to respect the known order.
      pairs[at].push(...neighbors(rank.filter((node) => kept[node])))
    })
    write(yield* settle(yield* improve(ranks, false)))
    return
  }
  const isFree = beside === undefined && fixed.size === 0
  const first = firstOrder(inputOrder)
  if (isDue()) yield
  let best = yield* improve(first, false, isFree ? FIRST_SWEEPS : MAX_SWEEPS)
  if (isFree && best.crossings > 0) {
    const ranks = yield* findOrder({
      count,
      rankCount,
      rankOf,
      isPlace: keys.map((key) => graph.node(key).edgeObj !== undefined),
      edges,
      wanted
    })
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
    const middle = new Map<number, number>()
    for (const node of rank) {
      if (links[node].length === 0) continue
      let sum = 0
      let total = 0
      for (const [other, weight] of links[node]) {
        sum += place[other] * weight
        total += weight
      }
      work += links[node].length
      middle.set(node, sum / total)
    }
    // A node that only has neighbors in its rank goes where they go.
    if (beside !== undefined)
      for (const node of rank) {
        if (middle.has(node)) continue
        const known = beside[node].flatMap((other) =>
          links[other].length > 0 ? (middle.get(other) ?? []) : []
        )
        if (known.length > 0) middle.set(node, mean(known))
      }
    if (previousPlace !== undefined) {
      sortAroundKept(rank, middle)
      return
    }
    const sorted = rank
      .filter((node) => middle.has(node))
      .sort(
        (a, b) =>
          middle.get(a)! - middle.get(b)! ||
          (reverseTies ? place[b] - place[a] : place[a] - place[b])
      )
    let next = 0
    rank.forEach((node, at) => {
      if (middle.has(node)) rank[at] = sorted[next++]
    })
    rank.forEach((node, at) => (place[node] = at))
  }

  /**
   * Sorts a rank by the middle of the neighbors. Kept nodes in the wrong order
   * share one middle instead, which moves the other nodes around them the least.
   */
  function sortAroundKept(rank: number[], middle: Map<number, number>): void {
    let last = rank
      .map((node) => middle.get(node))
      .find((at) => at !== undefined)
    if (last === undefined) return
    for (const node of rank) {
      last = middle.get(node) ?? last
      middle.set(node, last)
    }
    const blocks: { nodes: number[]; sum: number }[] = []
    const average = ({ nodes, sum }: (typeof blocks)[number]) =>
      sum / nodes.length
    for (const node of rank) {
      if (!kept[node]) continue
      let block = { nodes: [node], sum: middle.get(node)! }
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
      for (const node of block.nodes) middle.set(node, average(block))
    rank.sort((a, b) => middle.get(a)! - middle.get(b)! || place[a] - place[b])
    rank.forEach((node, at) => (place[node] = at))
  }

  /** Swaps neighbors in a rank as long as that removes crossings. */
  function* exchange(rank: number[], tieByInput = false): Work {
    const sides = new Map(
      rank.map((node) => [node, [inOrder(above[node]), inOrder(below[node])]])
    )
    let improved = true
    for (let round = 0; improved && round < rank.length; round++) {
      if (isDue()) yield
      improved = false
      for (let at = 1; at < rank.length; at++) {
        const left = rank[at - 1]
        const right = rank[at]
        if ((kept[left] && kept[right]) || fixed.has(left * count + right))
          continue
        let gain = 0
        for (const side of [0, 1]) {
          const a = sides.get(left)![side]
          const b = sides.get(right)![side]
          if (a.length > 0 && b.length > 0) gain += swapGain(a, b)
          work += a.length + b.length
        }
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
        }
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

  function inOrder(links: readonly Link[]): Link[] {
    return links
      .map(([other, weight]): Link => [place[other], weight])
      .sort(([a], [b]) => a - b)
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
        const links = inOrder(below[node])
        // The edges of one node do not cross each other.
        for (const [at, weight] of links) {
          let before = 0
          for (let slot = at + 1; slot > 0; slot -= slot & -slot)
            before += sums[slot]
          total += weight * (passed - before)
        }
        for (const [at, weight] of links) {
          passed += weight
          for (let slot = at + 1; slot <= size; slot += slot & -slot)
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
function swapGain(left: readonly Link[], right: readonly Link[]): number {
  let gain = 0
  let from = 0
  let smaller = 0
  let total = 0
  for (const [, weight] of right) total += weight
  // For each edge of the left node, compare the edges of the right one before
  // and after it.
  for (const [place, weight] of left) {
    while (from < right.length && right[from][0] < place)
      smaller += right[from++][1]
    let same = 0
    for (let at = from; at < right.length && right[at][0] === place; at++)
      same += right[at][1]
    gain += weight * (smaller - (total - smaller - same))
  }
  return gain
}

/** Passes that move a guessed place to the middle of its neighbors. */
const GUESSES = 12

/**
 * Orders the ranks of a graph with groups like the last picture. New nodes and
 * passing edges go to the middle of their neighbors. The nodes of a group stay
 * together, between the borders that Dagre added for it.
 */
export function orderGroupedRanks(
  graph: graphlib.Graph,
  inputIndex: (key: string) => number | undefined,
  previousPlace: (key: string) => number | undefined
): void {
  const places = guessPlaces(graph, previousPlace)
  const keys: readonly string[] = graph.nodes()
  const parentOf = (key: string) => graph.parent(key) as string | undefined
  // A group is where its known nodes are, or else its new ones.
  const members = new Map<string, { known: number[]; guessed: number[] }>()
  for (const key of keys) {
    const at = places.get(key)
    if (at === undefined || inputIndex(key) === undefined) continue
    for (let group = parentOf(key); group; group = parentOf(group)) {
      const sums = members.get(group) ?? { known: [], guessed: [] }
      members.set(group, sums)
      if (previousPlace(key) === undefined) sums.guessed.push(at)
      else sums.known.push(at)
    }
  }
  for (const [group, { known, guessed }] of members)
    places.set(group, mean(known.length > 0 ? known : guessed))

  const ranks: string[][] = []
  for (const key of keys) {
    const { rank } = graph.node(key)
    if (graph.children(key).length === 0 && rank !== undefined)
      (ranks[rank] ??= []).push(key)
  }
  for (const rank of ranks) {
    if (rank === undefined) continue
    const units = new Map<string | undefined, Set<string>>()
    for (const key of rank)
      for (let unit = key; ;) {
        const parent = parentOf(unit)
        const siblings = units.get(parent) ?? new Set()
        units.set(parent, siblings.add(unit))
        if (parent === undefined) break
        unit = parent
      }
    let order = 0
    const visit = (parent: string | undefined): void => {
      const siblings = [...units.get(parent)!].map((key) => ({
        key,
        side: sideOf(graph.node(key).borderType),
        at: places.get(key) ?? places.get(parent ?? ''),
        index: inputIndex(key) ?? Infinity
      }))
      siblings.sort(
        (a, b) =>
          a.side - b.side ||
          byPlace(a.at, b.at) ||
          (a.index === b.index ? 0 : a.index - b.index)
      )
      for (const { key } of siblings)
        if (units.has(key)) visit(key)
        else graph.node(key).order = order++
    }
    visit(undefined)
  }
}

/**
 * Changes the order of the ranks of a graph with groups until it follows the
 * rules. Two nodes in different groups move together with their groups, so a
 * rule that would tear a group apart has no effect.
 */
export function keepGroupedRules(
  graph: graphlib.Graph,
  order: OrderRules['order']
): void {
  const parentOf = (key: string) => graph.parent(key) as string | undefined
  const rankOf = (key: string): number => graph.node(key).rank
  const pairs = groupedPairs(order, parentOf, rankOf)
  if (pairs.length === 0) return
  const ranks: string[][] = []
  for (const key of graph.nodes())
    if (graph.children(key).length === 0 && rankOf(key) !== undefined)
      (ranks[rankOf(key)] ??= []).push(key)
  for (const rank of ranks) {
    if (rank === undefined) continue
    rank.sort((a, b) => graph.node(a).order - graph.node(b).order)
    // Groups are in the order of their first node.
    const units = new Map<string | undefined, Set<string>>()
    for (const key of rank)
      for (let unit = key; ;) {
        const parent = parentOf(unit)
        const siblings = units.get(parent) ?? new Set()
        units.set(parent, siblings.add(unit))
        if (parent === undefined) break
        unit = parent
      }
    let place = 0
    const visit = (parent: string | undefined): void => {
      for (const key of keepPairs([...units.get(parent)!], pairs))
        if (units.has(key)) visit(key)
        else graph.node(key).order = place++
    }
    visit(undefined)
  }
}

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

function sideOf(border: string | undefined): number {
  return border === 'borderLeft' ? -1 : border === 'borderRight' ? 1 : 0
}

/** The places from the last picture, and one between the neighbors for others. */
function guessPlaces(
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
