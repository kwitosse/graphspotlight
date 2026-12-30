import { createGroupUnits, type OrderTree } from './hierarchical-group-order.js'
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

/** How a search with open groups fits in with others for the same graph. */
export interface GroupSearch {
  /** The numbers of an earlier search. It goes on from there. */
  readonly known?: ArrayLike<number> | undefined
  /** It ends early if edges run through foreign groups. */
  readonly isDraft?: boolean | undefined
}

/** What the search for an order shares with the one for whole groups. */
export interface SiftingCore {
  readonly size: number
  /** The nodes of each block, from top to bottom. */
  readonly blocks: readonly (readonly number[])[]
  readonly blockOf: Int32Array
  readonly isLong: Uint8Array
  readonly isPlace: ArrayLike<number | boolean>
  readonly rank: Int32Array
  readonly rankStart: Int32Array
  readonly down: Links
  /** The blocks from left to right, and where each one is. */
  readonly order: Int32Array
  readonly column: Int32Array
  /** The nodes rank after rank, and where each one is. */
  readonly line: Int32Array
  readonly place: Int32Array
  /** What a block gains by passing another one, see `createSifting`. */
  readonly row: Int32Array
  readonly index: Int32Array
  readonly change: Float64Array
  readonly insideDown: Float64Array
  /** Has to run before a look at the row of a block. */
  readonly prepare: (block: number) => void
  readonly moveTo: (block: number, to: number) => void
  readonly count: (work: number) => void
  readonly anyOf: <Item>(items: ArrayLike<Item>) => Item
  /** Lets a unit and the groups around it look for a better place again. */
  readonly reopen: (unit: number) => void
}

/** Moves blocks and whole groups. Groups have the numbers after all blocks. */
export interface SiftingUnits {
  readonly unitCount: number
  /** The group around each unit, and -1 for the space around all groups. */
  readonly around: Int32Array
  /** Puts all blocks into an order that is close to these places. */
  readonly arrange: (middle: Float64Array) => void
  /** Has to run after blocks moved in another way. */
  readonly restore: () => void
  /** Moves a unit to its best place. Returns the change in crossings. */
  readonly improve: (unit: number) => number
  /** Moves a block or a group around it to any place. */
  readonly movePast: (block: number) => number
  /** The edges through a group they do not belong to: both ends and a block. */
  readonly findPasses: () => number[][]
  /** What these edges cost. */
  readonly passCost: () => number
  /** The place among all blocks for a node that only is in a rank left out. */
  readonly placeBetween: (
    owner: number,
    above: number,
    below: number,
    gap: number
  ) => number
}

const MAX_STARTS = 12
/** Passes over all ranks for one start. */
const MAX_SWEEPS = 24
/** Passes without a clearly better order before a start gives up. */
const PATIENCE = 3
/** The same for large graphs, where a better order takes more passes to form. */
const LARGE_PATIENCE = 4
const LARGE_SIZE = 1_000
const CLEARLY_BETTER = 0.995
/** After its first passes, a start that is so far behind gives up. */
const FIRST_PASSES = 2
const HOPELESS = 1.3
const MAX_EXCHANGES = 50
/** How many of the starts go on to the slower search. */
const FINALISTS = 3
const MAX_SIFTS = 10
/** Blocks that go to a random place at a time. */
const SHAKEN = 3
/** How many of them have an edge that crosses another one. */
const AIMED = 2
/** Shakes without fewer crossings before the search ends. */
const MAX_SHAKES = 40
/** The same for each finalist, before the best one of them goes on. */
const FIRST_SHAKES = 13
/** Below this many blocks, there is time for more shakes, up to so many times. */
const SMALL_SIZE = 120
const MOST_SHAKES = 8
/** Steps for shaking the best one, for each block. */
const SHAKE_WORK = 5_000
/** The part of these steps that each finalist gets first. */
const FIRST_SHARE = 0.3
const MAX_SHAKE_WORK = 1_800_000
/** Edge visits for all starts. This bounds the time on any device. */
const MAX_SWEEP_WORK = 2_000_000
/** Steps for moving nodes and long edges as a whole. */
const MAX_SIFT_WORK = 15_000_000
/** Numbers that the search may remember between its steps. */
const MAX_CELLS = 2_000_000
/** Up to so many of them, the search copies all to get back to them. */
const MAX_COPIED = 20_000
/** From this length on, the sorting of the browser is faster. */
const LONG_LIST = 64
/** With open groups, the search with whole groups finds more than new starts. */
const GROUP_STARTS = 4
const GROUP_FIRST_SHAKES = 20
const GROUP_SHAKES = 100
const GROUP_SHAKE_WORK = 600_000
/** An edge through a foreign group is shaken as often as so many gaps. */
const PASS_SPOTS = 3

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
 * An order is one list with all nodes, rank after rank. The same input always
 * gives the same order.
 */
export function* findOrder(
  layers: Layers,
  maxCells = MAX_CELLS
): Work<number[][]> {
  return (yield* search(layers, maxCells)) as number[][]
}

/**
 * The same for a graph with open groups. Returns a number for each node. The
 * nodes of a group and all parts of a long edge follow each other, so sorting
 * by these numbers gives one order for all ranks.
 */
export function* findGroupOrder(
  layers: Layers,
  tree: OrderTree,
  groupSearch: GroupSearch = {},
  maxCells = MAX_CELLS
): Work<Float64Array> {
  return (yield* search(layers, maxCells, tree, groupSearch)) as Float64Array
}

