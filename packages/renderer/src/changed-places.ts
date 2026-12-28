import { addIncidentEdges } from './incident-edges.js'
import type { RenderEdge, RenderNode } from './contract.js'
import { sameNodeBody } from './node-shapes.js'
import { edgeEndPlaces, type RecordChanges } from './record-changes.js'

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
