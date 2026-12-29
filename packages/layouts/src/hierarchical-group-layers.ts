import type { GroupBranch } from './hierarchical-groups.js'
import { groupedPairs } from './hierarchical-order.js'
import { keepPairs, type RulePair } from './hierarchical-rules.js'
import { isDue, type Work } from './slices.js'
import { tighten, type TightenGap } from './hierarchical-tighten.js'
import type { LayoutPadding } from './types.js'

/** Room between the box of a group and whatever is next to it. */
export const BOX_GAP = 20
/** Looked at edges, after which the order is good enough. */
const MAX_WORK = 6_000_000
/** How many crossings are as bad as an edge through a foreign group. */
const GROUP_COST = 6
/** Passes over all units. Most graphs need fewer. */
const MAX_ROUNDS = 12
/** How much an edge resists a bend: at a node, next to one, and in between. */
const STRAIGHTNESS = [1, 2, 6]
/** Holds the sides of a group together. */
const GROUP_PULL = 1
/** Holds parts together that nothing else connects. */
const PART_PULL = 0.01

/** A node, or a place that an edge takes on its way. */
interface Item {
  readonly key: string
  readonly width: number
  readonly rank: number
  readonly isDummy: boolean
  order: number
  x: number
  /** For a group that is one node here: the border that its size includes. */
  readonly room?: LayoutPadding | undefined
}

interface Link<Node> {
  readonly source: Node
  readonly target: Node
  readonly weight: number
}

/** A long edge with its places from the source to the target. */
interface Way<Node> {
  readonly edge: { readonly source: Node; readonly target: Node }
  readonly places: readonly Node[]
}

export interface GroupLayerOptions {
  /** The key of a node in the tree. */
  readonly nodeKey: (key: string) => string
  /** Whether `order` already is the best one, for the nodes of all ranks. */
  readonly isOrdered?: boolean
  readonly nodeGap: number
  readonly edgeGap: number
  /** The sides of a group across the ranks. */
  readonly sides: readonly ['left' | 'top', 'right' | 'bottom']
  readonly previousPlace?: ((key: string) => number | undefined) | undefined
  /** A place for all others between them, in the same units. */
  readonly guessedPlaces?: ReadonlyMap<string, number | undefined> | undefined
  /** Nodes that keep this order wherever they share a rank. */
  readonly order?: readonly (readonly string[])[] | undefined
}

/** Which group every node and every place of an edge belongs to. */
export interface GroupOwners {
  /** The space around all groups comes first, and inner groups after outer. */
  readonly branches: readonly Branch[]
  readonly owner: readonly Branch[]
}

/** An open group, or the space around all groups. */
export interface Branch {
  readonly group: GroupBranch
  readonly parent: Branch | undefined
  readonly depth: number
  /** The ranks of its first and last node. */
  first: number
  last: number
  units: Unit[]
}

/** A number to place, with half its width, first with the gap beside it. */
type Place = readonly [number: number, room: number, half: number]

/**
 * What has one place among its neighbors in all ranks: a node, a whole group,
 * or an edge on its way past them.
 */
interface Unit {
  readonly of: Branch | number
  first: number
  last: number
  /** The items in each rank from `first` on, in order. */
  cells: number[][]
  /** Where it was in the last picture, if it was there. */
  known?: number
  at: number
}

