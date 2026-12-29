import { isDue, type Work } from './slices.js'

/** What the search for an order needs to know about a layered graph. */
export interface Layers {
  readonly count: number
  readonly rankCount: number
  readonly rankOf: ArrayLike<number>
  /** Places of long edges. They have one edge in and one edge out. */
  readonly isPlace: ArrayLike<number | boolean>
  /** Edges between neighboring ranks as [upper node, lower node, weight]. */
  readonly edges: readonly (readonly [number, number, number])[]
  /** A smaller number comes first where the crossings do not decide. */
  readonly wanted: ArrayLike<number>
}

const MAX_STARTS = 12
/** Passes over all ranks for one start. */
const MAX_SWEEPS = 24
/** Passes without a clearly better order before a start gives up. */
const PATIENCE = 4
const CLEARLY_BETTER = 0.995
const MAX_EXCHANGES = 50
/** How many of the starts go on to the slower search. */
const FINALISTS = 2
const MAX_SIFTS = 10
/** Blocks that go to a random place at a time. */
const SHAKEN = 2
const MAX_SHAKES = 100
const MAX_SHAKE_WORK = 3_000_000
/** Edge visits for all starts. This bounds the time on any device. */
const MAX_SWEEP_WORK = 2_000_000
/** Steps for moving nodes and long edges as a whole. */
const MAX_SIFT_WORK = 30_000_000

/**
 * Finds an order for every rank in which few edges cross.
 *
 * Several starts first sort each rank by the neighbors and swap nodes that are
 * next to each other. That gets stuck where a long edge would have to move in
 * many ranks at once. So the best starts go on with global sifting: every node,
 * and every long edge as a whole, tries all columns of the picture and takes the
 * one with the fewest crossings (Bachmaier, Brandenburg, Brunner and Hübner, "A
 * Global k-Level Crossing Reduction Algorithm", 2010).
 *
 * The same input always gives the same order.
 */
