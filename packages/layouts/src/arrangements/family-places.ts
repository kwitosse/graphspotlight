import { tighten, type TightenGap } from '../hierarchical-tighten.js'
import { runAtOnce } from '../slices.js'
import type { FamilyRows, Spot } from './family-order.js'
import type { Unit } from './family-units.js'
import { slide } from './ranks.js'

/** The line to a partner who does not stand beside the person. */
export interface Arc {
  /** The partner at the far end, next to whom the line comes down. */
  readonly outer: number
  /** Counted from the row, starting with 1. */
  readonly lane: number
  readonly start: number
  readonly end: number
}

/** Where the people of a unit stand, seen from its middle. */
export interface UnitShape {
  readonly width: number
  readonly offset: ReadonlyMap<number, number>
  readonly arcs: ReadonlyMap<string, Arc>
  /** How many lines run above each other beside the row. */
  readonly lanes: number
  /** Where the line to the children of one or two people starts. */
  joint(people: readonly number[]): number
}

/** Passes that move parents over their children and children below parents. */
const PASSES = 60
/** Passes stop when every parent is this close to the middle. */
const CLOSE = 0.25
/** How much children want to come back together after they made room. */
const PULL = 0.3
/** How much people without relatives in the next row want to stay. */
const LAZY = 0.05

export const coupleKey = (people: readonly number[]): string =>
  [...people].sort((a, b) => a - b).join('+')

export function shapeUnit(
  { members, hub, couples }: Unit,
  size: Float64Array,
  space: number
): UnitShape {
  const width =
    members.reduce((sum, person) => sum + size[person]!, 0) +
    space * (members.length - 1)
  const offset = new Map<number, number>()
  let edge = -width / 2
  for (const person of members) {
    offset.set(person, edge + size[person]! / 2)
    edge += size[person]! + space
  }
  const index = new Map(members.map((person, at) => [person, at]))
  const center = index.get(hub)!
  /** The lines that end between two neighbors, by the right one of them. */
  const between = new Map<number, string[]>()
  const far: { key: string; inner: number; outer: number; steps: number }[] = []
  for (const { people } of couples) {
    const [a, b] = people.map((person) => index.get(person)!) as [
      number,
      number
    ]
    const [inner, outer] =
      Math.abs(a - center) > Math.abs(b - center) ? [b, a] : [a, b]
    const key = coupleKey(people)
    const steps = Math.abs(outer - inner)
    const right = outer > inner ? outer : outer + 1
    between.set(right, [...(between.get(right) ?? []), key])
    if (steps > 1) far.push({ key, inner, outer, steps })
  }
  const joints = new Map<string, number>()
  for (const [right, keys] of between) {
    const person = members[right]!
    const start = offset.get(person)! - size[person]! / 2 - space
    keys.forEach((key, at) =>
      joints.set(key, start + (space * (at + 1)) / (keys.length + 1))
    )
  }
  far.sort((a, b) => a.steps - b.steps)
  const arcs = new Map<string, Arc>()
  const taken: { low: number; high: number; lane: number }[] = []
  let lanes = 0
  for (const { key, inner, outer } of far) {
    const low = Math.min(inner, outer)
    const high = Math.max(inner, outer)
    const lane =
      1 +
      taken.reduce(
        (most, other) =>
          other.low < high && other.high > low
            ? Math.max(most, other.lane)
            : most,
        0
      )
    taken.push({ low, high, lane })
    lanes = Math.max(lanes, lane)
    // Lines that leave the same side of a person start next to each other.
    const same = far.filter(
      (other) =>
        other.inner === inner && other.outer > other.inner === outer > inner
    )
    const nth = same.length - same.findIndex((other) => other.key === key)
    const person = members[inner]!
    const way = (size[person]! / 2) * (nth / (same.length + 1))
    arcs.set(key, {
      outer: members[outer]!,
      lane,
      start: offset.get(person)! + (outer > inner ? way : -way),
      end: joints.get(key)!
    })
  }
  return {
    width,
    offset,
    arcs,
    lanes,
    joint: (people) =>
      people.length === 1
        ? offset.get(people[0]!)!
        : joints.get(coupleKey(people))!
  }
}

