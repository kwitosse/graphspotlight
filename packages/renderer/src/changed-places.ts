import { addIncidentEdges } from './incident-edges.js'
import type { RenderSnapshot } from './contract.js'
import { edgeFansOf } from './edge-geometry.js'
import { commonChanges } from './grown-records.js'
import { placeAfter, placeBefore, type PlaceShift } from './moved-places.js'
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
 * Places in `after` whose records or whose order differ, also of appended ones.
 * Null if the arrays have no base in common. Removed records have no place, see
 * `commonChanges`.
 */
export function differentPlaces<T>(
  before: readonly T[],
  after: readonly T[],
  known?: PlaceShift
): Set<number> | null {
  if (before === after) return new Set()
  const common = commonChanges(before, after, known)
  if (!common) return null
  const { old, now, shift } = common
  const places = new Set<number>()
  const compare = (place: number) => {
    const from = placeBefore(shift, place)
    // An item can also be new since `before`.
    const record =
      from < 0 || from >= before.length
        ? undefined
        : (old.changed.get(from) ?? old.base[from])
    if (record !== (now.changed.get(place) ?? now.base[place]))
      places.add(place)
  }
  for (const place of now.changed.keys()) compare(place)
  for (const from of old.changed.keys()) {
    const place = placeAfter(shift, from)
    if (place >= 0) compare(place)
  }
  const raised = old.raised
    .map((place) => placeAfter(shift, place))
    .filter((place) => place >= 0)
  if (
    raised.length !== now.raised.length ||
    raised.some((place, index) => place !== now.raised[index])
  )
    for (const place of [...raised, ...now.raised]) places.add(place)
  return places
}

/** The shifts of nodes and edges between two snapshots, if known. */
export interface SnapshotShift {
  readonly nodes?: PlaceShift | undefined
  readonly edges?: PlaceShift | undefined
}

/**
 * Edges that look different between two states of a graph. A larger or
 * differently shaped node also moves the ends of its edges, and a new or removed
 * edge can push those between the same two nodes aside.
 */
export function differentEdges(
  before: RenderSnapshot,
  after: RenderSnapshot,
  nodePlaces: ReadonlySet<number>,
  known: SnapshotShift = {}
): Set<number> | null {
  const places = differentPlaces(before.edges, after.edges, known.edges)
  if (!places) return null
  const oldNodes = recordChanges(before.nodes)
  const nodes = recordChanges(after.nodes)
  const edges = recordChanges(after.edges)
  const nodeShift = commonChanges(before.nodes, after.nodes, known.nodes)?.shift
  for (const place of nodePlaces) {
    const from = placeBefore(nodeShift, place)
    const old = oldNodes.changed.get(from) ?? oldNodes.base[from]
    const now = nodes.changed.get(place) ?? nodes.base[place]
    if (old && old !== now && !sameNodeBody(old, now))
      addIncidentEdges(
        edgeEndPlaces(edges, nodes),
        nodes.base.length,
        place,
        places
      )
  }
  const shift = commonChanges(before.edges, after.edges, known.edges)?.shift
  if (shift || before.edges.length !== after.edges.length) {
    const old = edgeFansOf(before)
    const now = edgeFansOf(after)
    // The same object also stands for the same places.
    if (shift ? old || now : old !== now)
      for (let place = 0; place < after.edges.length; place++) {
        const from = placeBefore(shift, place)
        if (from < 0 || from >= before.edges.length) continue
        const was = old?.at(from)
        const is = now?.at(place)
        if (
          (is?.count ?? 1) !== (was?.count ?? 1) ||
          (is?.index ?? 0) !== (was?.index ?? 0) ||
          (is?.centerable ?? false) !== (was?.centerable ?? false)
        )
          places.add(place)
      }
  }
  return places
}