export function* findOrder(layers: Layers): Work<number[][]> {
  const levels = yield* createLevels(layers)
  if (isDue()) yield
  const { count, rankCount, rank, isActive, up, down } = levels
  /** Place of a node in its rank. */
  const place = new Int32Array(count)
  const middle = new Float64Array(count)
  let work = 0
  let random = 1

  const starts: { ranks: number[][]; crossings: number }[] = []
  for (let start = 0; start < MAX_STARTS; start++) {
    starts.push(yield* sweep(start))
    if (starts[start].crossings === 0) return withPlaces(starts[start].ranks)
    // One more start costs about as much as the ones so far.
    if (work + work / (start + 1) > MAX_SWEEP_WORK) break
  }
  starts.sort((a, b) => a.crossings - b.crossings)
  const sift = createSifting(levels, starts[0].ranks)
  if (isDue()) yield
  let best = starts[0]
  for (const { ranks } of starts.slice(0, FINALISTS)) {
    if (!(yield* sift(ranks))) break
    remember(ranks)
    yield* exchange(ranks, false)
    const crossings = countCrossings(ranks)
    if (crossings < best.crossings) best = { ranks, crossings }
  }
  return withPlaces(best.ranks)

  /** Half of the starts follow the edges down, the others follow them up. */
  function* sweep(
    start: number
  ): Work<{ ranks: number[][]; crossings: number }> {
    const fromTop = start % 2 === 0
    const ranks = firstOrder(start, fromTop)
    if (isDue()) yield
    remember(ranks)
    const copy = () => ranks.map((nodes) => [...nodes])
    let best = { ranks: copy(), crossings: countCrossings(ranks) }
    let idle = 0
    for (
      let pass = 0;
      pass < MAX_SWEEPS && idle < PATIENCE && best.crossings > 0;
      pass++
    ) {
      if (isDue()) yield
      const isDown = pass % 2 === 0
      const isTurned = pass % 4 >= 2
      for (let step = 1; step < rankCount; step++)
        sortByNeighbors(
          ranks[isDown ? step : rankCount - 1 - step],
          isDown ? up : down,
          !fromTop,
          isTurned
        )
      if (isDue()) yield
      yield* exchange(ranks, isTurned)
      if (isDue()) yield
      const crossings = countCrossings(ranks)
      idle = crossings < best.crossings * CLEARLY_BETTER ? 0 : idle + 1
      if (crossings < best.crossings) best = { ranks: copy(), crossings }
    }
    return best
  }

  /** Follows the edges from each node, so that families stay together. */
  function firstOrder(start: number, fromTop: boolean): number[][] {
    const priority =
      start === 0
        ? layers.wanted
        : Float64Array.from({ length: count }, nextRandom)
    const nodes = Array.from({ length: count }, (_, node) => node)
      .filter((node) => isActive[node])
      .sort(
        (a, b) =>
          (fromTop ? rank[a] - rank[b] : rank[b] - rank[a]) ||
          priority[a] - priority[b] ||
          a - b
      )
    const ranks = Array.from({ length: rankCount }, (): number[] => [])
    const seen = new Uint8Array(count)
    for (const first of nodes) {
      const stack = [first]
      while (stack.length > 0) {
        const node = stack.pop()!
        if (seen[node]) continue
        seen[node] = 1
        ranks[rank[node]].push(node)
        const next = [...(fromTop ? down : up)[node].others]
        stack.push(...next.sort((a, b) => priority[b] - priority[a]))
      }
    }
    return ranks
  }

  function nextRandom(): number {
    random = (random * 48271) % 2147483647
    return random
  }

  function remember(ranks: readonly (readonly number[])[]): void {
    for (const nodes of ranks) rememberRank(nodes)
  }

  function rememberRank(nodes: readonly number[]): void {
    for (let at = 0; at < nodes.length; at++) place[nodes[at]] = at
  }

  /** Nodes without a neighbor on this side stay where they are. */
  function sortByNeighbors(
    nodes: number[],
    links: readonly Links[],
    byMedian: boolean,
    isTurned: boolean
  ): void {
    const movable: number[] = []
    for (const node of nodes) {
      if (links[node].others.length === 0) continue
      middle[node] = byMedian ? median(links[node]) : mean(links[node])
      movable.push(node)
    }
    movable.sort(
      (a, b) =>
        middle[a] - middle[b] ||
        (isTurned ? place[b] - place[a] : place[a] - place[b])
    )
    let next = 0
    for (let at = 0; at < nodes.length; at++)
      if (links[nodes[at]].others.length > 0) nodes[at] = movable[next++]
    rememberRank(nodes)
  }

  function mean({ others, weights }: Links): number {
    let sum = 0
    let total = 0
    for (let at = 0; at < others.length; at++) {
      sum += place[others[at]] * weights[at]
      total += weights[at]
    }
    return sum / total
  }

  /** Between two middle neighbors, it leans to the side where more are close. */
  function median(links: Links): number {
    sortLinks(links)
    const { others } = links
    const half = others.length >> 1
    const right = place[others[half]]
    if (others.length % 2 === 1) return right
    const left = place[others[half - 1]]
    const spreadLeft = left - place[others[0]]
    const spreadRight = place[others[others.length - 1]] - right
    const spread = spreadLeft + spreadRight
    return spread === 0
      ? (left + right) / 2
      : (left * spreadRight + right * spreadLeft) / spread
  }

  /** Swaps neighbors in a rank as long as that removes crossings. */
  function* exchange(ranks: readonly number[][], swapEqual: boolean): Work {
    const isOpen = new Uint8Array(rankCount).fill(1)
    let isBetter = true
    for (let round = 0; isBetter && round < MAX_EXCHANGES; round++) {
      if (isDue()) yield
      isBetter = false
      for (let at = 0; at < rankCount; at++) {
        if (!isOpen[at]) continue
        isOpen[at] = 0
        if (!exchangeRank(ranks[at], swapEqual && round === 0)) continue
        isBetter = true
        for (let near = at - 1; near <= at + 1; near++)
          if (near >= 0 && near < rankCount) isOpen[near] = 1
      }
    }
  }

  function exchangeRank(nodes: number[], swapEqual: boolean): boolean {
    for (const node of nodes) {
      sortLinks(up[node])
      sortLinks(down[node])
    }
    let isBetter = false
    for (let at = 1; at < nodes.length; at++) {
      const left = nodes[at - 1]
      const right = nodes[at]
      const gain =
        swapGain(up[left], up[right]) + swapGain(down[left], down[right])
      if (gain < 0 || (gain === 0 && !swapEqual)) continue
      nodes[at - 1] = right
      nodes[at] = left
      place[right] = at - 1
      place[left] = at
      if (gain > 0) isBetter = true
    }
    return isBetter
  }

  /** By place. The lists are short and mostly in order already. */
  function sortLinks({ others, weights }: Links): void {
    for (let at = 1; at < others.length; at++) {
      const other = others[at]
      const weight = weights[at]
      let to = at
      for (; to > 0 && place[others[to - 1]] > place[other]; to--) {
        others[to] = others[to - 1]
        weights[to] = weights[to - 1]
      }
      others[to] = other
      weights[to] = weight
    }
  }

  /** Crossings between the edges of two neighbors, minus those after a swap. */
  function swapGain(left: Links, right: Links): number {
    const size = right.others.length
    if (left.others.length === 0 || size === 0) return 0
    work += left.others.length + size
    // Most nodes in a rank are places of long edges.
    if (size === 1 && left.others.length === 1)
      return (
        left.weights[0] *
        right.weights[0] *
        Math.sign(place[left.others[0]] - place[right.others[0]])
      )
    let total = 0
    for (let at = 0; at < size; at++) total += right.weights[at]
    let gain = 0
    let from = 0
    let smaller = 0
    for (let at = 0; at < left.others.length; at++) {
      const own = place[left.others[at]]
      while (from < size && place[right.others[from]] < own)
        smaller += right.weights[from++]
      let same = 0
      for (let to = from; to < size && place[right.others[to]] === own; to++)
        same += right.weights[to]
      gain += left.weights[at] * (2 * smaller + same - total)
    }
    return gain
  }

  function countCrossings(ranks: readonly (readonly number[])[]): number {
    let crossings = 0
    for (let at = 1; at < rankCount; at++) {
      const size = ranks[at].length
      const sums = new Float64Array(size + 1)
      let passed = 0
      for (const node of ranks[at - 1]) {
        const { others, weights } = down[node]
        // The edges of one node do not cross each other.
        for (let edge = 0; edge < others.length; edge++) {
          let before = 0
          for (
            let slot = place[others[edge]] + 1;
            slot > 0;
            slot -= slot & -slot
          )
            before += sums[slot]
          crossings += weights[edge] * (passed - before)
        }
        for (let edge = 0; edge < others.length; edge++) {
          passed += weights[edge]
          for (
            let slot = place[others[edge]] + 1;
            slot <= size;
            slot += slot & -slot
          )
            sums[slot] += weights[edge]
        }
      }
    }
    return crossings
  }

  /** Adds the ranks that `createLevels` left out. No crossing comes back. */
  function withPlaces(ranks: readonly number[][]): number[][] {
    if (!levels.isHalved) return [...ranks]
    remember(ranks)
    const all = Array.from({ length: layers.rankCount }, (): number[] => [])
    ranks.forEach((nodes, at) => (all[2 * at] = nodes))
    const above = new Int32Array(count)
    const below = new Int32Array(count)
    for (const [from, to] of layers.edges) {
      if (!isActive[to]) above[to] = place[from]
      if (!isActive[from]) below[from] = place[to]
    }
    for (let node = 0; node < count; node++)
      if (!isActive[node]) all[layers.rankOf[node]].push(node)
    for (let at = 1; at < all.length; at += 2)
      all[at].sort((a, b) => above[a] - above[b] || below[a] - below[b])
    return all
  }
}