/** Sorts nodes and places of edges into groups. */
export function findOwners<Node extends Item>(
  nodes: readonly Node[],
  ways: readonly Way<Node>[],
  tree: GroupBranch,
  nodeKey: (key: string) => string
): GroupOwners {
  const count = nodes.length
  const indexes = new Map(nodes.map((node, index) => [node, index]))
  const rankCount =
    nodes.reduce((most, { rank }) => Math.max(most, rank), 0) + 1

  const branches: Branch[] = []
  const owner = new Array<Branch>(count)
  const byKey = new Map(
    nodes.flatMap((node, index) =>
      node.isDummy ? [] : [[nodeKey(node.key), index] as const]
    )
  )
  const root = createBranch(tree, undefined)
  root.first = 0
  root.last = rankCount - 1

  function createBranch(
    group: GroupBranch,
    parent: Branch | undefined
  ): Branch {
    const branch: Branch = {
      group,
      parent,
      depth: parent ? parent.depth + 1 : 0,
      first: Infinity,
      last: -Infinity,
      units: []
    }
    branches.push(branch)
    for (const key of group.nodeKeys) {
      const index = byKey.get(key)!
      owner[index] = branch
      include(nodes[index].rank, nodes[index].rank)
    }
    for (const inner of group.groups) {
      const child = createBranch(inner, branch)
      include(child.first, child.last)
    }
    return branch

    function include(first: number, last: number): void {
      branch.first = Math.min(branch.first, first)
      branch.last = Math.max(branch.last, last)
    }
  }

  // An edge stays in its group as long as the group reaches, and enters the
  // next one where that begins.
  for (const { edge, places } of ways) {
    const from = owner[indexes.get(edge.source)!]
    const to = owner[indexes.get(edge.target)!]
    const around = common(from, to)
    const reach = (branch: Branch, rank: number): Branch => {
      let at = branch
      while (at !== around && (rank < at.first || rank > at.last))
        at = at.parent!
      return at
    }
    for (const place of places) {
      const leaving = reach(from, place.rank)
      const entering = reach(to, place.rank)
      const isEntering =
        leaving === around ||
        (entering !== around && 2 * place.rank > leaving.last + entering.first)
      owner[indexes.get(place)!] = isEntering ? entering : leaving
    }
  }
  function common(a: Branch, b: Branch): Branch {
    while (a !== b)
      if (a.depth >= b.depth) a = a.parent!
      else b = b.parent!
    return a
  }
  return { branches, owner }
}

/**
 * Orders the nodes of every rank and places them across, so that every open
 * group gets a box of its own.
 *
 * A group, a node and the way of an edge past others count as one unit each.
 * The units of a group have one order for all ranks, so nothing changes sides
 * with a group that it passes, and no edge has to run through a foreign one.
 * Moving one unit after another to its best place removes crossings ("Global
 * sifting" by Bachmaier, Brunner and Gleißner). The places across are then as
 * close as the order allows, with the sides of the groups as items of their own.
 */
