import type { GraphId } from '@graphspotlight/core'

import { withoutStraightPoints } from '../hierarchical-orthogonal.js'
import type { Spot } from '../hierarchical-routes.js'
import { tighten } from '../hierarchical-tighten.js'
import { runAtOnce } from '../slices.js'
import type { TreeLayoutDirection } from '../tree.js'
import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  oneOf,
  type ArrangementOptions,
  type DirectLayout,
  type Draft,
  type EdgeField,
  type NodeField
} from './arrange.js'
import { orderFamily } from './family-order.js'
import { coupleKey, placeRows, shapeUnit } from './family-places.js'
import {
  readUnits,
  type Family,
  type ParentLink,
  type Unit
} from './family-units.js'

export interface FamilyTreeLayoutOptions<
  N = unknown,
  E = unknown
> extends ArrangementOptions {
  /**
   * Marks the edges between partners with `true`. Without it, these are the
   * edges with `directed: false`.
   */
  readonly partner?: EdgeField<E, boolean | null | undefined>
  /**
   * The ID of a parent, or a list of IDs. People who are not in the graph are
   * ignored. Without it, edges go from parent to child.
   */
  readonly parentIds?: NodeField<
    N,
    GraphId | readonly GraphId[] | null | undefined
  >
  /**
   * The date or year of birth. Siblings stand in this order, the oldest first.
   * Without it, they stand in the order of the nodes.
   */
  readonly born?: NodeField<N, Date | string | number | null | undefined>
  /** Where the children are, seen from their parents. Default `'TB'`. */
  readonly direction?: TreeLayoutDirection
  /** Space between two generations. Default 64. */
  readonly levelGap?: number
  /** Space between partners. Default 24. */
  readonly partnerGap?: number
}

/** Space between two lines that run next to each other. */
const LANE = 12
/** A smaller step disappears, because the line starts a bit further aside. */
const STEP = 6

/**
 * Creates a family tree: partners side by side, their children below the line
 * between them, and siblings in order of birth.
 */
export function createFamilyTreeLayout<N = unknown, E = unknown>(
  options: FamilyTreeLayoutOptions<N, E> = {}
): DirectLayout<N, E> {
  const { direction = 'TB', nodeGap = 24 } = options
  const levelGap = gap(options.levelGap ?? 64, 'levelGap')
  const partnerGap = gap(options.partnerGap ?? 24, 'partnerGap')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  return arrangement(
    { name: 'family-tree', options, routes: true },
    (draft) => {
      const family = readUnits(draft, options)
      const linksOf = new Map<Unit, ParentLink[]>()
      for (const link of family.parentLinks) {
        const links = linksOf.get(link.family.unit)
        if (links) links.push(link)
        else linksOf.set(link.family.unit, [link])
      }
      const parts = connectedParts(family.units, family.unitOf)
        .map((units) =>
          placePart(draft, {
            units,
            unitOf: family.unitOf,
            links: units.flatMap((unit) => linksOf.get(unit) ?? []),
            direction,
            nodeGap,
            levelGap,
            partnerGap
          })
        )
        .sort((a, b) => b.size - a.size)
      // Families without a connection stand next to each other, in lines.
      let area = 0
      let limit = 0
      for (const { width, depth } of parts) {
        area += (width + nodeGap * 2) * (depth + levelGap)
        limit = Math.max(limit, width)
      }
      limit = Math.max(limit, Math.sqrt(area) * 1.4)
      let left = 0
      let top = 0
      let deepest = 0
      for (const { width, depth, finish } of parts) {
        if (left > 0 && left + width > limit) {
          top += deepest + levelGap
          left = 0
          deepest = 0
        }
        finish(left, top)
        left += width + nodeGap * 2
        deepest = Math.max(deepest, depth)
      }
    }
  )
}

interface Part {
  readonly units: readonly Unit[]
  readonly unitOf: readonly Unit[]
  readonly links: readonly ParentLink[]
  readonly direction: TreeLayoutDirection
  readonly nodeGap: number
  readonly levelGap: number
  readonly partnerGap: number
}

/** The line from a family, or from a passed place, to the next row. */
interface Trunk {
  start: number
  readonly ends: number[]
  /** Counted from the parents. */
  lane: number
}