interface Links {
  readonly others: Int32Array
  readonly weights: Float64Array
}

interface Levels {
  readonly count: number
  readonly rankCount: number
  readonly rank: Int32Array
  readonly isPlace: ArrayLike<number | boolean>
  /** Whether a node is in one of these ranks. */
  readonly isActive: Uint8Array
  readonly isHalved: boolean
  readonly up: readonly Links[]
  readonly down: readonly Links[]
}

/**
 * Between two ranks of nodes there is one for edge labels. It only holds places
 * of edges, so it can wait until the end. That halves the work.
 */
function* createLevels({
  count,
  rankCount,
  rankOf,
  isPlace,
  edges
}: Layers): Work<Levels> {
  let isHalved = true
  for (let node = 0; node < count; node++)
    if (rankOf[node] % 2 === 1 && !isPlace[node]) isHalved = false
  const isActive = new Uint8Array(count)
  const rank = new Int32Array(count)
  for (let node = 0; node < count; node++) {
    isActive[node] = Number(!isHalved || rankOf[node] % 2 === 0)
    rank[node] = isHalved ? rankOf[node] >> 1 : rankOf[node]
  }
  const sourceOf = new Int32Array(count)
  for (const [from, to] of edges) if (!isActive[to]) sourceOf[to] = from
  const up = Array.from({ length: count }, (): [number, number][] => [])
  const down = Array.from({ length: count }, (): [number, number][] => [])
  for (const [from, to, weight] of edges) {
    if (!isActive[to]) continue
    const source = isActive[from] ? from : sourceOf[from]
    down[source].push([to, weight])
    up[to].push([source, weight])
  }
  if (isDue()) yield
  const toLinks = (list: readonly [number, number][]): Links => ({
    others: Int32Array.from(list, ([other]) => other),
    weights: Float64Array.from(list, ([, weight]) => weight)
  })
  const upLinks = up.map(toLinks)
  if (isDue()) yield
  return {
    count,
    rankCount: isHalved ? (rankCount + 1) >> 1 : rankCount,
    rank,
    isPlace,
    isActive,
    isHalved,
    up: upLinks,
    down: down.map(toLinks)
  }
}

