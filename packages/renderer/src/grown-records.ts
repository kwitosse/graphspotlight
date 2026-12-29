import type { RenderEdge, RenderNode } from './contract.js'
import { growEdgeFans } from './edge-geometry.js'
import { arePreparedRecords, prepareRecords } from './immutable-snapshot.js'
import { edgeCounts, type EdgeCounts } from './label-order.js'
import {
  joinShifts,
  placeAfter,
  placesLeft,
  recordShift,
  shiftTo,
  type PlaceShift
} from './moved-places.js'
import {
  areFewChanges,
  edgeEnds,
  placeMaps,
  recordChanges,
  recordPlaces,
  type RecordChanges
} from './record-changes.js'

interface Growth {
  /** The older base, and all records that are new or different since. */
  readonly from: RecordChanges<unknown>
  /** Too much is new by now, so later arrays compare with this one. */
  readonly startsOver: boolean
}

const growths = new WeakMap<object, Growth>()

/**
 * Remembers that frozen records are those of `before` with others appended.
 * `recordChanges` still sees a new base. The functions in this file also know
 * the older one, where every record has the same place.
 */
export function recordGrowth<T extends object>(
  before: readonly T[],
  after: readonly T[]
): void {
  const { base, changed, raised } = rootChanges(before)
  if (
    after.length <= before.length ||
    raised.length > 0 ||
    !arePreparedRecords(before)
  )
    return
  const all = new Map(changed)
  for (let place = before.length; place < after.length; place++)
    all.set(place, after[place])
  const startsOver = !areFewChanges(all.size, base.length)
  growths.set(after, {
    from: { base, changed: all, raised: [] },
    startsOver
  })
  // One older base is enough. A chain of them would never be freed.
  if (startsOver) growths.delete(base)
}

/**
 * Remembers that frozen records are those of `before` without the ones at some
 * places, and perhaps with others appended.
 */
export function recordRemoval<T extends object>(
  before: readonly T[],
  after: readonly T[],
  removed: readonly number[]
): void {
  const { base, changed, raised } = rootChanges(before)
  if (raised.length > 0 || !arePreparedRecords(before)) return
  const old = placesLeft(before.length, removed)
  const left: T[] = []
  for (const place of old) if (place < base.length) left.push(base[place])
  prepareRecords(left)
  const shift = { from: base, base: left, old, removed }
  const all = new Map<number, T>()
  for (const [place, record] of changed) {
    const next = placeAfter(shift, place)
    if (next >= 0) all.set(next, record)
  }
  for (let place = old.length; place < after.length; place++)
    all.set(place, after[place])
  growths.set(after, {
    from: { base: left, changed: all, raised: [] },
    startsOver: !areFewChanges(all.size, left.length)
  })
  growths.delete(base)
  recordShift(shift)
}

/** Ends of edges whose nodes are all there. */
const complete = new WeakSet<Int32Array>()

function hasAllNodes(ends: Int32Array, count: number): boolean {
  if (complete.has(ends)) return true
  for (let at = 0; at < ends.length; at++) if (ends[at] >= count) return false
  complete.add(ends)
  return true
}

interface GraphRecords {
  readonly nodes: readonly RenderNode[]
  readonly edges: readonly RenderEdge[]
}

/**
 * Takes over what is known about a graph to one with appended items, so that
 * nobody has to look at all of them again: the places of the nodes, the places
 * at both ends of each edge, and the number of edges at each node.
 */
export function growIndexes(before: GraphRecords, after: GraphRecords): void {
  const nodes = recordChanges(before.nodes).base
  const edges = recordChanges(before.edges).base
  const places = placeMaps.get(nodes)
  // The larger map also serves the old nodes, but only for one way to grow.
  if (places?.size !== before.nodes.length) return
  for (let place = nodes.length; place < after.nodes.length; place++)
    places.set(after.nodes[place].key, place)
  if (places.size !== after.nodes.length) {
    placeMaps.delete(nodes)
    return
  }
  placeMaps.set(after.nodes, places)

  const added = after.edges.slice(edges.length)
  const known = edgeEnds.get(edges)
  const newEnds = added.flatMap(({ sourceKey, targetKey }) => [
    places.get(sourceKey) ?? -1,
    places.get(targetKey) ?? -1
  ])
  // An edge can also wait for a node that is still missing.
  if (
    known?.nodes === nodes &&
    !newEnds.includes(-1) &&
    hasAllNodes(known.ends, nodes.length)
  ) {
    const ends = new Int32Array(after.edges.length * 2)
    ends.set(known.ends)
    ends.set(newEnds, known.ends.length)
    complete.add(ends)
    edgeEnds.set(after.edges, { nodes: after.nodes, ends })
    growEdgeFans(before.edges, after.edges, ends, after.nodes.length)
  }

  const counts = added.length > 0 && edgeCounts.get(edges)
  if (counts) edgeCounts.set(after.edges, withCounts(counts, added, []))
}

/**
 * The same for a graph that lost items, too. Its nodes have other places, so
 * their map is made again.
 */
