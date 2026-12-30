import type { GroupBranch } from './hierarchical-groups.js'
import { isDue, type Work } from './slices.js'

interface Edge {
  readonly sourceKey: string
  readonly targetKey: string
}

/** When more of all edges would lead back, groups in a circle stay side by side. */
const MOST_TURNED = 0.1

/** A node or a whole group, seen from the group around it. */
type Unit = string | GroupBranch

export interface TurnedEdges<E> {
  readonly turned: ReadonlySet<E>
  /** All edges between the units of a circle that has an order now. */
  readonly settled: ReadonlySet<E>
}

/**
 * Finds edges to turn round, so that open groups no longer lead to each other in
 * a circle. Then each group can end before the next one begins, and edges need
 * not run through the groups between them. Few edges lead back. With a previous
 * picture, the groups keep their order in it.
 */
export function* findEdgesToTurn<E extends Edge>(
  tree: GroupBranch,
  edges: readonly E[],
  previous?: (key: string) => number | undefined
): Work<TurnedEdges<E>> {
  const chains = new Map<string, readonly GroupBranch[]>()
  const enter = (branch: GroupBranch, around: readonly GroupBranch[]): void => {
    const chain = [...around, branch]
    for (const key of branch.nodeKeys) chains.set(key, chain)
    for (const group of branch.groups) enter(group, chain)
  }
  enter(tree, [])
  /** The edges in each group, by the units that they connect. */
  const links = new Map<GroupBranch, Map<Unit, Map<Unit, E[]>>>()
  for (const edge of edges) {
    if (edge.sourceKey === edge.targetKey) continue
    const [from, to] = [edge.sourceKey, edge.targetKey].map((key): Unit[] => [
      ...chains.get(key)!,
      key
    ])
    let depth = 1
    while (from[depth] === to[depth]) depth += 1
    const branch = from[depth - 1] as GroupBranch
    const next = getOrAdd(links, branch, () => new Map<Unit, Map<Unit, E[]>>())
    const leaving = getOrAdd(next, from[depth], () => new Map<Unit, E[]>())
    getOrAdd(leaving, to[depth], (): E[] => []).push(edge)
  }
  if (isDue()) yield
  const turned = new Set<E>()
  const settled = new Set<E>()
  const meanAlong = (unit: Unit): number | undefined => {
    const places = keysOf(unit).flatMap((key) => previous!(key) ?? [])
    return places.length === 0
      ? undefined
      : places.reduce((sum, place) => sum + place, 0) / places.length
  }
  for (const [{ groups, nodeKeys }, next] of links) {
    if (groups.length === 0) continue
    const units: Unit[] = [...groups, ...nodeKeys]
    const circles = new Map<number, Unit[]>()
    for (const [unit, circle] of findCircles(
      units,
      (unit) => next.get(unit)?.keys() ?? []
    ))
      getOrAdd(circles, circle, (): Unit[] => []).push(unit)
    for (const circle of circles.values()) {
      if (isDue()) yield
      // Nodes can lie beside a single group without any harm.
      if (circle.filter((unit) => typeof unit !== 'string').length < 2) continue
      const order = inOrder(circle, next)
      const place = new Map(
        (previous ? asBefore(order, next, meanAlong) : order).map(
          (unit, at) => [unit, at]
        )
      )
      const back: E[] = []
      const between: E[] = []
      for (const unit of circle)
        for (const [other, links] of next.get(unit) ?? []) {
          if (!place.has(other)) continue
          between.push(...links)
          if (place.get(other)! < place.get(unit)!) back.push(...links)
        }
      if (turned.size + back.length > MOST_TURNED * edges.length) continue
      for (const edge of back) turned.add(edge)
      for (const edge of between) settled.add(edge)
    }
  }
  return { turned, settled }
}

function keysOf(unit: Unit): readonly string[] {
  return typeof unit === 'string'
    ? [unit]
    : [...unit.nodeKeys, ...unit.groups.flatMap(keysOf)]
}