/**
 * Returns a function that changes the order of all ranks to one with fewer
 * crossings. It returns false once it did too much work to go on.
 */
function createSifting(
  { count, rankCount, rank, isPlace, up, down }: Levels,
  anyRanks: readonly (readonly number[])[]
): (ranks: readonly number[][]) => Work<boolean> {
  // A block is a node, or all places of a long edge. It takes one column.
  const blockOf = new Int32Array(count).fill(-1)
  const blocks: number[][] = []
  for (const nodes of anyRanks)
    for (const first of nodes) {
      if (blockOf[first] >= 0) continue
      const block = [first]
      if (isPlace[first])
        for (
          let next = down[first].others[0];
          isPlace[next];
          next = down[next].others[0]
        )
          block.push(next)
      for (const node of block) blockOf[node] = blocks.length
      blocks.push(block)
    }
  const size = blocks.length

  // The edges below each rank, as blocks.
  const lists = Array.from({ length: rankCount }, () => ({
    from: [] as number[],
    to: [] as number[],
    weights: [] as number[]
  }))
  for (const nodes of anyRanks)
    for (const node of nodes)
      down[node].others.forEach((other, at) => {
        const list = lists[rank[node]]
        list.from.push(blockOf[node])
        list.to.push(blockOf[other])
        list.weights.push(down[node].weights[at])
      })
  const gaps = lists.map(({ from, to, weights }) => ({
    from: Int32Array.from(from),
    to: Int32Array.from(to),
    weights: Float64Array.from(weights),
    blocks: Int32Array.from(new Set([...from, ...to]))
  }))

  const order = new Int32Array(size)
  const column = new Int32Array(size)
  const near: Int32Array[] = []
  const isTaken = new Uint8Array(size)
  /** How the crossings change from the place before a column to the next one. */
  const change = new Float64Array(size + 2)
  /** Weight of the neighbors before a column. */
  const before = new Float64Array(size + 2)
  /** The ranks where a change can give a block a better place. */
  const firstRank = Int32Array.from(blocks, (nodes) =>
    Math.max(0, rank[nodes[0]] - 1)
  )
  const lastRank = Int32Array.from(blocks, (nodes) =>
    Math.min(rankCount - 1, rank[nodes[nodes.length - 1]] + 1)
  )
  /** Crossings of the edges of a block. NaN until somebody counted them. */
  const crossed = new Float64Array(size)
  let clock = 1
  const movedAt = new Int32Array(rankCount)
  const triedAt = new Int32Array(size)
  let work = 0
  let random = 1
  const nextRandom = () => {
    random = (random * 48271) % 2147483647
    return random / 2147483647
  }

  return function* (ranks) {
    const middle = blocks.map(() => 0)
    for (const nodes of ranks)
      nodes.forEach((node, at) => {
        const block = blockOf[node]
        middle[block] += (at + 0.5) / nodes.length / blocks[block].length
      })
    blocks
      .map((_, block) => block)
      .sort((a, b) => middle[a] - middle[b] || a - b)
      .forEach((block, at) => {
        order[at] = block
        column[block] = at
      })

    clock = 1
    crossed.fill(NaN)
    movedAt.fill(1)
    triedAt.fill(0)
    yield* settle()
    yield* shake()
    for (const nodes of ranks)
      nodes.sort((a, b) => column[blockOf[a]] - column[blockOf[b]])
    return work <= MAX_SIFT_WORK
  }

  /** Moves blocks as long as that helps. Returns the change in crossings. */
  function* settle(): Work<number> {
    let total = 0
    for (let round = 0; round < MAX_SIFTS; round++) {
      const before = total
      for (let block = 0; block < size; block++) {
        if (work > MAX_SIFT_WORK) return total
        // Without crossings, no other place is better.
        if (crossed[block] === 0 || !isOpen(block)) continue
        if (isDue()) yield
        total += improve(block)
        triedAt[block] = clock
      }
      if (total === before) break
    }
    return total
  }

  /** A block only has to try again after something moved in its ranks. */
  function isOpen(block: number): boolean {
    const tried = triedAt[block]
    for (let at = firstRank[block]; at <= lastRank[block]; at++)
      if (movedAt[at] > tried) return true
    return false
  }

  /**
   * No single move helps any more. So a few blocks go to any place, and the
   * others follow. What does not lead to fewer crossings is taken back.
   */
  function* shake(): Work {
    const limit = work + MAX_SHAKE_WORK
    const state = [order, column, movedAt, triedAt, crossed]
    const kept = state.map((values) => values.slice())
    let keptClock = clock
    for (let fails = 0; fails < MAX_SHAKES && work < limit;) {
      if (isDue()) yield
      const near = gaps[Math.floor(nextRandom() * (rankCount - 1))].blocks
      let change = 0
      for (let count = 0; count < SHAKEN; count++)
        change += place(
          near[Math.floor(nextRandom() * near.length)],
          nextRandom()
        )
      change += yield* settle()
      work += size
      if (change < 0) {
        kept.forEach((values, at) => values.set(state[at]))
        keptClock = clock
      } else {
        state.forEach((values, at) => values.set(kept[at]))
        clock = keptClock
      }
      fails = change < 0 ? 0 : fails + 1
    }
  }

  /** All other blocks that the edges of this one can meet. */
  function blocksNear(block: number): Int32Array {
    const nodes = blocks[block]
    const found = new Set<number>()
    const last = Math.min(rankCount - 1, rank[nodes[nodes.length - 1]])
    for (let gap = Math.max(0, rank[nodes[0]] - 1); gap <= last; gap++)
      for (const other of gaps[gap].blocks) found.add(other)
    found.delete(block)
    return Int32Array.from(found)
  }

  /**
   * Moves a block to the place with the fewest crossings. Returns the change in
   * crossings.
   */
  function improve(block: number): number {
    const old = column[block]
    // Of equal places, the closest one keeps the picture calm.
    let crossings = countChanges(block)
    let left = old
    let fewestLeft = Infinity
    for (let at = 0; at <= old; at++) {
      crossings += change[at]
      if (crossings <= fewestLeft) {
        fewestLeft = crossings
        left = at
      }
    }
    const atOld = crossings
    let right = old
    let fewestRight = Infinity
    for (let at = old + 1; at <= size; at++) {
      crossings += change[at]
      if (crossings < fewestRight) {
        fewestRight = crossings
        right = at - 1
      }
    }
    change.fill(0)
    crossed[block] = atOld
    const fewest = Math.min(fewestLeft, fewestRight)
    if (fewest >= atOld) return 0
    const goesLeft =
      fewestLeft < fewestRight ||
      (fewestLeft === fewestRight && isCloser(block, left, right))
    moveTo(block, goesLeft ? left : right)
    return fewest - atOld
  }

  /** Whether fewer blocks that matter are on the way to the left. */
  function isCloser(block: number, left: number, right: number): boolean {
    const old = column[block]
    let difference = 0
    for (const other of nearTo(block)) {
      const at = column[other]
      if (at >= left && at < old) difference++
      else if (at > old && at <= right) difference--
    }
    return difference <= 0
  }

  /**
   * Moves a block to the place at `share` of the width. Returns the change in
   * crossings.
   */
  function place(block: number, share: number): number {
    const near = nearTo(block)
    const old = column[block]
    let oldSlot = 0
    for (const other of near) {
      isTaken[column[other]] = 1
      if (column[other] < old) oldSlot++
    }
    const slot = Math.floor(share * (near.length + 1))
    let to = -1
    // The block goes right before or right after another one.
    for (let left = slot < oldSlot ? slot + 1 : slot; left > 0;)
      left -= isTaken[++to]
    isTaken.fill(0)
    if (slot === oldSlot) return 0
    countChanges(block)
    const [from, until] = to < old ? [to + 1, old] : [old + 1, to + 1]
    let difference = 0
    for (let at = from; at <= until; at++) difference += change[at]
    change.fill(0)
    moveTo(block, to)
    return to < old ? -difference : difference
  }

  function nearTo(block: number): Int32Array {
    return (near[block] ??= blocksNear(block))
  }

  function moveTo(block: number, to: number): void {
    recount(block, to)
    const old = column[block]
    const step = to < old ? -1 : 1
    for (let at = old; at !== to; at += step) {
      order[at] = order[at + step]
      column[order[at]] = at
    }
    order[to] = block
    column[block] = to
    clock++
    for (const node of blocks[block]) movedAt[rank[node]] = clock
  }

  /** Keeps `crossed` right for all blocks before one of them moves. */
  function recount(block: number, to: number): void {
    const nodes = blocks[block]
    const top = nodes[0]
    const bottom = nodes[nodes.length - 1]
    recountEnd(up[top], rank[top] - 1, block, to, true)
    recountEnd(down[bottom], rank[bottom], block, to, false)
    for (let at = 0; at + 1 < nodes.length; at++)
      recountInside(rank[nodes[at]], down[nodes[at]].weights[0], block, to)
  }

  function recountEnd(
    { others, weights }: Links,
    gap: number,
    block: number,
    to: number,
    isUp: boolean
  ): void {
    if (others.length === 0) return
    const { from, to: below, weights: gapWeights } = gaps[gap]
    const far = isUp ? from : below
    const near = isUp ? below : from
    const old = column[block]
    for (let edge = 0; edge < near.length; edge++) {
      const other = near[edge]
      const at = column[other]
      // Only those that the block passes begin or stop to cross its edges.
      if (to < old ? at < to || at >= old : at <= old || at > to) continue
      const otherEnd = far[edge]
      const end = column[otherEnd]
      for (let link = 0; link < others.length; link++) {
        const ownEnd = blockOf[others[link]]
        if (ownEnd === otherEnd) continue
        const isCrossed = at < old === column[ownEnd] < end
        const difference =
          (isCrossed ? -1 : 1) * weights[link] * gapWeights[edge]
        crossed[block] += difference
        crossed[ownEnd] += difference
        crossed[other] += difference
        if (other !== otherEnd) crossed[otherEnd] += difference
      }
    }
  }

  function recountInside(
    gap: number,
    weight: number,
    block: number,
    to: number
  ): void {
    const { from, to: below, weights } = gaps[gap]
    const old = column[block]
    for (let edge = 0; edge < from.length; edge++) {
      const upper = from[edge]
      const lower = below[edge]
      if (upper === lower) continue
      const a = column[upper]
      const b = column[lower]
      if (upper === block || lower === block) continue
      const wasCrossed = a < old !== b < old
      const isCrossed = to < old ? a < to !== b < to : a <= to !== b <= to
      if (wasCrossed === isCrossed) continue
      const difference = (wasCrossed ? -1 : 1) * weight * weights[edge]
      crossed[block] += difference
      crossed[upper] += difference
      crossed[lower] += difference
    }
  }

  /**
   * Fills `change` for a block: how its crossings change from the place before
   * a column to the next one. Returns those at the far left as `base`.
   */
  function countChanges(block: number): number {
    const nodes = blocks[block]
    const top = nodes[0]
    const bottom = nodes[nodes.length - 1]
    const base =
      addEnd(up[top], rank[top] - 1, block, true) +
      addEnd(down[bottom], rank[bottom], block, false)
    for (let at = 0; at + 1 < nodes.length; at++)
      addInside(rank[nodes[at]], down[nodes[at]].weights[0])
    work += 4 * nearTo(block).length
    return base
  }

  /**
   * Crossings of the edges that lead from one end of a block to others. Returns
   * those with the block at the far left.
   */
  function addEnd(
    { others, weights }: Links,
    gap: number,
    block: number,
    isUp: boolean
  ): number {
    const count = others.length
    if (count === 0) return 0
    const { from, to, weights: gapWeights } = gaps[gap]
    const far = isUp ? from : to
    const near = isUp ? to : from
    let base = 0
    work += nearTo(block).length + near.length
    // A look at each neighbor is faster than sums over all columns.
    const isFew = count <= 2 || (count - 1) * near.length < 2 * size
    for (let other = 0; isFew && other < count; other++) {
      const end = column[blockOf[others[other]]]
      const weight = weights[other]
      for (let edge = 0; edge < near.length; edge++) {
        if (near[edge] === block) continue
        const at = column[far[edge]]
        if (at === end) continue
        const crossed = weight * gapWeights[edge]
        // The other edge crosses all that lead to its other side.
        if (at < end) {
          base += crossed
          change[column[near[edge]] + 1] += -crossed
        } else change[column[near[edge]] + 1] += crossed
      }
    }
    if (isFew) return base
    let total = 0
    before.fill(0)
    for (let at = 0; at < count; at++) {
      before[column[blockOf[others[at]]] + 1] += weights[at]
      total += weights[at]
    }
    for (let at = 1; at <= size; at++) before[at] += before[at - 1]
    for (let edge = 0; edge < near.length; edge++) {
      if (near[edge] === block) continue
      const at = column[far[edge]]
      const less = before[at]
      const more = total - before[at + 1]
      base += more * gapWeights[edge]
      change[column[near[edge]] + 1] += (less - more) * gapWeights[edge]
    }
    return base
  }

  /** Crossings of the straight part of a long edge between two ranks. */
  function addInside(gap: number, weight: number): void {
    const { from, to, weights } = gaps[gap]
    for (let edge = 0; edge < from.length; edge++) {
      // Both ends in one column, as those of the block itself, add up to nothing.
      const a = column[from[edge]]
      const b = column[to[edge]]
      change[Math.min(a, b) + 1] += weight * weights[edge]
      change[Math.max(a, b) + 1] += -weight * weights[edge]
    }
    work += from.length
  }
}
