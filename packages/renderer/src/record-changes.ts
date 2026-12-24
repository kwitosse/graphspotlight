import type { GraphId } from '@graphspotlight/core'
import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { arePreparedRecords, prepareRecords } from './immutable-snapshot.js'

/**
 * How a frozen array of records differs from the last fully built one. Hovering
 * or dragging one item of a large graph changes a few records, so caches and
 * GPU buffers built for `base` stay usable.
 *
 * @internal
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
 * @internal
 */
export function areFewChanges(count: number, total: number): boolean {
  return count <= Math.max(256, total / 8)
}

const unchanged = new Map<number, never>()
const known = new WeakMap<object, RecordChanges<unknown>>()

/** @internal */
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
 * @internal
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
 * @internal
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

const placeMaps = new WeakMap<object, ReadonlyMap<GraphId, number>>()

/**
 * Places by key, shared by all arrays with the same base. Labels use IDs.
 *
 * @internal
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
 * @internal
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
 * @internal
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