export function* placeGroups<Node extends Item>(
  nodes: readonly Node[],
  links: readonly Link<Node>[],
  ways: readonly Way<Node>[],
  owners: GroupOwners,
  options: GroupLayerOptions
): Work {
  const { nodeKey, previousPlace, guessedPlaces } = options
  const { branches, owner } = owners
  const root = branches[0]
  const count = nodes.length
  const indexes = new Map(nodes.map((node, index) => [node, index]))
  const rankCount = root.last + 1
  const byKey = new Map(
    nodes.flatMap((node, index) =>
      node.isDummy ? [] : [[nodeKey(node.key), index] as const]
    )
  )

  /** Neighbors in the rank before and after, with the weight of the edge. */
  const above = nodes.map((): number[] => [])
  const below = nodes.map((): number[] => [])
  for (const { source, target } of links) {
    const [from, to] = [indexes.get(source)!, indexes.get(target)!]
    below[from].push(to)
    above[to].push(from)
  }

  // The order without groups is a good start.
  const sizes = new Array<number>(rankCount).fill(0)
  for (const { rank } of nodes) sizes[rank] += 1
  const start = Float64Array.from(nodes, ({ key, rank, order }) =>
    options.isOrdered
      ? order
      : guessedPlaces
        ? (guessedPlaces.get(key) ?? Number.MAX_SAFE_INTEGER)
        : (order + 0.5) / sizes[rank]
  )
  const unitOf = new Map<Branch | number, Unit>()
  const createUnit = (of: Branch | number, items: readonly number[]): Unit => {
    const unit: Unit = {
      of,
      first: Infinity,
      last: -Infinity,
      cells: [],
      at: 0
    }
    if (typeof of === 'number')
      for (const item of items) {
        unit.first = Math.min(unit.first, nodes[item].rank)
        unit.last = Math.max(unit.last, nodes[item].rank)
      }
    else [unit.first, unit.last] = [of.first, of.last]
    unit.cells = Array.from({ length: unit.last - unit.first + 1 }, () => [])
    unitOf.set(of, unit)
    if (typeof of === 'number') {
      for (const item of items)
        unit.cells[nodes[item].rank - unit.first].push(item)
      unit.at = options.isOrdered
        ? start[items[0]]
        : mean(items.map((item) => start[item]))
      if (previousPlace) unit.known = previousPlace(nodes[of].key)
    }
    return unit
  }
  for (const [index, node] of nodes.entries())
    if (!node.isDummy) owner[index].units.push(createUnit(index, [index]))
  for (const { places } of ways) {
    let run: number[] = []
    for (const place of places) {
      const index = indexes.get(place)!
      if (run.length > 0 && owner[run[0]] !== owner[index]) {
        owner[run[0]].units.push(createUnit(run[0], run))
        run = []
      }
      run.push(index)
    }
    if (run.length > 0) owner[run[0]].units.push(createUnit(run[0], run))
  }
  // Inner groups come after the groups around them.
  for (const branch of [...branches].reverse()) {
    const unit = createUnit(branch, [])
    const { units } = branch
    const known = units.flatMap(({ known }) => known ?? [])
    if (known.length > 0) unit.known = mean(known)
    const own = units.filter(
      ({ of }) => typeof of !== 'number' || !nodes[of].isDummy
    )
    unit.at = options.isOrdered
      ? units.reduce((least, { at }) => Math.min(least, at), Infinity)
      : (unit.known ?? mean(own.map(({ at }) => at)))
    branch.parent?.units.push(unit)
  }
  if (isDue()) yield

  const fixed = new Set<string>()
  const ids = new Map([...unitOf.values()].map((unit, id) => [unit, id]))
  const pairId = (a: Unit, b: Unit) => `${ids.get(a)} ${ids.get(b)}`
  const pairs: readonly RulePair<Branch | number>[] = options.order?.length
    ? groupedPairs<Branch | number>(
        options.order.map((list) =>
          list.flatMap((key) => byKey.get(nodeKey(key)) ?? [])
        ),
        (id) => {
          const branch = typeof id === 'number' ? owner[id] : id.parent
          return branch === root ? undefined : branch
        },
        (id) => nodes[id as number].rank
      )
    : []
  const rules = pairs.map(([a, b]): RulePair<Unit> => {
    const pair = [unitOf.get(a)!, unitOf.get(b)!] as const
    fixed.add(pairId(...pair))
    return pair
  })
  for (const branch of branches) {
    branch.units.sort((a, b) => a.at - b.at || a.first - b.first)
    if (rules.length > 0) branch.units = keepPairs(branch.units, rules)
  }
  /** Whether two units have to stay in this order. */
  const isFixed = (left: Unit, right: Unit): boolean =>
    (left.known !== undefined && right.known !== undefined) ||
    (fixed.size > 0 && fixed.has(pairId(left, right)))

  /** The place of every item in its rank. */
  const place = new Int32Array(count)
  const collect = (branch: Branch): number[][] => {
    const unit = unitOf.get(branch)!
    unit.cells.forEach((cell) => (cell.length = 0))
    for (const inner of branch.units) {
      if (typeof inner.of !== 'number') collect(inner.of)
      inner.cells.forEach((cell, at) =>
        unit.cells[inner.first + at - unit.first].push(...cell)
      )
    }
    return unit.cells
  }
  const ranks = collect(root)
  for (const rank of ranks) rank.forEach((item, at) => (place[item] = at))

  let work = 0
  const sorted = (cell: readonly number[], near: readonly number[][]) => {
    const places: number[] = []
    for (const item of cell)
      for (const other of near[item]) places.push(place[other])
    work += places.length
    return places.length > 1 ? places.sort((a, b) => a - b) : places
  }
  /** Edges from the cell to items that have their place in this range. */
  const countWithin = (
    places: readonly number[],
    cell: readonly number[] | undefined
  ) => {
    if (!cell?.length || places.length === 0) return 0
    const low = place[cell[0]]
    const high = place[cell[cell.length - 1]]
    let within = 0
    for (const at of places) if (at >= low && at <= high) within += 1
    return within
  }
  /** Edges of the left unit that get to pass the right one, minus those now. */
  const passing = (
    places: readonly number[],
    group: readonly number[] | undefined,
    own: readonly number[] | undefined,
    isLeft: boolean
  ): number => {
    if (!group?.length || places.length === 0) return 0
    const low = place[group[0]]
    const high = place[group[group.length - 1]]
    let before = 0
    let after = 0
    for (const at of places)
      if (at < low) before += 1
      else if (at > high) after += 1
    // Edges inside the unit stay on its side.
    const inner = countWithin(places, own)
    return isLeft ? before - inner - after : after - inner - before
  }
  /** Crossings that go away when two neighboring units change places. */
  const gainOf = (left: Unit, right: Unit): number => {
    const from = Math.max(left.first, right.first)
    const to = Math.min(left.last, right.last)
    // Two edges that run side by side can only cross where one of them ends.
    const isPlain = typeof left.of === 'number' && typeof right.of === 'number'
    let gain = 0
    for (let rank = from; rank <= to; rank += 1) {
      const a = left.cells[rank - left.first]
      const b = right.cells[rank - right.first]
      if (a.length === 0 || b.length === 0) continue
      for (let step = -1; step <= 1; step += 2) {
        if (isPlain && rank !== (step < 0 ? from : to)) continue
        const near = step < 0 ? above : below
        const ofA = sorted(a, near)
        const ofB = sorted(b, near)
        const nextA = left.cells[rank + step - left.first]
        const nextB = right.cells[rank + step - right.first]
        if (typeof right.of !== 'number')
          gain -= GROUP_COST * passing(ofA, nextB, nextA, true)
        if (typeof left.of !== 'number')
          gain -= GROUP_COST * passing(ofB, nextA, nextB, false)
        if (ofA.length === 0 || ofB.length === 0) continue
        gain += swapGain(ofA, ofB)
        // Edges that move at both ends cross as often as before.
        gain +=
          countWithin(ofA, nextA) * countWithin(ofB, nextB) -
          countWithin(ofA, nextB) * countWithin(ofB, nextA)
      }
    }
    return gain
  }
  const swap = (units: Unit[], at: number): void => {
    const [left, right] = [units[at], units[at + 1]]
    units[at] = right
    units[at + 1] = left
    const from = Math.max(left.first, right.first)
    const to = Math.min(left.last, right.last)
    for (let rank = from; rank <= to; rank += 1) {
      const a = left.cells[rank - left.first]
      const b = right.cells[rank - right.first]
      for (const item of a) place[item] += b.length
      for (const item of b) place[item] -= a.length
    }
  }
  const meets = (a: Unit, b: Unit) => a.first <= b.last && b.first <= a.last

  /** Moves a unit past others to the place with the fewest crossings. */
  const sift = (units: Unit[], unit: Unit): number => {
    const origin = units.indexOf(unit)
    let at = origin
    let best = origin
    let gain = 0
    let most = 0
    for (; at > 0; at -= 1) {
      const other = units[at - 1]
      if (meets(other, unit)) {
        if (isFixed(other, unit)) break
        gain += gainOf(other, unit)
      }
      swap(units, at - 1)
      if (gain > most) [most, best] = [gain, at - 1]
    }
    for (; at < origin; at += 1) swap(units, at)
    gain = 0
    for (; at < units.length - 1; at += 1) {
      const other = units[at + 1]
      if (meets(unit, other)) {
        if (isFixed(unit, other)) break
        gain += gainOf(unit, other)
      }
      swap(units, at)
      if (gain > most) [most, best] = [gain, at + 1]
    }
    for (; at > best; at -= 1) swap(units, at - 1)
    for (; at < best; at += 1) swap(units, at)
    return most
  }

  for (
    let round = 0;
    !options.isOrdered && round < MAX_ROUNDS && work < MAX_WORK;
    round += 1
  ) {
    let gain = 0
    for (const { units } of branches)
      for (const unit of [...units].sort((a, b) => a.first - b.first)) {
        if (units.length < 2 || work > MAX_WORK) break
        if (isDue()) yield
        gain += sift(units, unit)
      }
    if (gain === 0) break
    // The places are up to date, but not the order inside the groups.
    for (const { of } of root.units) if (typeof of !== 'number') collect(of)
  }
  collect(root)

  for (const rank of ranks) rank.forEach((item, at) => (nodes[item].order = at))
  // First with every long edge as one straight piece, which is quick. From
  // there, it takes few steps until each of its places is where it is best.
  /** The sides of the groups after the first time. */
  let sides = new Float64Array(0)
  yield* placeAcrossGroups(true)
  yield* placeAcrossGroups(false)

  /**
   * The items of long edges with other neighbors than the item before. All
   * others are best in line with it, so both can share a number.
   */
  function findSplits(): Set<number> {
    const splits = new Set<number>()
    for (const branch of branches) {
      const rows = Array.from({ length: rankCount }, (): Unit[] => [])
      for (const unit of branch.units)
        for (let rank = unit.first; rank <= unit.last; rank += 1)
          rows[rank].push(unit)
      for (let rank = 1; rank < rankCount; rank += 1) {
        const above = rows[rank - 1]
        const row = rows[rank]
        const at = new Map(above.map((unit, index) => [unit, index]))
        // Between two groups, one other neighbor moves the whole run.
        for (let first = 0; first < row.length;) {
          let last = first
          const shift = (at.get(row[first]) ?? NaN) - first
          while (last < row.length && typeof row[last].of === 'number')
            last += 1
          if (last === first) {
            first += 1
            continue
          }
          let isSame =
            row[first - 1] === above[first - 1 + shift] &&
            row[last] === above[last + shift]
          for (let index = first; isSame && index < last; index += 1)
            isSame = row[index] === above[index + shift]
          if (!isSame)
            for (let index = first; index < last; index += 1)
              splits.add(row[index].cells[rank - row[index].first][0])
          first = last
        }
      }
    }
    return splits
  }

  function* placeAcrossGroups(isStiff: boolean): Work {
    const [low, high] = options.sides
    const boxes = branches.filter((branch) => branch !== root)
    // A long edge has the same neighbors on its whole way, so it can stay
    // straight as one. Each node, place and side of a group gets a number.
    const splits = isStiff ? new Set<number>() : findSplits()
    const numberOf = new Int32Array(count)
    let total = 0
    for (const { units } of branches)
      for (const { of, cells } of units) {
        if (typeof of !== 'number') continue
        cells.forEach(([item], at) => {
          if (at === 0 || (!isStiff && splits.has(item))) total += 1
          numberOf[item] = total - 1
        })
      }
    const sideOf = new Map(
      boxes.map((branch, index) => [branch, total + 2 * index])
    )
    total += 2 * boxes.length
    /** The same two are neighbors in many ranks. The widest gap counts. */
    const widest = new Map<number, number>()
    const addGap = (left: number, right: number, distance: number): void => {
      const pair = left * total + right
      widest.set(pair, Math.max(widest.get(pair) ?? 0, distance))
    }
    const half = (item: number) => nodes[item].width / 2
    const gapOf = (item: number) =>
      (nodes[item].isDummy ? options.edgeGap : options.nodeGap) / 2
    for (const branch of branches) {
      const box = sideOf.get(branch)
      const { padding } = branch.group
      const last = new Array<Place | undefined>(rankCount)
      for (const unit of branch.units)
        for (let rank = unit.first; rank <= unit.last; rank += 1) {
          let from: Place
          let to: Place
          if (typeof unit.of === 'number') {
            const item = unit.cells[rank - unit.first][0]
            const number = numberOf[item]
            from = to = [number, half(item) + gapOf(item), half(item)]
          } else {
            const inner = sideOf.get(unit.of)!
            from = [inner, BOX_GAP / 2, 0]
            to = [inner + 1, BOX_GAP / 2, 0]
          }
          const before = last[rank]
          if (before) addGap(before[0], from[0], before[1] + from[1])
          else if (box !== undefined) addGap(box, from[0], from[2])
          last[rank] = to
        }
      if (box === undefined) continue
      last.forEach((item) => {
        if (item) addGap(item[0], box + 1, item[2])
      })
      // The box is measured from all nodes in it, not from the boxes inside.
      unitOf.get(branch)!.cells.forEach((cell) => {
        const own = cell.filter((item) => !nodes[item].isDummy)
        own.forEach((item, at) => {
          const { room } = nodes[item]
          if (at === 0 || room)
            addGap(
              box,
              numberOf[item],
              half(item) + Math.max(0, padding[low] - (room?.[low] ?? 0))
            )
          if (at === own.length - 1 || room)
            addGap(
              numberOf[item],
              box + 1,
              half(item) + Math.max(0, padding[high] - (room?.[high] ?? 0))
            )
        })
      })
    }
    const gaps = Array.from(widest, ([pair, distance]): TightenGap => ({
      left: Math.floor(pair / total),
      right: pair % total,
      distance
    }))
    const pulls = [
      ...links.flatMap(({ source, target }) => {
        const a = numberOf[indexes.get(source)!]
        const b = numberOf[indexes.get(target)!]
        const bends = Number(source.isDummy) + Number(target.isDummy)
        return a === b ? [] : { a, b, weight: STRAIGHTNESS[bends] }
      }),
      ...boxes.map((branch) => {
        const a = sideOf.get(branch)!
        return { a, b: a + 1, weight: GROUP_PULL }
      })
    ]
    const part = Int32Array.from({ length: total }, (_, index) => index)
    const find = (item: number): number => {
      while (part[item] !== item) item = part[item] = part[part[item]]
      return item
    }
    for (const { left, right } of gaps) part[find(left)] = find(right)
    for (const { a, b } of pulls) part[find(a)] = find(b)
    for (let item = 1; item < total; item += 1) {
      if (find(item) === find(0)) continue
      part[find(item)] = find(0)
      pulls.push({ a: 0, b: item, weight: PART_PULL })
    }
    if (isDue()) yield
    const x = isStiff ? middlePlaces(total, gaps) : new Float64Array(total)
    if (!isStiff) {
      nodes.forEach((node, index) => (x[numberOf[index]] = node.x))
      sides.forEach((side, at) => (x[total - sides.length + at] = side))
    }
    if (isDue()) yield
    yield* tighten({ count: total, links: pulls, gaps }, x)
    nodes.forEach((node, index) => (node.x = x[numberOf[index]]))
    sides = x.slice(total - 2 * boxes.length)
  }
}