/** Arranges relatives. `finish` writes them once their corner is known. */
function placePart<N, E>(
  draft: Draft<N, E>,
  { units, unitOf, links, direction, nodeGap, levelGap, partnerGap }: Part
) {
  const { alongSize, acrossSize, put, point } = axes(draft, direction)
  const rowOf = findRows(units, unitOf)
  const { rows, descents } = orderFamily(units, unitOf, rowOf)
  const shapes = new Map(
    units.map((unit) => [unit, shapeUnit(unit, acrossSize, partnerGap)])
  )
  const place = placeRows({ rows, descents }, shapes, nodeGap)
  const personAt = (person: number) => {
    const unit = unitOf[person]!
    return place.get(unit)! + shapes.get(unit)!.offset.get(person)!
  }

  const trunks = rows.map((): Trunk[] => [])
  const trunkOf = new Map<Family, Trunk>()
  /** The way to every child, as trunks with the end that it takes. */
  const ways = new Map<Family, Map<number, [Trunk, end: number][]>>()
  for (const { family, child, passed } of descents) {
    let row = rowOf.get(family.unit)!
    let trunk = trunkOf.get(family)
    if (!trunk) {
      const start = shapes.get(family.unit)!.joint(family.parents)
      trunk = { start: place.get(family.unit)! + start, ends: [], lane: 0 }
      trunkOf.set(family, trunk)
      trunks[row]!.push(trunk)
      ways.set(family, new Map())
    }
    const way: [Trunk, number][] = []
    for (const spot of passed) {
      const end = place.get(spot)!
      trunk.ends.push(end)
      way.push([trunk, end])
      trunk = { start: end, ends: [], lane: 0 }
      trunks[++row]!.push(trunk)
    }
    trunk.ends.push(personAt(child))
    way.push([trunk, personAt(child)])
    ways.get(family)!.set(child, way)
  }
  // A line with a tiny step looks like a mistake.
  const step = Math.min(STEP, partnerGap / 3)
  for (const trunk of trunkOf.values())
    trunk.start =
      trunk.ends.find((end) => Math.abs(end - trunk.start) <= step) ??
      trunk.start

  const starts: number[] = []
  const deep: number[] = []
  let depth = 0
  let least = Infinity
  let most = -Infinity
  rows.forEach((row, index) => {
    let arcs = 0
    let size = 0
    for (const spot of row) {
      const middle = place.get(spot.unit ?? spot)!
      const shape = spot.unit && shapes.get(spot.unit)
      const half = (shape?.width ?? 0) / 2
      least = Math.min(least, middle - half)
      most = Math.max(most, middle + half)
      arcs = Math.max(arcs, shape?.lanes ?? 0)
      for (const person of spot.unit?.members ?? [])
        size = Math.max(size, alongSize[person]!)
    }
    depth += arcs * LANE
    starts.push(depth)
    deep.push(size)
    depth += size
    if (index < rows.length - 1)
      depth += levelGap + spreadLanes(trunks[index]!) * LANE
  })
  return { width: most - least, depth, size: units.length, finish }

  function finish(left: number, top: number): void {
    const move = left - least
    const middleOf = (unit: Unit) => {
      const row = rowOf.get(unit)!
      return top + starts[row]! + deep[row]! / 2
    }
    for (const unit of units)
      for (const person of unit.members)
        put(person, middleOf(unit), personAt(person) + move)
    const bend = (
      { source, link }: { source: number; link: Draft<N, E>['links'][number] },
      way: readonly Spot[]
    ) => {
      const points = withoutStraightPoints(way).map(({ along, across }) =>
        point(along, across + move)
      )
      if (points.length > 2)
        draft.route(link, link.source === source ? points : points.reverse())
    }
    /** From a person to the line down to the children, or to the partner. */
    const toJoint = (unit: Unit, people: readonly number[], person: number) => {
      const arc = shapes.get(unit)!.arcs.get(coupleKey(people))
      const middle = middleOf(unit)
      const spots: Spot[] = [{ along: middle, across: personAt(person) }]
      if (!arc || arc.outer === person) return spots
      const from = place.get(unit)! + arc.start
      const to = place.get(unit)! + arc.end
      const along = top + starts[rowOf.get(unit)!]! - (arc.lane - 0.5) * LANE
      spots.push(
        { along: middle, across: from },
        { along, across: from },
        { along, across: to },
        { along: middle, across: to }
      )
      return spots
    }
    for (const { link, family, parent, child } of links) {
      const way = ways.get(family)!.get(child)!
      const spots = toJoint(family.unit, family.parents, parent)
      spots.push({ along: middleOf(family.unit), across: way[0]![0].start })
      way.forEach(([{ start, lane }, end], index) => {
        const row = rowOf.get(family.unit)! + index
        const along =
          top + starts[row]! + deep[row]! + levelGap / 2 + lane * LANE
        spots.push({ along, across: start }, { along, across: end })
      })
      spots.push({ along: middleOf(unitOf[child]!), across: personAt(child) })
      bend(
        { source: parent, link: link as Draft<N, E>['links'][number] },
        spots
      )
    }
    for (const unit of units)
      for (const { people, links } of unit.couples) {
        const arc = shapes.get(unit)!.arcs.get(coupleKey(people))
        if (!arc) continue
        const source = people[0] === arc.outer ? people[1] : people[0]
        const spots = toJoint(unit, people, source)
        spots.push({ along: middleOf(unit), across: personAt(arc.outer) })
        for (const link of links)
          bend({ source, link: link as Draft<N, E>['links'][number] }, spots)
      }
  }
}

