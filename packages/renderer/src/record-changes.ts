import type { GraphId } from '@graphspotlight/core'
import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { sameNodeBody } from './node-shapes.js'
import { arePreparedRecords, prepareRecords } from './immutable-snapshot.js'

/**
 * How a frozen array of records differs from the last fully built one. Hovering
 * or dragging one item of a large graph changes a few records, so caches and
 * GPU buffers built for `base` stay usable.
 *
 * @hidden
 */
export interface RecordChanges<T> {
  readonly base: readonly T[]
  /** Replaced records by their place in `base`. */
  readonly changed: ReadonlyMap<number, T>
  /** Places in `base` of records moved to the end, in their new order. */
  readonly raised: readonly number[]
}

/**
 * Whether so few records changed that keeping the base is worth it.
 *
 * @hidden
 */
export function areFewChanges(count: number, total: number): boolean {
  return count <= Math.max(256, total / 8)
}

const unchanged = new Map<number, never>()
const known = new WeakMap<object, RecordChanges<unknown>>()

/** @hidden */
export function recordChanges<T>(records: readonly T[]): RecordChanges<T> {
  return (
    (known.get(records) as RecordChanges<T> | undefined) ?? {
      base: records,
      changed: unchanged,
      raised: []
    }
  )
}

/**
 * Copies frozen records with some of them replaced. Every place keeps its key.
 * A replacement identical to the base record undoes an earlier change.
 *
 * @hidden
 */
export function replaceRecords<T extends object>(
  records: readonly T[],
  replacements: ReadonlyMap<number, T>
): readonly T[] {
  if (replacements.size === 0) return records
  const { base, changed, raised } = recordChanges(records)
  if (raised.length > 0 || !arePreparedRecords(records))
    throw new Error('Only frozen records in their original order can change.')
  const next = new Map(changed)
  const result = [...records]
  for (const [place, record] of replacements) {
    result[place] = record
    if (base[place] === record) next.delete(place)
    else next.set(place, record)
  }
  if (next.size === 0) return base
  prepareRecords(result)
  if (areFewChanges(next.size, base.length))
    known.set(result, { base, changed: next, raised })
  return result
}

/**
 * Copies frozen records with those at `places` moved to the end.
 *
 * @hidden
 */
export function raiseRecords<T extends object>(
  records: readonly T[],
  places: readonly number[]
): readonly T[] {
  if (places.length === 0) return records
  const result = [...records]
  const sorted = [...places].sort((a, b) => a - b)
  sorted.forEach((place, index) => {
    result.copyWithin(
      place - index,
      place + 1,
      sorted[index + 1] ?? records.length
    )
  })
  places.forEach((place, index) => {
    result[records.length - places.length + index] = records[place]
  })
  if (!arePreparedRecords(records)) return result
  prepareRecords(result)
  known.set(result, { ...recordChanges(records), raised: places })
  return result
}

/** Visits all records in the order of the array, with their places. */
export function eachInOrder<T>(
  { base, changed, raised }: RecordChanges<T>,
  visit: (record: T, place: number) => void
): void {
  const last = raised.length > 0 ? new Set(raised) : null
  for (let place = 0; place < base.length; place++)
    if (!last?.has(place)) visit(changed.get(place) ?? base[place], place)
  for (const place of raised) visit(changed.get(place) ?? base[place], place)
}

/**
 * Places whose records or whose order differ. Null if the arrays come from
 * different bases.
 */
export function differentPlaces<T>(
  before: RecordChanges<T>,
  after: RecordChanges<T>
): Set<number> | null {
  const { base } = after
  if (before.base !== base) return null
  const places = new Set<number>()
  for (const place of [...before.changed.keys(), ...after.changed.keys()])
    if (
      (before.changed.get(place) ?? base[place]) !==
      (after.changed.get(place) ?? base[place])
    )
      places.add(place)
  if (
    before.raised.length !== after.raised.length ||
    before.raised.some((place, index) => place !== after.raised[index])
  )
    for (const place of [...before.raised, ...after.raised]) places.add(place)
  return places
}

/**
 * Edges that look different between two states of a graph. A larger or
 * differently shaped node also moves the ends of its edges.
 */
export function differentEdges(
  nodes: readonly [
    before: RecordChanges<RenderNode>,
    after: RecordChanges<RenderNode>
  ],
  edges: readonly [
    before: RecordChanges<RenderEdge>,
    after: RecordChanges<RenderEdge>
  ],
  nodePlaces: ReadonlySet<number>
): Set<number> | null {
  const places = differentPlaces(...edges)
  if (!places) return null
  const [before, after] = nodes
  for (const place of nodePlaces) {
    const old = before.changed.get(place) ?? before.base[place]
    const now = after.changed.get(place) ?? after.base[place]
    if (old !== now && !sameNodeBody(old, now))
      addIncidentEdges(
        edgeEndPlaces(edges[1], after),
        after.base.length,
        place,
        places
      )
  }
  return places
}