function* search(
  layers: Layers,
  maxCells: number,
  tree?: OrderTree,
  { known, isDraft = false }: GroupSearch = {}
): Work<number[][] | Float64Array> {
  const levels = yield* createLevels(layers)
  if (isDue()) yield
  const { count, rankCount, rank, rankStart, up, down } = levels
  const size = rankStart[rankCount]
  /** Place of a node in its rank. */
  const place = new Int32Array(count)
  const middle = new Float64Array(count)
  const priority = Float64Array.from(layers.wanted)
  const seen = new Uint8Array(count)
  const cursor = new Int32Array(rankCount)
  const stack = new Int32Array(layers.edges.length + 1)
  const movable = new Int32Array(size)
  /** Nodes whose edges may cross in another way than at the last look. */
  const isStale = new Uint8Array(count)
  const isOpen = new Uint8Array(rankCount)
  /** The order at the last count, and the crossings above each rank. */
  const counted = new Int32Array(size).fill(-1)
  const crossingsAbove = new Float64Array(rankCount)
  const sums = new Float64Array(size + 1)
  const patience = size > LARGE_SIZE ? LARGE_PATIENCE : PATIENCE
  const maxStarts = known ? 0 : tree ? GROUP_STARTS : MAX_STARTS
  let work = 0
  let random = 1

  const starts: { order: Int32Array; crossings: number }[] = []
  /** Crossings of the last start that would be a finalist so far. */
  let toBeat = Infinity
  for (let start = 0; start < maxStarts; start++) {
    const found = yield* sweep(start)
    if (found.crossings === 0 && !tree) return withPlaces(found.order)
    starts.push(found)
    starts.sort((a, b) => a.crossings - b.crossings)
    toBeat = starts[FINALISTS - 1]?.crossings ?? Infinity
    // One more start costs about as much as the ones so far.
    if (work + work / (start + 1) > MAX_SWEEP_WORK) break
  }
  const { sift, units, core } = createSifting(
    levels,
    starts[0]?.order ?? byRank(known!),
    maxCells,
    tree && {
      ...tree,
      first: tree.first.map((at) => (levels.isHalved ? at >> 1 : at)),
      last: tree.last.map((at) => (levels.isHalved ? at >> 1 : at))
    }
  )
  if (isDue()) yield
  const finalists = starts.slice(0, FINALISTS)
  if (units) return yield* withGroups(units)
  let best = starts[0]
  for (const finalist of finalists) {
    if (!(yield* sift(finalist.order, FIRST_SHAKES, FIRST_SHARE))) break
    rememberAll(finalist.order)
    finalist.crossings = countCrossings(finalist.order)
    if (finalist.crossings < best.crossings) best = finalist
  }
  const order = best.order.slice()
  yield* sift(order, MAX_SHAKES, 1)
  rememberAll(order)
  yield* exchange(order, false)
  const crossings = countCrossings(order)
  if (crossings < best.crossings) best = { order, crossings }
  return withPlaces(best.order)

  /** All ranks in the order of an earlier search. */
  function byRank(known: ArrayLike<number>): Int32Array {
    const order = new Int32Array(size)
    let next = 0
    for (let node = 0; node < count; node++)
      if (levels.isActive[node]) order[next++] = node
    return order.sort((a, b) => rank[a] - rank[b] || known[a] - known[b])
  }

  /** The groups stay together, and few edges should run through them. */
  function* withGroups(units: SiftingUnits): Work<Float64Array> {
    let fewest = Infinity
    let best = core.order
    const cost = () => countCrossings(core.line) + units.passCost()
    const keep = () => {
      rememberAll(core.line)
      const crossings = cost()
      if (crossings >= fewest) return
      fewest = crossings
      best = core.order.slice()
    }
    const show = () => {
      core.order.set(best)
      core.order.forEach((block, at) => (core.column[block] = at))
      units.restore()
    }
    /** Groups will move for these edges, so a better order can wait. */
    const isOver = () => {
      show()
      return isDraft && units.findPasses().length > 0
    }
    if (known) {
      const middle = Float64Array.from(
        core.blocks,
        (nodes) =>
          nodes.reduce((sum, node) => sum + known[node], 0) / nodes.length
      )
      units.arrange(middle)
      yield* sift(core.order.slice(), 0, FIRST_SHARE, true)
      keep()
    }
    for (const { order } of finalists) {
      const isDone = !(yield* sift(order, GROUP_FIRST_SHAKES, FIRST_SHARE))
      keep()
      if (isDone || fewest === 0 || isOver()) break
    }
    if (fewest > 0 && !isOver()) {
      yield* sift(best, GROUP_SHAKES, 1, true)
      keep()
    }
    show()
    return withLeftOut(units)
  }

  /** Adds the nodes that `createLevels` left out, between the others. */
  function withLeftOut(units: SiftingUnits): Float64Array {
    const found = new Float64Array(count)
    const above = new Int32Array(count)
    const below = new Int32Array(count)
    for (const [from, to] of layers.edges) {
      above[to] = from
      below[from] = to
    }
    const { ownerOf } = tree!
    const { blockOf, column: columns, size: blockCount } = core
    for (let node = 0; node < count; node++) {
      if (levels.isActive[node]) {
        found[node] = columns[blockOf[node]]
        continue
      }
      const [from, to] = [above[node], below[node]]
      const own = [from, to].find(
        (end) => layers.isPlace[end] && ownerOf[end] === ownerOf[node]
      )
      const [a, b] = [columns[blockOf[from]], columns[blockOf[to]]]
      found[node] =
        own !== undefined
          ? columns[blockOf[own]]
          : units.placeBetween(
              ownerOf[node],
              blockOf[from],
              blockOf[to],
              rank[from]
            ) +
            ((a * blockCount + b) / (blockCount * blockCount) - 0.5) / 2
    }
    return found
  }

  /** Half of the starts follow the edges down, the others follow them up. */
  function* sweep(
    start: number
  ): Work<{ order: Int32Array; crossings: number }> {
    const fromTop = start % 2 === 0
    const order = firstOrder(start, fromTop)
    if (isDue()) yield
    let crossings = countCrossings(order)
    const best = { order: order.slice(), crossings }
    let idle = 0
    for (
      let pass = 0;
      pass < MAX_SWEEPS && idle < patience && best.crossings > 0;
      pass++
    ) {
      if (isDue()) yield
      if (pass >= FIRST_PASSES && best.crossings > HOPELESS * toBeat) break
      const isDown = pass % 2 === 0
      const isTurned = pass % 4 >= 2
      for (let step = 1; step < rankCount; step++)
        sortByNeighbors(
          order,
          isDown ? step : rankCount - 1 - step,
          isDown ? up : down,
          !fromTop,
          isTurned
        )
      if (isDue()) yield
      yield* exchange(order, isTurned)
      if (isDue()) yield
      crossings = countCrossings(order)
      idle = crossings < best.crossings * CLEARLY_BETTER ? 0 : idle + 1
      if (crossings >= best.crossings) continue
      best.order.set(order)
      best.crossings = crossings
    }
    return best
  }

  /** Follows the edges from each node, so that families stay together. */
  function firstOrder(start: number, fromTop: boolean): Int32Array {
    if (start > 0)
      for (let node = 0; node < count; node++)
        priority[node] = random = (random * 48271) % 2147483647
    // An edge leads to all others.
    const { start: before } = fromTop ? up : down
    const first: number[] = []
    for (let node = 0; node < count; node++)
      if (levels.isActive[node] && before[node] === before[node + 1])
        first.push(node)
    first.sort(
      (a, b) =>
        (fromTop ? rank[a] - rank[b] : rank[b] - rank[a]) ||
        priority[a] - priority[b] ||
        a - b
    )
    const order = new Int32Array(size)
    const { start: offsets, others } = fromTop ? down : up
    seen.fill(0)
    cursor.set(rankStart.subarray(0, rankCount))
    for (const root of first) {
      stack[0] = root
      let open = 1
      while (open > 0) {
        const node = stack[--open]
        if (seen[node]) continue
        seen[node] = 1
        const at = cursor[rank[node]]++
        order[at] = node
        place[node] = at - rankStart[rank[node]]
        // The one to visit first comes last.
        const bottom = open
        for (let link = offsets[node]; link < offsets[node + 1]; link++) {
          const other = others[link]
          let to = open++
          for (; to > bottom && priority[stack[to - 1]] < priority[other]; to--)
            stack[to] = stack[to - 1]
          stack[to] = other
        }
      }
    }
    return order
  }

  function rememberAll(order: Int32Array): void {
    for (let at = 0; at < rankCount; at++) remember(order, at)
  }

  function remember(order: Int32Array, at: number): void {
    const from = rankStart[at]
    for (let slot = from; slot < rankStart[at + 1]; slot++)
      place[order[slot]] = slot - from
  }

  /** Nodes without a neighbor on this side stay where they are. */
  function sortByNeighbors(
    order: Int32Array,
    at: number,
    links: Links,
    byMedian: boolean,
    isTurned: boolean
  ): void {
    const { start } = links
    const from = rankStart[at]
    const end = rankStart[at + 1]
    let found = 0
    for (let slot = from; slot < end; slot++) {
      const node = order[slot]
      if (start[node] === start[node + 1]) continue
      middle[node] = byMedian ? median(links, node) : mean(links, node)
      movable[found++] = node
    }
    const isBefore = (a: number, b: number) =>
      middle[a] < middle[b] ||
      (middle[a] === middle[b] && place[a] < place[b] !== isTurned)
    if (found > LONG_LIST)
      movable.subarray(0, found).sort((a, b) => (isBefore(a, b) ? -1 : 1))
    else
      for (let next = 1; next < found; next++) {
        const node = movable[next]
        let to = next
        for (; to > 0 && isBefore(node, movable[to - 1]); to--)
          movable[to] = movable[to - 1]
        movable[to] = node
      }
    let next = 0
    for (let slot = from; slot < end; slot++) {
      let node = order[slot]
      if (start[node] < start[node + 1]) order[slot] = node = movable[next++]
      place[node] = slot - from
    }
  }

  function mean({ start, others, weights }: Links, node: number): number {
    let sum = 0
    let total = 0
    for (let link = start[node]; link < start[node + 1]; link++) {
      sum += place[others[link]] * weights[link]
      total += weights[link]
    }
    return sum / total
  }

  /** Between two middle neighbors, it leans to the side where more are close. */
  function median(links: Links, node: number): number {
    sortLinks(links, node)
    const { start, others } = links
    const first = start[node]
    const size = start[node + 1] - first
    const half = first + (size >> 1)
    const right = place[others[half]]
    if (size % 2 === 1) return right
    const left = place[others[half - 1]]
    const spreadLeft = left - place[others[first]]
    const spreadRight = place[others[first + size - 1]] - right
    const spread = spreadLeft + spreadRight
    return spread === 0
      ? (left + right) / 2
      : (left * spreadRight + right * spreadLeft) / spread
  }

  /** Swaps neighbors in a rank as long as that removes crossings. */
  function* exchange(order: Int32Array, swapEqual: boolean): Work {
    isStale.fill(1)
    isOpen.fill(1)
    let isBetter = true
    for (let round = 0; isBetter && round < MAX_EXCHANGES; round++) {
      if (isDue()) yield
      isBetter = false
      for (let at = 0; at < rankCount; at++) {
        if (!isOpen[at]) continue
        isOpen[at] = 0
        if (!exchangeRank(order, at, swapEqual && round === 0)) continue
        isBetter = true
        for (let near = at - 1; near <= at + 1; near++)
          if (near >= 0 && near < rankCount) isOpen[near] = 1
      }
    }
  }

  /** Two neighbors only have to look again after something changed for one. */
  function exchangeRank(
    order: Int32Array,
    at: number,
    swapEqual: boolean
  ): boolean {
    const from = rankStart[at]
    const end = rankStart[at + 1]
    let isBetter = false
    let looksAgain = false
    for (let slot = from; slot < end; slot++) {
      const right = order[slot]
      const isRightStale = isStale[right] === 1
      isStale[right] = 0
      if (isRightStale) {
        sortLinks(up, right)
        sortLinks(down, right)
      }
      if (slot === from || !(looksAgain || isRightStale)) {
        looksAgain = isRightStale
        continue
      }
      const left = order[slot - 1]
      const gain = swapGain(up, left, right) + swapGain(down, left, right)
      if (gain < 0 || (gain === 0 && !swapEqual)) {
        looksAgain = isRightStale
        continue
      }
      order[slot - 1] = right
      order[slot] = left
      place[right] = slot - 1 - from
      place[left] = slot - from
      markNeighbors(left)
      markNeighbors(right)
      isStale[right] = 1
      looksAgain = true
      if (gain > 0) isBetter = true
    }
    return isBetter
  }

  function markNeighbors(node: number): void {
    for (let link = up.start[node]; link < up.start[node + 1]; link++)
      isStale[up.others[link]] = 1
    for (let link = down.start[node]; link < down.start[node + 1]; link++)
      isStale[down.others[link]] = 1
  }

  /** By place. The lists are short and mostly in order already. */
  function sortLinks({ start, others, weights }: Links, node: number): void {
    const first = start[node]
    for (let link = first + 1; link < start[node + 1]; link++) {
      const other = others[link]
      const weight = weights[link]
      const at = place[other]
      let to = link
      for (; to > first && place[others[to - 1]] > at; to--) {
        others[to] = others[to - 1]
        weights[to] = weights[to - 1]
      }
      others[to] = other
      weights[to] = weight
    }
  }

  /** Crossings between the edges of two neighbors, minus those after a swap. */
  function swapGain(
    { start, others, weights }: Links,
    left: number,
    right: number
  ): number {
    const leftEnd = start[left + 1]
    const rightStart = start[right]
    const rightEnd = start[right + 1]
    const links = leftEnd - start[left] + rightEnd - rightStart
    if (start[left] === leftEnd || rightStart === rightEnd) return 0
    work += links
    // Most nodes in a rank are places of long edges.
    if (links === 2)
      return (
        weights[start[left]] *
        weights[rightStart] *
        Math.sign(place[others[start[left]]] - place[others[rightStart]])
      )
    let total = 0
    for (let link = rightStart; link < rightEnd; link++) total += weights[link]
    let gain = 0
    let from = rightStart
    let smaller = 0
    for (let link = start[left]; link < leftEnd; link++) {
      const own = place[others[link]]
      while (from < rightEnd && place[others[from]] < own)
        smaller += weights[from++]
      let same = 0
      for (let to = from; to < rightEnd && place[others[to]] === own; to++)
        same += weights[to]
      gain += weights[link] * (2 * smaller + same - total)
    }
    return gain
  }

  /** Only counts again between ranks where something moved. */
  function countCrossings(order: Int32Array): number {
    let crossings = 0
    let hasMoved = false
    for (let at = 0; at < rankCount; at++) {
      const wasMoved = hasMoved
      hasMoved = false
      for (let slot = rankStart[at]; slot < rankStart[at + 1]; slot++) {
        if (counted[slot] !== order[slot]) hasMoved = true
        counted[slot] = order[slot]
      }
      if (at > 0 && (hasMoved || wasMoved))
        crossingsAbove[at] = countAbove(order, at)
      crossings += crossingsAbove[at]
    }
    return crossings
  }

  function countAbove(order: Int32Array, at: number): number {
    const { start, others, weights } = down
    const size = rankStart[at + 1] - rankStart[at]
    sums.fill(0, 0, size + 1)
    let crossings = 0
    let passed = 0
    for (let slot = rankStart[at - 1]; slot < rankStart[at]; slot++) {
      const first = start[order[slot]]
      const end = start[order[slot] + 1]
      // The edges of one node do not cross each other.
      for (let link = first; link < end; link++) {
        let before = 0
        for (let sum = place[others[link]] + 1; sum > 0; sum -= sum & -sum)
          before += sums[sum]
        crossings += weights[link] * (passed - before)
      }
      for (let link = first; link < end; link++) {
        passed += weights[link]
        for (let sum = place[others[link]] + 1; sum <= size; sum += sum & -sum)
          sums[sum] += weights[link]
      }
    }
    return crossings
  }

  /** Adds the ranks that `createLevels` left out. No crossing comes back. */
  function withPlaces(order: Int32Array): number[][] {
    const { isHalved, isActive } = levels
    const all = Array.from({ length: layers.rankCount }, (): number[] => [])
    for (let at = 0; at < rankCount; at++) {
      remember(order, at)
      all[isHalved ? 2 * at : at] = Array.from(
        order.subarray(rankStart[at], rankStart[at + 1])
      )
    }
    if (!isHalved) return all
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

/** The neighbors of a node are at `start[node]` up to `start[node + 1]`. */
export interface Links {
  readonly start: Int32Array
  readonly others: Int32Array
  readonly weights: Float64Array
}

interface Levels {
  readonly count: number
  readonly rankCount: number
  readonly rank: Int32Array
  /** Where the nodes of each rank begin in an order. */
  readonly rankStart: Int32Array
  readonly isPlace: ArrayLike<number | boolean>
  /** Whether a node is in one of these ranks. */
  readonly isActive: Uint8Array
  readonly isHalved: boolean
  readonly up: Links
  readonly down: Links
}

/**
 * Between two ranks of nodes there is one for edge labels. It only holds places
 * of edges, so it can wait until the end. That halves the work.
 */
function* createLevels(layers: Layers): Work<Levels> {
  const { count, rankOf, isPlace, edges } = layers
  let isHalved = true
  for (let node = 0; node < count; node++)
    if (rankOf[node] % 2 === 1 && !isPlace[node]) isHalved = false
  const rankCount = isHalved ? (layers.rankCount + 1) >> 1 : layers.rankCount
  const isActive = new Uint8Array(count)
  const rank = new Int32Array(count)
  const rankStart = new Int32Array(rankCount + 1)
  for (let node = 0; node < count; node++) {
    isActive[node] = Number(!isHalved || rankOf[node] % 2 === 0)
    rank[node] = isHalved ? rankOf[node] >> 1 : rankOf[node]
    if (isActive[node]) rankStart[rank[node] + 1]++
  }
  for (let at = 0; at < rankCount; at++) rankStart[at + 1] += rankStart[at]
  const sourceOf = new Int32Array(count)
  for (const [from, to] of edges) if (!isActive[to]) sourceOf[to] = from
  const from: number[] = []
  const to: number[] = []
  const weights: number[] = []
  for (const [source, target, weight] of edges) {
    if (!isActive[target]) continue
    from.push(isActive[source] ? source : sourceOf[source])
    to.push(target)
    weights.push(weight)
  }
  if (isDue()) yield
  const toLinks = (nodes: number[], others: number[]): Links => {
    const start = new Int32Array(count + 1)
    for (const node of nodes) start[node + 1]++
    for (let node = 0; node < count; node++) start[node + 1] += start[node]
    const next = start.slice()
    const links = {
      start,
      others: new Int32Array(nodes.length),
      weights: new Float64Array(nodes.length)
    }
    nodes.forEach((node, edge) => {
      links.others[next[node]] = others[edge]
      links.weights[next[node]++] = weights[edge]
    })
    return links
  }
  return {
    count,
    rankCount,
    rank,
    rankStart,
    isPlace,
    isActive,
    isHalved,
    up: toLinks(to, from),
    down: toLinks(from, to)
  }
}

/**
 * Returns a function that changes an order to one with fewer crossings. It
 * returns false once it did too much work to go on.
 *
 * What a block gains by passing another one only depends on the nodes in the
 * same rank. The search remembers that for every pair and corrects it after
 * each move, so a look at all places of a block is one short sum.
 */
function createSifting(
  { count, rankCount, rank, rankStart, isPlace, up, down }: Levels,
  anyOrder: Int32Array,
  maxCells: number,
  tree?: OrderTree
): {
  /** With `areBlocks`, the order is one of all blocks and not of the nodes. */
  readonly sift: (
    order: Int32Array,
    shakes: number,
    share: number,
    areBlocks?: boolean
  ) => Work<boolean>
  readonly core: SiftingCore
  readonly units: SiftingUnits | undefined
} {
  // A block is a node, or all places of a long edge. It takes one column.
  const blockOf = new Int32Array(count).fill(-1)
  const blocks: number[][] = []
  for (const first of anyOrder) {
    if (blockOf[first] >= 0) continue
    const block = [first]
    if (isPlace[first])
      for (
        let next = down.others[down.start[first]];
        isPlace[next] && (!tree || tree.ownerOf[next] === tree.ownerOf[first]);
        next = down.others[down.start[next]]
      )
        block.push(next)
    for (const node of block) blockOf[node] = blocks.length
    blocks.push(block)
  }
  const size = blocks.length
  const top = Int32Array.from(blocks, (nodes) => nodes[0])
  const bottom = Int32Array.from(blocks, (nodes) => nodes[nodes.length - 1])

  /** The blocks with an edge between a rank and the next one. */
  const gaps = Array.from({ length: rankCount - 1 }, (_, at) => {
    const from: number[] = []
    const to: number[] = []
    for (let slot = rankStart[at]; slot < rankStart[at + 1]; slot++) {
      const node = anyOrder[slot]
      for (let link = down.start[node]; link < down.start[node + 1]; link++) {
        from.push(blockOf[node])
        to.push(blockOf[down.others[link]])
      }
    }
    return Int32Array.from(new Set([...from, ...to]))
  })
  const firstGap = new Int32Array(size).fill(rankCount)
  const lastGap = new Int32Array(size).fill(-1)
  gaps.forEach((near, gap) => {
    for (const block of near) {
      firstGap[block] = Math.min(firstGap[block], gap)
      lastGap[block] = gap
    }
  })
  /** Whether edges of both blocks can meet. */
  const isNear = (block: number, other: number) =>
    other !== block &&
    firstGap[other] <= rank[bottom[block]] &&
    lastGap[other] >= rank[top[block]] - 1

  /** Blocks and groups that have to look for a better place, one bit each. */
  const unitCount = size + (tree?.parentOf.length ?? 0)
  const open = new Int32Array((unitCount + 31) >> 5)
  /** The blocks for which a move in a rank can matter. */
  const touched = Array.from({ length: rankCount }, () => open.slice())
  const touch = (unit: number, from: number, to: number) => {
    for (let at = Math.max(0, from - 1); at <= to + 1 && at < rankCount; at++)
      touched[at][unit >> 5] |= 1 << (unit & 31)
  }
  for (let block = 0; block < size; block++)
    touch(block, rank[top[block]], rank[bottom[block]])

  const order = new Int32Array(size)
  const column = new Int32Array(size)
  /** The nodes of each rank in the order of their columns. */
  const line = anyOrder.slice()
  const place = new Int32Array(count)
  /** A number for each node in its rank that never changes. */
  const index = new Int32Array(count)
  for (let at = 0; at < rankCount; at++)
    for (let slot = rankStart[at]; slot < rankStart[at + 1]; slot++)
      index[line[slot]] = slot - rankStart[at]

  /** Weight of the edge inside the own block, or 0. */
  const insideUp = new Float64Array(count)
  const insideDown = new Float64Array(count)
  for (const nodes of blocks)
    for (let at = 1; at < nodes.length; at++) {
      insideDown[nodes[at - 1]] = down.weights[down.start[nodes[at - 1]]]
      insideUp[nodes[at]] = up.weights[up.start[nodes[at]]]
    }
  /**
   * More crossings when a straight edge passes a node to the right, for those
   * with the edges above the node and those below it.
   */
  const straightUp = new Float64Array(count)
  const straightDown = new Float64Array(count)
  /** The long edges that run straight from a rank to the next one. */
  const straight = Array.from({ length: rankCount }, (): number[] => [])
  for (const nodes of blocks)
    for (const node of nodes)
      if (insideDown[node] > 0) straight[rank[node]].push(node)
  /**
   * More crossings when a block passes another one to the right. Each block has
   * a row: with a number for each node in its rank, or for all blocks when it is
   * a long edge.
   */
  const row = new Int32Array(size)
  const isLong = Uint8Array.from(blocks, (nodes) => Number(nodes.length > 1))
  let cells = 0
  let widest = 0
  for (let block = 0; block < size; block++) {
    const at = rank[top[block]]
    row[block] = cells
    cells += isLong[block] ? size : rankStart[at + 1] - rankStart[at]
  }
  for (let at = 0; at < rankCount; at++)
    widest = Math.max(widest, rankStart[at + 1] - rankStart[at])
  /** Otherwise there is only one row, written again for each look. */
  const isKept = cells <= maxCells
  const change = new Float64Array(isKept ? cells : size)
  if (!isKept) row.fill(0)
  const before = new Float64Array(widest + 1)
  /** Moves since the last state that was worth keeping. */
  const moves: number[] = []
  let isShaking = false

  let work = 0
  let random = 1
  const anyOf = <Item>(items: ArrayLike<Item>): Item => {
    random = (random * 48271) % 2147483647
    return items[random % items.length]
  }

  const core: SiftingCore = {
    size,
    blocks,
    blockOf,
    isLong,
    isPlace,
    rank,
    rankStart,
    down,
    order,
    column,
    line,
    place,
    row,
    index,
    change,
    insideDown,
    prepare: (block) => {
      if (!isKept) fillRow(block)
    },
    moveTo,
    count: (more) => {
      work += more
    },
    anyOf,
    reopen
  }
  const units = tree && createGroupUnits(tree, core)
  const improveUnit = units ? units.improve : improve
  return { sift, core, units }

  function arrange(ranks: Int32Array): void {
    const middle = new Float64Array(size)
    for (let at = 0; at < rankCount; at++) {
      const width = rankStart[at + 1] - rankStart[at]
      for (let slot = 0; slot < width; slot++) {
        const block = blockOf[ranks[rankStart[at] + slot]]
        middle[block] += (slot + 0.5) / width / blocks[block].length
      }
    }
    if (units) {
      units.arrange(middle)
      return
    }
    order.forEach((_, at) => (order[at] = at))
    order.sort((a, b) => middle[a] - middle[b] || a - b)
  }

  function* sift(
    ranks: Int32Array,
    shakes: number,
    share: number,
    areBlocks = false
  ): Work<boolean> {
    if (areBlocks) order.set(ranks)
    else arrange(ranks)
    const next = rankStart.slice()
    order.forEach((block, at) => {
      column[block] = at
      for (const node of blocks[block]) {
        place[node] = next[rank[node]]++
        line[place[node]] = node
      }
    })
    if (isDue()) yield
    for (const node of line) {
      straightUp[node] = pullOf(up, node)
      straightDown[node] = pullOf(down, node)
    }
    units?.restore()
    for (let unit = 0; unit < unitCount; unit++) {
      if (isDue()) yield
      if (isKept && unit < size) fillRow(unit)
    }
    // Whole groups first. Else their nodes settle in an order of the groups
    // that is not good yet.
    if (units) {
      openFrom(size)
      yield* settle(1, size)
    }
    openFrom(0)
    yield* settle()
    yield* shake(shakes, share)
    isShaking = false
    if (!units) ranks.set(line)
    return work <= MAX_SIFT_WORK
  }

  /** How many neighbors are right of a node, minus those on its left. */
  function pullOf({ start, others, weights }: Links, node: number): number {
    const own = column[blockOf[node]]
    let pull = 0
    for (let link = start[node]; link < start[node + 1]; link++)
      pull += weights[link] * Math.sign(column[blockOf[others[link]]] - own)
    return pull
  }

  function fillRow(block: number): void {
    const from = row[block]
    const at = rank[top[block]]
    const width = isLong[block] ? size : rankStart[at + 1] - rankStart[at]
    change.fill(0, from, from + width)
    addEnds(up, top[block], at - 1)
    addEnds(down, bottom[block], rank[bottom[block]] + 1)
    for (const node of isLong[block] ? blocks[block] : []) {
      const end = rankStart[rank[node] + 1]
      for (let slot = rankStart[rank[node]]; slot < end; slot++) {
        const other = line[slot]
        if (other !== node)
          change[from + blockOf[other]] +=
            insideUp[node] * straightUp[other] +
            insideDown[node] * straightDown[other]
      }
    }
  }

  /** Where the row of a block tells what it costs to pass a node. */
  function cellOf(block: number, other: number): number {
    return row[block] + (isLong[block] ? blockOf[other] : index[other])
  }

  /** Adds the edges from an end of a block to nodes in the rank `far`. */
  function addEnds(
    { start, others, weights }: Links,
    node: number,
    far: number
  ): void {
    if (start[node] === start[node + 1]) return
    const first = rankStart[far]
    const width = rankStart[far + 1] - first
    before.fill(0, 0, width + 1)
    for (let link = start[node]; link < start[node + 1]; link++)
      before[place[others[link]] - first + 1] += weights[link]
    for (let at = 0; at < width; at++) before[at + 1] += before[at]
    const total = before[width]
    const end = rankStart[rank[node] + 1]
    for (let slot = rankStart[rank[node]]; slot < end; slot++) {
      const other = line[slot]
      if (other === node) continue
      let sum = 0
      for (let link = start[other]; link < start[other + 1]; link++) {
        const at = place[others[link]] - first
        sum += weights[link] * (before[at] + before[at + 1] - total)
      }
      work += 1 + start[other + 1] - start[other]
      change[cellOf(blockOf[node], other)] += sum
    }
    work += width
  }

  function openFrom(first: number): void {
    for (let unit = first; unit < unitCount; unit++)
      open[unit >> 5] |= 1 << (unit & 31)
  }

  /** Moves blocks as long as that helps. Returns the change in crossings. */
  function* settle(rounds = MAX_SIFTS, first = 0): Work<number> {
    let total = 0
    for (let round = 0; round < rounds; round++) {
      const before = total
      for (let word = 0; word < open.length; word++)
        // A move can open blocks before this one. They wait for the next round.
        for (let rest = open[word]; rest !== 0;) {
          if (work > MAX_SIFT_WORK) return total
          if (isDue()) yield
          const bit = 31 - Math.clz32(rest & -rest)
          const unit = 32 * word + bit
          if (unit >= first) total += improveUnit(unit)
          open[word] &= ~(1 << bit)
          rest = bit === 31 ? 0 : open[word] & (-1 << (bit + 1))
        }
      if (total === before) break
    }
    return total
  }

  /**
   * No single move helps any more. So a few blocks near a crossing go to any
   * place there, and the others follow. What leads to more crossings is taken
   * back.
   */
  function* shake(shakes: number, share: number): Work {
    const more =
      tree && share === 1
        ? 1
        : Math.min(MOST_SHAKES, Math.max(1, SMALL_SIZE / size))
    const limit =
      work +
      share *
        Math.min(
          tree ? GROUP_SHAKE_WORK : MAX_SHAKE_WORK,
          SHAKE_WORK * size * more
        )
    isShaking = true
    const kept = open.slice()
    // With open groups, a copy of few numbers is quicker than all moves back.
    const states = [
      order,
      column,
      line,
      place,
      straightUp,
      straightDown,
      change
    ]
    const copies =
      tree && change.length <= MAX_COPIED ? states.map((s) => s.slice()) : []
    let spots = findCrossings()
    for (
      let fails = 0;
      fails < shakes * more && work < limit && spots.length > 0;
    ) {
      if (isDue()) yield
      const { crossed, near } = anyOf(spots)
      moves.length = 0
      let changed = 0
      for (let count = 0; count < SHAKEN; count++)
        changed += units
          ? units.movePast(anyOf(crossed))
          : movePast(anyOf(count < AIMED ? crossed : near), anyOf(near))
      changed += yield* settle()
      work += size
      fails++
      if (changed <= 0) {
        kept.set(open)
        copies.forEach((copy, at) => copy.set(states[at]))
        if (changed === 0) continue
        fails = 0
        spots = findCrossings()
        continue
      }
      copies.forEach((copy, at) => states[at].set(copy))
      while (copies.length === 0 && moves.length > 0) {
        const to = moves.pop()!
        moveTo(moves.pop()!, to)
        moves.length -= 2
      }
      units?.restore()
      open.set(kept)
    }
  }

  /** The gaps with crossings, and the blocks whose edges cross there. */
  function findCrossings(): { crossed: number[]; near: Int32Array }[] {
    const { start, others } = down
    const spots: { crossed: number[]; near: Int32Array }[] = []
    gaps.forEach((near, gap) => {
      const crossed = new Set<number>()
      const mark = (node: number, other: number) =>
        crossed.add(blockOf[node]).add(blockOf[other])
      // An edge crosses another one if one that starts before it ends after it.
      let last = -1
      for (let slot = rankStart[gap]; slot < rankStart[gap + 1]; slot++) {
        const node = line[slot]
        let next = last
        for (let link = start[node]; link < start[node + 1]; link++) {
          const at = place[others[link]]
          if (at < last) mark(node, others[link])
          next = Math.max(next, at)
        }
        last = next
      }
      let first = Infinity
      for (let slot = rankStart[gap + 1] - 1; slot >= rankStart[gap]; slot--) {
        const node = line[slot]
        let next = first
        for (let link = start[node]; link < start[node + 1]; link++) {
          const at = place[others[link]]
          if (at > first) mark(node, others[link])
          next = Math.min(next, at)
        }
        first = next
      }
      if (crossed.size > 0) spots.push({ crossed: [...crossed], near })
    })
    for (const crossed of units?.findPasses() ?? [])
      for (let i = 0; i < PASS_SPOTS; i++) spots.push({ crossed, near: order })
    work += up.others.length
    return spots
  }

  /**
   * Moves a block to the place with the fewest crossings. Of equal places, the
   * closest one keeps the picture calm. Returns the change in crossings.
   */
  function improve(block: number): number {
    if (!isKept) fillRow(block)
    const from = row[block]
    const node = top[block]
    const old = column[block]
    let left = old
    let right = old
    let fewestLeft = 0
    let fewestRight = 0
    let crossings = 0
    if (isLong[block]) {
      work += size
      for (let at = old - 1; at >= 0; at--) {
        crossings -= change[from + order[at]]
        if (crossings >= fewestLeft) continue
        fewestLeft = crossings
        left = at
      }
      crossings = 0
      for (let at = old + 1; at < size; at++) {
        crossings += change[from + order[at]]
        if (crossings >= fewestRight) continue
        fewestRight = crossings
        right = at
      }
    } else {
      const start = rankStart[rank[node]]
      const end = rankStart[rank[node] + 1]
      work += end - start
      for (let slot = place[node] - 1; slot >= start; slot--) {
        crossings -= change[from + index[line[slot]]]
        if (crossings >= fewestLeft) continue
        fewestLeft = crossings
        left = column[blockOf[line[slot]]]
      }
      crossings = 0
      for (let slot = place[node] + 1; slot < end; slot++) {
        crossings += change[from + index[line[slot]]]
        if (crossings >= fewestRight) continue
        fewestRight = crossings
        right = column[blockOf[line[slot]]]
      }
    }
    const fewest = Math.min(fewestLeft, fewestRight)
    if (fewest === 0) return 0
    const goesLeft =
      fewestLeft < fewestRight ||
      (fewestLeft === fewestRight && isCloser(block, left, right))
    moveTo(block, goesLeft ? left : right)
    return fewest
  }

  /** Whether fewer blocks that matter are on the way to the left. */
  function isCloser(block: number, left: number, right: number): boolean {
    let difference = 0
    for (let at = left; at <= right; at++)
      if (isNear(block, order[at])) difference += at < column[block] ? 1 : -1
    return difference <= 0
  }

  /** Moves a block past another one. Returns the change in crossings. */
  function movePast(block: number, target: number): number {
    const old = column[block]
    const to = column[target]
    if (!isKept) fillRow(block)
    const step = to < old ? -1 : 1
    const from = row[block]
    let difference = 0
    if (isLong[block])
      for (let at = old; at !== to;)
        difference += change[from + order[(at += step)]]
    else {
      const start = rankStart[rank[top[block]]]
      const end = rankStart[rank[top[block]] + 1]
      let slot = place[top[block]] + step
      for (; slot >= start && slot < end; slot += step) {
        if ((column[blockOf[line[slot]]] - to) * step > 0) break
        difference += change[from + index[line[slot]]]
      }
    }
    moveTo(block, to)
    return step * difference
  }

  function moveTo(block: number, to: number): void {
    const old = column[block]
    const step = to < old ? -1 : 1
    moves.push(block, old)
    const from = rank[top[block]] - 1
    turnStraight(up, straightUp, straightDown, from, top[block], to, step)
    const last = rank[bottom[block]]
    turnStraight(down, straightDown, straightUp, last, bottom[block], to, step)
    for (const node of blocks[block]) {
      const at = rank[node]
      const start = rankStart[at]
      const end = rankStart[at + 1]
      let slot = place[node]
      for (; slot + step >= start && slot + step < end; slot += step) {
        const other = line[slot + step]
        if ((column[blockOf[other]] - to) * step > 0) break
        if (isKept) {
          turnRows(up, insideUp, node, other, step)
          turnRows(down, insideDown, node, other, step)
        }
        line[slot] = other
        place[other] = slot
      }
      line[slot] = node
      place[node] = slot
      if (tree && isKept) continue
      const blocks = touched[at]
      for (let word = 0; word < open.length; word++) open[word] |= blocks[word]
    }
    if (tree && !isKept && !isShaking) openFrom(size)
    for (let at = old; at !== to; at += step) {
      order[at] = order[at + step]
      column[order[at]] = at
    }
    order[to] = block
    column[block] = to
  }

  /** With groups, only those look again for which a number changed. */
  function reopen(unit: number): void {
    const { around } = units!
    // A shake changes little for the groups around, and to look at a whole
    // group again takes long.
    for (let at = unit; at !== size; at = isShaking ? size : size + around[at])
      open[at >> 5] |= 1 << (at & 31)
  }

  /** A node passes the other end of some of its edges. */
  function turnStraight(
    { start, others, weights }: Links,
    own: Float64Array,
    opposite: Float64Array,
    gap: number,
    node: number,
    to: number,
    step: number
  ): void {
    const old = column[blockOf[node]]
    for (let link = start[node]; link < start[node + 1]; link++) {
      const at = column[blockOf[others[link]]]
      if ((at - old) * step < 0 || (at - to) * step > 0) continue
      const turned = 2 * step * weights[link]
      own[node] -= turned
      opposite[others[link]] += turned
      if (!isKept) continue
      for (const long of straight[gap]) {
        const from = row[blockOf[long]]
        if (tree) reopen(blockOf[long])
        change[from + blockOf[node]] -= turned * insideDown[long]
        change[from + blockOf[others[link]]] += turned * insideDown[long]
      }
    }
  }

  /** A node passes another one, so their edges cross in the other case now. */
  function turnRows(
    { start, others, weights }: Links,
    inside: Float64Array,
    node: number,
    other: number,
    step: number
  ): void {
    const first = start[other]
    const end = start[other + 1]
    if (first === end) return
    for (let link = start[node]; link < start[node + 1]; link++) {
      const own = others[link]
      const weight = 2 * step * weights[link]
      if (tree) reopen(blockOf[own])
      for (let far = first; far < end; far++) {
        const otherEnd = others[far]
        if (own === otherEnd) continue
        const turned = weight * weights[far]
        if (tree) reopen(blockOf[otherEnd])
        if (inside[node] === 0) change[cellOf(blockOf[own], otherEnd)] -= turned
        if (inside[other] === 0)
          change[cellOf(blockOf[otherEnd], own)] += turned
      }
      work += end - first
    }
  }
}