/** Places that keep all gaps: the middle between far left and far right. */
function middlePlaces(
  count: number,
  gaps: readonly TightenGap[]
): Float64Array {
  const after = Array.from({ length: count }, (): TightenGap[] => [])
  const waiting = new Int32Array(count)
  for (const gap of gaps) {
    after[gap.left].push(gap)
    waiting[gap.right] += 1
  }
  const sequence: number[] = []
  for (let item = 0; item < count; item += 1)
    if (waiting[item] === 0) sequence.push(item)
  const least = new Float64Array(count)
  for (const item of sequence)
    for (const { right, distance } of after[item]) {
      least[right] = Math.max(least[right], least[item] + distance)
      if (--waiting[right] === 0) sequence.push(right)
    }
  if (sequence.length < count)
    throw new Error('The order of the groups contradicts itself.')
  const width = least.reduce((most, x) => Math.max(most, x), 0)
  const most = new Float64Array(count).fill(width)
  for (const item of sequence.reverse())
    for (const { right, distance } of after[item])
      most[item] = Math.min(most[item], most[right] - distance)
  return least.map((x, item) => (x + most[item]) / 2)
}

/** Crossings between two bundles in this order, minus those after a swap. */
function swapGain(left: readonly number[], right: readonly number[]): number {
  let gain = 0
  let smaller = 0
  let same = 0
  for (const at of left) {
    while (smaller < right.length && right[smaller] < at) smaller += 1
    same = Math.max(same, smaller)
    while (same < right.length && right[same] === at) same += 1
    gain += smaller - (right.length - same)
  }
  return gain
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