/** Finds the middle of every unit and every passed place across the rows. */
export function placeRows(
  { rows, descents }: FamilyRows,
  shapes: ReadonlyMap<Unit, UnitShape>,
  space: number
): ReadonlyMap<Spot | Unit, number> {
  const spots = rows.flat()
  const indexes = new Map<Spot | Unit, number>(
    spots.map((spot, index) => [spot.unit ?? spot, index])
  )
  const size = Float64Array.from(spots, ({ unit }) =>
    unit ? shapes.get(unit)!.width : 0
  )
  const lists = rows.map((row) =>
    row.map((spot) => indexes.get(spot.unit ?? spot)!)
  )

  /** From one place to the places below that hang on the same line. */
  interface Fan {
    readonly from: number
    readonly start: number
    readonly ends: { readonly at: number; readonly offset: number }[]
  }
  const fans = rows.map((): Fan[] => [])
  const known = new Map<object, Fan>()
  for (const { family, child, goal, passed } of descents) {
    let fan = known.get(family)
    if (!fan) {
      fan = {
        from: indexes.get(family.unit)!,
        start: shapes.get(family.unit)!.joint(family.parents),
        ends: []
      }
      known.set(family, fan)
      fans[spots[fan.from]!.row]!.push(fan)
    }
    let row = spots[fan.from]!.row
    for (const spot of passed) {
      const at = indexes.get(spot)!
      fan.ends.push({ at, offset: 0 })
      fan = { from: at, start: 0, ends: [] }
      fans[++row]!.push(fan)
    }
    fan.ends.push({
      at: indexes.get(goal)!,
      offset: shapes.get(goal)!.offset.get(child)!
    })
  }

  // First as narrow as possible: the shortest lines without a new order.
  const place = new Float64Array(spots.length)
  const gaps: TightenGap[] = []
  for (const list of lists)
    list.forEach((right, index) => {
      if (index === 0) return
      const left = list[index - 1]!
      const distance = (size[left]! + size[right]!) / 2 + space
      place[right] = place[left]! + distance
      gaps.push({ left, right, distance })
    })
  const points = [...place]
  /** A point that moves together with its unit. */
  const fix = (at: number, offset: number): number => {
    if (offset === 0) return at
    const right = points.push(points[at]! + offset) - 1
    gaps.push(
      { left: at, right, distance: offset },
      { left: right, right: at, distance: -offset }
    )
    return right
  }
  const links = fans.flat().flatMap(({ from, start, ends }) => {
    const a = fix(from, start)
    return ends.map(({ at, offset }) => ({ a, b: fix(at, offset), weight: 1 }))
  })
  const narrow = Float64Array.from(points)
  runAtOnce(tighten({ count: points.length, links, gaps }, narrow))
  place.set(narrow.subarray(0, place.length))

  // Then parents over the middle of their children, and children below them.
  const wish = new Float64Array(spots.length)
  const wishes = new Float64Array(spots.length)
  const away = ({ from, start, ends }: Fan): number => {
    let low = Infinity
    let high = -Infinity
    for (const { at, offset } of ends) {
      low = Math.min(low, place[at]! + offset)
      high = Math.max(high, place[at]! + offset)
    }
    return (low + high) / 2 - place[from]! - start
  }
  /** The places of the children in the narrow picture, seen from their middle. */
  const close = new Map(
    fans.flat().map((fan) => {
      const middle = away(fan) + place[fan.from]! + fan.start
      return [
        fan,
        fan.ends.map(({ at, offset }) => place[at]! + offset - middle)
      ]
    })
  )
  const move = (list: readonly number[]) => {
    slide(
      list,
      list.map((at) => place[at]! + (wish[at]! / wishes[at]! || 0)),
      size,
      space,
      place,
      list.map((at) => wishes[at] || LAZY)
    )
    for (const at of list) wish[at] = wishes[at] = 0
  }
  const add = (at: number, by: number) => {
    wish[at]! += by
    wishes[at]!++
  }
  for (let pass = 0; pass < PASSES; pass++) {
    for (let row = rows.length - 2; row >= 0; row--) {
      for (const fan of fans[row]!) add(fan.from, away(fan))
      move(lists[row]!)
    }
    if (fans.every((row) => row.every((fan) => Math.abs(away(fan)) < CLOSE)))
      break
    if (pass === PASSES - 1) break
    for (let row = 1; row < rows.length; row++) {
      for (const fan of fans[row - 1]!) {
        const by = -away(fan)
        const start = place[fan.from]! + fan.start
        fan.ends.forEach(({ at, offset }, index) => {
          const back =
            start + close.get(fan)![index]! - (place[at]! + offset + by)
          add(at, by + back * PULL)
        })
      }
      move(lists[row]!)
    }
  }
  return new Map([...indexes].map(([spot, index]) => [spot, place[index]!]))
}