/** Units that are related in any way, in the order of the data. */
function connectedParts(
  units: readonly Unit[],
  unitOf: readonly Unit[]
): Unit[][] {
  const seen = new Set<Unit>()
  return units.flatMap((first) => {
    if (seen.has(first)) return []
    const part = new Set([first])
    for (const { above, below } of part) {
      for (const { family } of above) part.add(family.unit)
      for (const { children } of below)
        for (const child of children) part.add(unitOf[child]!)
    }
    for (const unit of part) seen.add(unit)
    return [units.filter((unit) => part.has(unit))]
  })
}

/**
 * Gives every unit a row below its parents, with the shortest lines in all. So
 * the parents of somebody who married in stand right above them.
 */
function findRows(
  units: readonly Unit[],
  unitOf: readonly Unit[]
): Map<Unit, number> {
  const index = new Map(units.map((unit, at) => [unit, at]))
  const links = units.flatMap(({ below }, a) =>
    below.flatMap(({ children }) =>
      children.map((child) => ({ a, b: index.get(unitOf[child]!)!, weight: 1 }))
    )
  )
  const waiting = new Uint32Array(units.length)
  const next = units.map((): number[] => [])
  for (const { a, b } of links) {
    waiting[b]!++
    next[a]!.push(b)
  }
  const row = new Float64Array(units.length)
  const free = units.flatMap((_, at) => (waiting[at] === 0 ? [at] : []))
  for (const at of free)
    for (const below of next[at]!) {
      row[below] = Math.max(row[below]!, row[at]! + 1)
      if (--waiting[below]! === 0) free.push(below)
    }
  runAtOnce(
    tighten(
      {
        count: units.length,
        links,
        gaps: links.map(({ a, b }) => ({ left: a, right: b, distance: 1 }))
      },
      row
    )
  )
  // Where several rows are equally good, the result can be between them.
  const whole = row.map((value) => Math.floor(value + 1e-6))
  const first = whole.reduce((least, value) => Math.min(least, value), Infinity)
  return new Map(units.map((unit, at) => [unit, whole[at]! - first]))
}

/**
 * Lines that would lie on each other get lanes of their own, in the order with
 * the fewest crossings. Returns the number of additional lanes.
 */
function spreadLanes(trunks: readonly Trunk[]): number {
  const spans = trunks
    .map((trunk) => {
      const all = [trunk.start, ...trunk.ends]
      return {
        trunk,
        low: all.reduce((least, value) => Math.min(least, value)),
        high: all.reduce((most, value) => Math.max(most, value)),
        /** Lines that share a part of the way, and which of them is lower. */
        near: [] as { readonly at: number; readonly isLower: boolean }[],
        waiting: 0,
        isDone: false
      }
    })
    .filter(({ low, high }) => high - low > 1e-6)
    .sort((a, b) => a.low - b.low)
  const inside = (
    { low, high }: { low: number; high: number },
    values: readonly number[]
  ) => values.filter((value) => value > low && value < high).length
  spans.forEach((a, index) => {
    for (let at = index + 1; at < spans.length; at++) {
      const b = spans[at]!
      if (b.low > a.high + LANE) break
      const aFirst = inside(a, [b.trunk.start]) + inside(b, a.trunk.ends)
      const bFirst = inside(b, [a.trunk.start]) + inside(a, b.trunk.ends)
      const isLower = aFirst <= bFirst
      a.near.push({ at, isLower })
      b.near.push({ at: index, isLower: !isLower })
      ;(isLower ? b : a).waiting++
    }
  })
  let lanes = 0
  const free = spans.filter(({ waiting }) => waiting === 0)
  let next = 0
  for (let count = 0; count < spans.length;) {
    // Where the wishes form a circle, the first line goes ahead.
    const span = free.pop() ?? spans[next++]!
    if (span.isDone) continue
    span.isDone = true
    count++
    lanes = Math.max(lanes, span.trunk.lane)
    for (const { at, isLower } of span.near) {
      const other = spans[at]!
      if (other.isDone) continue
      other.trunk.lane = Math.max(other.trunk.lane, span.trunk.lane + 1)
      if (isLower && --other.waiting === 0) free.push(other)
    }
  }
  return lanes
}
