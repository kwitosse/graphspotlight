import type { Family, Unit } from './family-units.js'

/** One place in a row: a unit, or the line to a child that passes the row. */
export interface Spot {
  readonly row: number
  readonly unit?: Unit
}

/** The way to one child: the places it passes, and the child at the end. */
export interface Descent {
  readonly family: Family
  readonly child: number
  readonly goal: Unit
  readonly passed: readonly Spot[]
}

export interface FamilyRows {
  readonly rows: readonly (readonly Spot[])[]
  readonly descents: readonly Descent[]
}

/** Visits of people for the search. This bounds the time on any device. */
const MAX_WORK = 200_000
const MAX_TRIES = 600

/** Where a child stands among the siblings: at an end, or by birth. */
type End = -1 | 0 | 1

/**
 * Orders the rows of one connected family.
 *
 * A walk through the family writes everybody from left to right. The relatives
 * of a partner form a block beside the couple, so lines cross only where
 * families are connected twice. For that, a child whose partner has relatives
 * in the picture moves to the end of the siblings. The search then tries other
 * ends and turns couples around as long as fewer lines cross.
 */
export function orderFamily(
  units: readonly Unit[],
  unitOf: readonly Unit[],
  rowOf: ReadonlyMap<Unit, number>
): FamilyRows {
  const ends = new Map<number, End>()
  const turned = new Set<Unit>()
  const bridges = findBridges(units, unitOf)
  const rowCount = units.reduce(
    (most, unit) => Math.max(most, rowOf.get(unit)! + 1),
    0
  )
  let first = units[0]!
  for (const unit of units)
    if (rowOf.get(unit)! < rowOf.get(first)!) first = unit

  const original = new Map(units.map((unit) => [unit, unit.members]))
  let best = walk()
  let crossings = countCrossings(best)
  let bestMembers = remember()
  const size = units.length + best.descents.length
  let tries = Math.min(MAX_TRIES, Math.floor(MAX_WORK / size))
  const attempt = (): boolean => {
    tries--
    const next = walk()
    const count = countCrossings(next)
    if (count >= crossings) return false
    best = next
    crossings = count
    bestMembers = remember()
    return true
  }
  const joining = units.flatMap(({ above }) =>
    above.length > 1 ? above.map(({ person }) => person) : []
  )
  for (let before = Infinity; crossings < before;) {
    before = crossings
    for (const child of joining)
      for (const end of [-1, 0, 1] as const) {
        if (crossings === 0 || tries <= 0) break
        const old = ends.get(child)
        if (old === end) continue
        ends.set(child, end)
        if (attempt()) continue
        if (old === undefined) ends.delete(child)
        else ends.set(child, old)
      }
    for (const unit of units) {
      if (crossings === 0 || tries <= 0) break
      if (unit.members.length < 2) continue
      const turn = () =>
        turned.has(unit) ? turned.delete(unit) : turned.add(unit)
      turn()
      if (!attempt()) turn()
    }
  }
  units.forEach((unit, index) => (unit.members = bestMembers[index]!))
  return best

  function remember() {
    return units.map((unit) => unit.members)
  }

  function walk(): FamilyRows {
    const descents: Descent[] = []
    const seen = new Set<Unit>()
    const drawn = new Set<Family>()
    const pending: Family[] = []
    // Every step fills a block that already has its place in the picture.
    const steps: (() => void)[] = []
    const next = (list: (() => void)[]) => steps.push(...list.reverse())

    /** `side` tells on which side of the unit that led here this one stands. */
    const visit = (
      block: Block,
      unit: Unit,
      side: End,
      from?: Family,
      entry?: number
    ) => {
      if (seen.has(unit)) return
      seen.add(unit)
      const others = unit.above.filter(({ family }) => family !== from)
      const { members, start } = faceRelatives(unit, others, side, entry)
      unit.members = members
      const at = (person: number) => members.indexOf(person)
      const left: Rope[] = []
      const right: Rope[] = []
      const later: (() => void)[] = []
      for (const { family, person } of others) {
        if (!bridges.get(family)?.has(unit)) {
          pending.push(family)
          continue
        }
        const isLeft = (at(person) - start || side) < 0
        const parents = newBlock()
        const all = [parents.left, parents.core, parents.right]
        ;(isLeft ? left : right).push(all)
        later.push(() => visit(parents, family.unit, isLeft ? -1 : 1, family))
      }
      const joint = ({ parents }: Family) =>
        parents.reduce((sum, person) => sum + at(person), 0) / parents.length
      const families = [...unit.below].sort((a, b) => joint(a) - joint(b))
      const below = families.map(newBlock)
      block.left.push(below[0]?.left ?? [], left)
      block.core.push({ row: rowOf.get(unit)!, unit }, inside(below))
      block.right.push(right, below[below.length - 1]?.right ?? [])
      next([
        ...families.map(
          (family, index) => () => descend(below[index]!, family, side)
        ),
        ...later
      ])
    }

    const descend = (block: Block, family: Family, side: End) => {
      if (drawn.has(family)) return
      drawn.add(family)
      const { children } = family
      const groups: [number[], number[], number[]] = [[], [], []]
      children.forEach((child, index) => {
        const unit = unitOf[child]!
        let end: End = 0
        // The line to somebody who already has a place starts on that side.
        if (seen.has(unit)) end = side < 0 ? 1 : -1
        else if (unit.above.some((other) => other.family !== family))
          end =
            ends.get(child) ??
            (index < (children.length - 1) / 2 &&
            unit.above.every((other) => bridges.get(other.family)?.has(unit))
              ? -1
              : 1)
        groups[(end + 1) as 0 | 1 | 2].push(child)
      })
      const order = groups.flat()
      const blocks = order.map(newBlock)
      block.left.push(blocks[0]!.left)
      block.core.push(inside(blocks))
      block.right.push(blocks[blocks.length - 1]!.right)
      next(
        order.map((child, index) => () => {
          const goal = unitOf[child]!
          const passed: Spot[] = []
          for (
            let row = rowOf.get(family.unit)! + 1;
            row < rowOf.get(goal)!;
            row++
          )
            passed.push({ row })
          blocks[index]!.core.push(...passed)
          descents.push({ family, child, goal, passed })
          const end: End =
            order.length === 1
              ? 0
              : index < groups[0].length
                ? -1
                : index < order.length - groups[2].length
                  ? 0
                  : 1
          visit(blocks[index]!, goal, end, family, child)
        })
      )
    }

    const picture: Rope[] = []
    const add = (unit: Unit, from?: Family) => {
      const block = newBlock()
      picture.push(block.left, block.core, block.right)
      visit(block, unit, 0, from)
      for (let step = steps.pop(); step; step = steps.pop()) step()
    }
    add(first)
    for (const family of pending) add(family.unit, family)
    const rows = Array.from({ length: rowCount }, (): Spot[] => [])
    const rest: Rope[] = [picture]
    for (let part = rest.pop(); part; part = rest.pop())
      if ('row' in part) rows[part.row]!.push(part)
      else for (let at = part.length - 1; at >= 0; at--) rest.push(part[at]!)
    return { rows, descents }
  }

  /** Turns a unit so that the relatives of its people are on the outside. */
  function faceRelatives(
    unit: Unit,
    others: Unit['above'],
    side: End,
    entry: number | undefined
  ) {
    let members = original.get(unit)!
    const middle = (members.length - 1) / 2
    const lean = others.reduce(
      (sum, { person }) => sum + members.indexOf(person) - middle,
      0
    )
    if (lean * side < 0 !== turned.has(unit)) members = [...members].reverse()
    const start = entry === undefined ? middle : members.indexOf(entry)
    return { members, start }
  }
}

