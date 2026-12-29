import type { RenderEdge, RenderNode } from './contract.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import { edgeCounts } from './label-order.js'
import {
  areFewChanges,
  edgeEnds,
  placeMaps,
  recordChanges,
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
    known.ends.every((end) => end < nodes.length)
  ) {
    const ends = new Int32Array(after.edges.length * 2)
    ends.set(known.ends)
    ends.set(newEnds, known.ends.length)
    edgeEnds.set(after.edges, { nodes: after.nodes, ends })
  }

  const counts = added.length > 0 && edgeCounts.get(edges)
  if (counts) {
    // Copies only what changed since the counts were made.
    const more = new Map(counts.more)
    const next = newerCounts(counts.all, more)
    for (const { sourceKey, targetKey } of added)
      for (const key of new Set([sourceKey, targetKey]))
        more.set(key, (next.get(key) ?? 0) + 1)
    edgeCounts.set(after.edges, next)
  }
}

/** Like `recordChanges`, but from the base before items were appended. */
export function rootChanges<T>(records: readonly T[]): RecordChanges<T> {
  const own = recordChanges(records)
  const growth = growths.get(own.base)
  return growth && !growth.startsOver ? fromOlder(growth, own) : own
}

/** Both arrays from one base, or null if they have none in common. */
export function commonChanges<T>(
  before: readonly T[],
  after: readonly T[]
): readonly [RecordChanges<T>, RecordChanges<T>] | null {
  const old = rootChanges(before)
  const now = rootChanges(after)
  if (old.base === now.base) return [old, now]
  const growth = growths.get(now.base)
  return growth?.from.base === old.base ? [old, fromOlder(growth, now)] : null
}

function fromOlder<T>(growth: Growth, own: RecordChanges<T>): RecordChanges<T> {
  const { base, changed } = growth.from as RecordChanges<T>
  return {
    base,
    changed:
      own.changed.size > 0 ? new Map([...changed, ...own.changed]) : changed,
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