/** Sorts by the previous picture. New units follow the first that leads to them. */
function asBefore<E>(
  order: readonly Unit[],
  next: ReadonlyMap<Unit, ReadonlyMap<Unit, readonly E[]>>,
  along: (unit: Unit) => number | undefined
): Unit[] {
  const places = new Map<Unit, number>()
  for (const unit of order) {
    const place = along(unit)
    if (place !== undefined) places.set(unit, place)
  }
  for (const unit of order)
    for (const other of next.get(unit)?.keys() ?? [])
      if (places.has(unit) && !places.has(other))
        places.set(other, places.get(unit)!)
  const placeOf = (unit: Unit) => places.get(unit) ?? Number.MAX_VALUE
  return [...order].sort((a, b) => placeOf(a) - placeOf(b))
}

/**
 * Orders the units of a circle so that few edges lead back: units that edges
 * mostly leave come first (Eades, Lin and Smyth).
 */
function inOrder<E>(
  circle: readonly Unit[],
  next: ReadonlyMap<Unit, ReadonlyMap<Unit, readonly E[]>>
): Unit[] {
  const left = new Set(circle)
  const leaving = new Map(circle.map((unit) => [unit, 0]))
  const coming = new Map(circle.map((unit) => [unit, 0]))
  const before = new Map<Unit, Map<Unit, number>>()
  for (const unit of circle)
    for (const [other, { length }] of next.get(unit) ?? []) {
      if (!left.has(other)) continue
      leaving.set(unit, leaving.get(unit)! + length)
      coming.set(other, coming.get(other)! + length)
      getOrAdd(before, other, () => new Map<Unit, number>()).set(unit, length)
    }
  const start: Unit[] = []
  const end: Unit[] = []
  const take = (unit: Unit): void => {
    left.delete(unit)
    for (const [other, { length }] of next.get(unit) ?? [])
      if (left.has(other)) coming.set(other, coming.get(other)! - length)
    for (const [other, length] of before.get(unit) ?? [])
      if (left.has(other)) leaving.set(other, leaving.get(other)! - length)
  }
  while (left.size > 0) {
    let best: Unit | undefined
    let most = -Infinity
    for (const unit of left) {
      const [out, into] = [leaving.get(unit)!, coming.get(unit)!]
      if (out === 0) {
        take(unit)
        end.push(unit)
        best = undefined
        most = Infinity
        break
      }
      const gain = into === 0 ? Infinity : out - into
      if (gain > most) {
        most = gain
        best = unit
      }
    }
    if (best === undefined) continue
    take(best)
    start.push(best)
  }
  return [...start, ...end.reverse()]
}

function getOrAdd<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key)
  if (value === undefined) map.set(key, (value = create()))
  return value
}

/** The same number for all that lead to each other (Tarjan). */
export function findCircles<Unit>(
  units: readonly Unit[],
  next: (unit: Unit) => Iterable<Unit>
): Map<Unit, number> {
  const circles = new Map<Unit, number>()
  const seen = new Map<Unit, number>()
  const lowest = new Map<Unit, number>()
  const open: Unit[] = []
  for (const first of units) {
    if (seen.has(first)) continue
    const path: { unit: Unit; rest: Iterator<Unit> }[] = []
    const start = (unit: Unit): void => {
      seen.set(unit, seen.size)
      lowest.set(unit, seen.get(unit)!)
      open.push(unit)
      path.push({ unit, rest: next(unit)[Symbol.iterator]() })
    }
    start(first)
    while (path.length > 0) {
      const { unit, rest } = path[path.length - 1]
      const step = rest.next()
      if (!step.done) {
        if (!seen.has(step.value)) start(step.value)
        else if (!circles.has(step.value))
          lowest.set(unit, Math.min(lowest.get(unit)!, seen.get(step.value)!))
        continue
      }
      path.pop()
      const parent = path[path.length - 1]?.unit
      if (parent !== undefined)
        lowest.set(parent, Math.min(lowest.get(parent)!, lowest.get(unit)!))
      if (lowest.get(unit) !== seen.get(unit)) continue
      const circle = seen.get(unit)!
      let member: Unit
      do {
        member = open.pop()!
        circles.set(member, circle)
      } while (member !== unit)
    }
  }
  return circles
}