/**
 * A filter that remembers which records of the last base passed. After a
 * change to a few records it tests only those. The test must depend on nothing
 * but the record.
 *
 * @hidden
 */
export function createRecordFilter<T extends object>(
  passes: (record: T) => boolean
): (records: readonly T[]) => readonly T[] {
  let base: readonly T[] | undefined
  let places: readonly number[] = []
  let found: readonly T[] = []
  let last: { source: readonly T[]; result: readonly T[] } | undefined
  return (records) => {
    if (last?.source === records) return last.result
    // An array that can still change has to be searched again.
    if (!arePreparedRecords(records)) return records.filter(passes)
    const changes = recordChanges(records)
    if (changes.base !== base) {
      base = changes.base
      const hits: number[] = []
      for (let place = 0; place < base.length; place++)
        if (passes(base[place])) hits.push(place)
      places = hits
      found = hits.map((place) => changes.base[place])
    }
    const result =
      records === base ? found : filterChanged(changes, places, passes)
    last = { source: records, result }
    return result
  }
}

function filterChanged<T>(
  { base, changed, raised }: RecordChanges<T>,
  hits: readonly number[],
  passes: (record: T) => boolean
): readonly T[] {
  const last = new Set(raised)
  const inPlace = hits.filter(
    (place) => !changed.has(place) && !last.has(place)
  )
  for (const [place, record] of changed)
    if (!last.has(place) && passes(record)) inPlace.push(place)
  inPlace.sort((a, b) => a - b)
  const recordAt = (place: number) => changed.get(place) ?? base[place]
  return [
    ...inPlace.map(recordAt),
    ...raised.map(recordAt).filter((record) => passes(record))
  ]
}

const placeMaps = new WeakMap<object, ReadonlyMap<GraphId, number>>()

/**
 * Places by key, shared by all arrays with the same base. Labels use IDs.
 *
 * @hidden
 */
export function recordPlaces({
  base
}: RecordChanges<RenderNode | RenderEdge | RenderLabel>): ReadonlyMap<
  GraphId,
  number
> {
  let places = placeMaps.get(base)
  if (!places) {
    const found = (places = new Map<GraphId, number>())
    for (let place = 0; place < base.length; place++) {
      const record = base[place]
      found.set('key' in record ? record.key : record.id, place)
    }
    if (arePreparedRecords(base)) placeMaps.set(base, places)
  }
  return places
}

const edgeEnds = new WeakMap<
  object,
  { readonly nodes: object; readonly ends: Int32Array }
>()

/**
 * Two node places per edge of the base, for its source and its target. Keys
 * without a node get numbers above all places.
 *
 * @hidden
 */
export function edgeEndPlaces(
  edges: RecordChanges<RenderEdge>,
  nodes: RecordChanges<RenderNode>
): Int32Array {
  const cached = edgeEnds.get(edges.base)
  if (cached?.nodes === nodes.base) return cached.ends
  const places = recordPlaces(nodes)
  const ends = new Int32Array(edges.base.length * 2)
  let missing: Map<string, number> | undefined
  const placeOf = (key: string): number => {
    const place = places.get(key) ?? missing?.get(key)
    if (place !== undefined) return place
    const next = nodes.base.length + (missing ??= new Map()).size
    missing.set(key, next)
    return next
  }
  for (let place = 0; place < edges.base.length; place++) {
    ends[place * 2] = placeOf(edges.base[place].sourceKey)
    ends[place * 2 + 1] = placeOf(edges.base[place].targetKey)
  }
  if (arePreparedRecords(edges.base) && arePreparedRecords(nodes.base))
    edgeEnds.set(edges.base, { nodes: nodes.base, ends })
  return ends
}

const incidence = new WeakMap<
  Int32Array,
  { readonly starts: Uint32Array; readonly edges: Uint32Array }
>()

/**
 * Adds the places of all edges at a node.
 *
 * @hidden
 */
export function addIncidentEdges(
  ends: Int32Array,
  nodeCount: number,
  node: number,
  result: Set<number>
): void {
  let known = incidence.get(ends)
  if (!known) {
    const starts = new Uint32Array(nodeCount + 1)
    for (const end of ends) if (end < nodeCount) starts[end]++
    let sum = 0
    for (let i = 0; i <= nodeCount; i++) starts[i] = sum += starts[i]
    const edges = new Uint32Array(sum)
    for (let i = ends.length - 1; i >= 0; i--)
      if (ends[i] < nodeCount) edges[--starts[ends[i]]] = i >>> 1
    incidence.set(ends, (known = { starts, edges }))
  }
  for (let i = known.starts[node]; i < known.starts[node + 1]; i++)
    result.add(known.edges[i])
}
