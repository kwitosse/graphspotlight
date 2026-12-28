import { addIncidentEdges } from './incident-edges.js'
import type { RenderSnapshot } from './contract.js'
import { createEdgeShaper } from './edge-geometry.js'
import { commonChanges } from './grown-records.js'
import { sameNodeBody } from './node-shapes.js'
import {
  edgeEndPlaces,
  recordChanges,
  type RecordChanges
} from './record-changes.js'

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
 * Places whose records or whose order differ, also of appended ones. Null if
 * the arrays come from different bases.
 */
export function differentPlaces<T>(
  before: readonly T[],
  after: readonly T[]
): Set<number> | null {
  const common = before === after ? null : commonChanges(before, after)
  if (!common) return before === after ? new Set() : null
  const [old, now] = common
  const { base } = now
  const places = new Set<number>()
  for (const place of [...old.changed.keys(), ...now.changed.keys()])
    if (
      (old.changed.get(place) ?? base[place]) !==
      (now.changed.get(place) ?? base[place])
    )
      places.add(place)
  if (
    old.raised.length !== now.raised.length ||
    old.raised.some((place, index) => place !== now.raised[index])
  )
    for (const place of [...old.raised, ...now.raised]) places.add(place)
  return places
}

/**
 * Edges that look different between two states of a graph. A larger or
 * differently shaped node also moves the ends of its edges, and a new edge can
 * push those between the same two nodes aside.
 */
export function differentEdges(
  before: RenderSnapshot,
  after: RenderSnapshot,
  nodePlaces: ReadonlySet<number>
): Set<number> | null {
  const places = differentPlaces(before.edges, after.edges)
  if (!places) return null
  const oldNodes = recordChanges(before.nodes)
  const nodes = recordChanges(after.nodes)
  const edges = recordChanges(after.edges)
  for (const place of nodePlaces) {
    const old = oldNodes.changed.get(place) ?? oldNodes.base[place]
    const now = nodes.changed.get(place) ?? nodes.base[place]
    if (old && old !== now && !sameNodeBody(old, now))
      addIncidentEdges(
        edgeEndPlaces(edges, nodes),
        nodes.base.length,
        place,
        places
      )
  }
  if (before.edges.length !== after.edges.length) {
    const old = createEdgeShaper(before).fans
    const now = createEdgeShaper(after).fans
    if (now)
      for (let place = 0; place < before.edges.length; place++)
        if (
          now.count[place] !== (old?.count[place] ?? 1) ||
          now.index[place] !== (old?.index[place] ?? 0) ||
          now.centerable[place] !== (old?.centerable[place] ?? 0)
        )
          places.add(place)
  }
  return places
}