/** Places from left to right, as a tree of lists. */
type Rope = Spot | Rope[]

/**
 * A unit with its descendants in the middle. The relatives of the outermost
 * people stand on the left and right, outside of those of their parents.
 */
interface Block {
  readonly left: Rope[]
  readonly core: Rope[]
  readonly right: Rope[]
}

const newBlock = (): Block => ({ left: [], core: [], right: [] })

/** Blocks side by side, without what stands outside of the first and last. */
const inside = (blocks: readonly Block[]): Rope[] =>
  blocks.flatMap(({ left, core, right }, index) => [
    ...(index > 0 ? [left] : []),
    core,
    ...(index < blocks.length - 1 ? [right] : [])
  ])

/** Counts how often the lines between two rows have to cross. */
function countCrossings({ rows, descents }: FamilyRows): number {
  const place = new Map<Spot | Unit, number>()
  const rowOf = new Map<Spot | Unit, number>()
  for (const row of rows)
    row.forEach((spot, index) => {
      place.set(spot.unit ?? spot, index)
      rowOf.set(spot.unit ?? spot, spot.row)
    })
  const lines = rows.map((): [from: number, to: number][] => [])
  /** Where people are, as a part of the way to the next unit. */
  const at = (unit: Unit, people: readonly number[]) =>
    place.get(unit)! +
    (people.reduce((sum, person) => sum + unit.members.indexOf(person), 0) /
      people.length +
      1) /
      (unit.members.length + 1)
  for (const { family, child, goal, passed } of descents) {
    let from = at(family.unit, family.parents)
    for (const spot of passed) {
      const to = place.get(spot)! + 0.5
      lines[spot.row]!.push([from, to])
      from = to
    }
    lines[rowOf.get(goal)!]!.push([from, at(goal, [child])])
  }
  return lines.reduce((sum, list) => {
    list.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    return sum + sortAndCount(list.map(([, to]) => to))
  }, 0)
}