export function shrinkIndexes(
  before: GraphRecords,
  after: GraphRecords,
  removedNodes: readonly number[],
  removedEdges: readonly number[]
): void {
  const nodes = recordChanges(before.nodes).base
  const edges = recordChanges(before.edges).base
  const known = edgeEnds.get(edges)
  const keptEdges = placesLeft(edges.length, removedEdges)
  const added = after.edges.slice(keptEdges.length)
  if (known?.nodes === nodes) {
    const places = recordPlaces(recordChanges(after.nodes))
    // The new place by the old one, also for keys without a node.
    const next = new Int32Array(nodes.length).fill(-1)
    placesLeft(nodes.length, removedNodes).forEach(
      (place, at) => (next[place] = at)
    )
    const ends = new Int32Array(after.edges.length * 2)
    let at = 0
    for (const place of keptEdges) {
      ends[at++] = next[known.ends[place * 2]] ?? -1
      ends[at++] = next[known.ends[place * 2 + 1]] ?? -1
    }
    for (const { sourceKey, targetKey } of added) {
      ends[at++] = places.get(sourceKey) ?? -1
      ends[at++] = places.get(targetKey) ?? -1
    }
    if (!ends.includes(-1))
      edgeEnds.set(after.edges, { nodes: after.nodes, ends })
  }
  const counts = edgeCounts.get(edges)
  if (counts)
    edgeCounts.set(
      after.edges,
      withCounts(
        counts,
        added,
        removedEdges.map((place) => edges[place])
      )
    )
}

/** Copies only what changed since the counts were made. */
function withCounts(
  { all, more: before }: EdgeCounts,
  added: readonly RenderEdge[],
  removed: readonly RenderEdge[]
): EdgeCounts {
  // Copying many newer counts in every frame would cost more than one new list.
  if (before && !areFewChanges(before.size, all.size)) {
    all = new Map([...all, ...before])
    before = undefined
  }
  const more = new Map(before)
  const next = newerCounts(all, more)
  for (const [edges, step] of [
    [added, 1],
    [removed, -1]
  ] as const)
    for (const { sourceKey, targetKey } of edges)
      for (const key of new Set([sourceKey, targetKey]))
        more.set(key, (next.get(key) ?? 0) + step)
  return next
}

/** Like `recordChanges`, but from the base before items were appended. */
export function rootChanges<T>(records: readonly T[]): RecordChanges<T> {
  const own = recordChanges(records)
  const growth = growths.get(own.base)
  return growth && !growth.startsOver ? fromOlder(growth, own) : own
}

/** Two arrays from one base, or from two with a known shift between them. */
export interface CommonChanges<T> {
  readonly old: RecordChanges<T>
  readonly now: RecordChanges<T>
  /** Then places in both differ. */
  readonly shift?: PlaceShift | undefined
}

/**
 * How two arrays are related, or null if they have no base in common. `known`
 * is the sum of several shifts, see `followShift`.
 */
export function commonChanges<T>(
  before: readonly T[],
  after: readonly T[],
  known?: PlaceShift
): CommonChanges<T> | null {
  const old = rootChanges(before)
  for (const now of formsOf(after)) {
    if (old.base === now.base) return { old, now }
    const shift = known?.base === now.base ? known : shiftTo(now.base)
    if (shift?.from === old.base) return { old, now, shift }
  }
  return null
}

/**
 * The shift from an array to a later one, if only one removal came since
 * `known`, which leads from the same array to one in between.
 */
export function followShift(
  before: readonly unknown[],
  known: PlaceShift | undefined,
  after: readonly unknown[]
): PlaceShift | undefined {
  const from = known?.base ?? rootChanges(before).base
  for (const { base } of formsOf(after)) {
    if (base === from) return known
    const next = shiftTo(base)
    if (next?.from === from) return joinShifts(known, next)
  }
  return known
}

function formsOf<T>(records: readonly T[]): readonly RecordChanges<T>[] {
  const now = rootChanges(records)
  const growth = growths.get(now.base)
  return growth ? [now, fromOlder(growth, now)] : [now]
}

/** Several readers ask for the same changes in each frame. */
const older = new WeakMap<
  ReadonlyMap<number, unknown>,
  { readonly growth: Growth; readonly changed: ReadonlyMap<number, unknown> }
>()

function fromOlder<T>(growth: Growth, own: RecordChanges<T>): RecordChanges<T> {
  const { base, changed } = growth.from as RecordChanges<T>
  if (own.changed.size === 0) return { base, changed, raised: own.raised }
  let known = older.get(own.changed)
  if (known?.growth !== growth) {
    known = { growth, changed: new Map([...changed, ...own.changed]) }
    older.set(own.changed, known)
  }
  return {
    base,
    changed: known!.changed as ReadonlyMap<number, T>,
    raised: own.raised
  }
}

/** Apart from the rest, so that its function does not keep older graphs alive. */
function newerCounts(
  all: ReadonlyMap<string, number>,
  more: ReadonlyMap<string, number>
) {
  return { all, more, get: (key: string) => more.get(key) ?? all.get(key) }
}