/** Sorts the values and returns how many pairs were in the wrong order. */
function sortAndCount(values: number[]): number {
  if (values.length < 2) return 0
  const right = values.splice(values.length >> 1)
  const left = values.splice(0)
  let count = sortAndCount(left) + sortAndCount(right)
  let next = 0
  for (const value of right) {
    while (next < left.length && left[next]! <= value)
      values.push(left[next++]!)
    count += left.length - next
    values.push(value)
  }
  values.push(...left.slice(next))
  return count
}

/**
 * Finds the families that are the only way from a unit to a part of the
 * relatives. Every other family can be reached in two ways.
 */
function findBridges(
  units: readonly Unit[],
  unitOf: readonly Unit[]
): ReadonlyMap<Family, ReadonlySet<Unit>> {
  const bridges = new Map<Family, Set<Unit>>()
  type Item = Unit | Family
  const isUnit = (item: Item): item is Unit => 'hub' in item
  const nextTo = (item: Item): readonly Item[] =>
    isUnit(item)
      ? [...item.below, ...item.above.map(({ family }) => family)]
      : [item.unit, ...item.children.map((child) => unitOf[child]!)]
  const found = new Map<Item, number>()
  const lowest = new Map<Item, number>()
  interface Step {
    readonly item: Item
    readonly items: readonly Item[]
    at: number
    /** The way back counts only once, so that double lines are no bridge. */
    cameBack: boolean
  }
  const enter = (item: Item): Step => {
    found.set(item, found.size)
    lowest.set(item, found.size - 1)
    return { item, items: nextTo(item), at: 0, cameBack: false }
  }
  const way = [enter(units[0]!)]
  while (way.length > 0) {
    const step = way[way.length - 1]!
    const last = way[way.length - 2]
    const next = step.items[step.at++]
    if (next === undefined) {
      way.pop()
      if (!last) break
      const low = lowest.get(step.item)!
      lowest.set(last.item, Math.min(lowest.get(last.item)!, low))
      if (low <= found.get(last.item)!) continue
      const [unit, family] = (
        isUnit(step.item) ? [step.item, last.item] : [last.item, step.item]
      ) as [Unit, Family]
      const known = bridges.get(family)
      if (known) known.add(unit)
      else bridges.set(family, new Set([unit]))
    } else if (next === last?.item && !step.cameBack) step.cameBack = true
    else if (found.has(next))
      lowest.set(step.item, Math.min(lowest.get(step.item)!, found.get(next)!))
    else way.push(enter(next))
  }
  return bridges
}
