import type { Point } from '@graphspotlight/core'

import type { PackablePart } from './hierarchical-packing.js'
import type { PinPlacement } from './hierarchical-pins.js'
import type { PreviousPicture } from './hierarchical-previous.js'
import type { Work } from './slices.js'
import type {
  LayoutInput,
  LayoutNodePosition,
  LayoutResult,
  LayoutSize
} from './types.js'
import { freezeLayoutResult, freezePoint } from './utils.js'

export type Part = Pick<LayoutInput, 'nodes' | 'edges'>

/** An arranged part, with the middle of every node and the bent edges. */
export interface ArrangedPart extends PackablePart {
  readonly centers: ReadonlyMap<string, Point>
  readonly routes: ReadonlyMap<string, readonly Point[]>
  /** Only for a part that was arranged around pinned nodes. */
  readonly placement?: PinPlacement
}

export interface PinnedNodes {
  readonly places: ReadonlyMap<string, Point>
  /** The picture without pins, to which the new one stays close. */
  readonly guide: PreviousPicture
}

export interface PinnedPart extends PinnedNodes {
  readonly labels: {
    readonly names: ReadonlyMap<string, number>
    readonly nameHeights: ReadonlyMap<string, number>
    readonly edges: ReadonlyMap<string, LayoutSize>
  }
  /** Keeps the layers and the order that the part has without pins. */
  readonly keepsLayers?: boolean
  /** Leaves enough room between the layers for the largest node. */
  readonly isCareful?: boolean
}

/** Differences below this do not count as another place. */
const SAME_PLACE = 0.5
/** With more crossings than this, other layers may be better. */
const MAX_MORE_CROSSINGS = 1.1
/** Other layers move many nodes, so they have to save crossings. */
const WORTH_NEW_LAYERS = 0.9

const isSamePlace = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) <= SAME_PLACE && Math.abs(a.y - b.y) <= SAME_PLACE

const between = (from: Point, to: Point) => ({
  x: to.x - from.x,
  y: to.y - from.y
})

/** The pinned nodes of the graph that have a usable place. */
export function findPins(
  { nodes }: Part,
  fixed: readonly LayoutNodePosition[]
): ReadonlyMap<string, Point> {
  const keys = new Set<string>(nodes.map(({ key }) => key))
  return new Map(
    fixed.flatMap(({ key, position: { x, y } }) =>
      keys.has(key) && Number.isFinite(x) && Number.isFinite(y)
        ? [[key as string, { x, y }] as const]
        : []
    )
  )
}

/**
 * Moves the whole picture so that all pinned nodes are in their places. Returns
 * undefined if no single move does that.
 */
export function moveToPins(
  result: LayoutResult,
  pins: ReadonlyMap<string, Point>
): LayoutResult | undefined {
  const moves = result.positions.flatMap(({ key, position }) => {
    const pin = pins.get(key)
    return pin ? between(position, pin) : []
  })
  const by = moves[0]
  if (!moves.every((move) => isSamePlace(move, by))) return undefined
  const move = ({ x, y }: Point) => freezePoint({ x: x + by.x, y: y + by.y })
  const { minX, minY, maxX, maxY, width, height } = result.bounds!
  const moved = freezeLayoutResult(
    result.positions.map((node) => ({
      ...node,
      position: pins.get(node.key) ?? move(node.position)
    })),
    {
      minX: minX + by.x,
      minY: minY + by.y,
      maxX: maxX + by.x,
      maxY: maxY + by.y,
      width,
      height
    },
    result.provenance
  )
  const { edgeRoutes } = result
  if (edgeRoutes?.mode !== 'replace') return moved
  // The ends of a route have to be exactly where the nodes are.
  const ends = new Map(
    result.positions.map(({ position }, index) => [
      position,
      moved.positions[index].position
    ])
  )
  return Object.freeze({
    ...moved,
    edgeRoutes: Object.freeze({
      mode: 'replace' as const,
      items: Object.freeze(
        edgeRoutes.items.map((route) =>
          Object.freeze({
            ...route,
            points: Object.freeze(
              route.points.map((point) => ends.get(point) ?? move(point))
            )
          })
        )
      )
    })
  })
}

/**
 * Arranges each part around its pinned nodes, as close to its usual picture as
 * they allow. Parts that would overlap share their layers instead, side by side
 * in the order of their pinned nodes.
 */
export function* arrangeHeld(
  parts: readonly Part[],
  pinned: PinnedPart,
  arrange: (part: Part, pinned?: PinnedPart) => Work<ArrangedPart | undefined>,
  gap: number,
  side: 'x' | 'y'
): Work<ArrangedPart[]> {
  const sideOf = ({ nodes }: Part) => {
    const pins = nodes.flatMap(({ key }) => pinned.places.get(key) ?? [])
    return pins.reduce((sum, pin) => sum + pin[side], 0) / pins.length
  }
  let open = [...parts]
    .sort((a, b) => sideOf(a) - sideOf(b))
    .map((part) => ({
      parts: [part],
      placed: undefined as ArrangedPart | undefined
    }))
  for (;;) {
    const joined: typeof open = []
    for (const group of open) {
      group.placed ??= yield* holdPart(
        {
          nodes: group.parts.flatMap(({ nodes }) => nodes),
          edges: group.parts.flatMap(({ edges }) => edges)
        },
        pinned,
        arrange
      )
      const { box } = group.placed
      const at = joined.findIndex(
        ({ placed }) => placed && overlap(placed.box, box, gap)
      )
      if (at < 0) joined.push(group)
      else
        joined[at] = {
          parts: [...joined[at].parts, ...group.parts].sort(
            (a, b) => sideOf(a) - sideOf(b)
          ),
          placed: undefined
        }
    }
    if (joined.length === open.length)
      return joined.map(({ placed }) => placed!)
    open = joined
  }
}

function* holdPart(
  part: Part,
  pinned: PinnedPart,
  arrange: (part: Part, pinned?: PinnedPart) => Work<ArrangedPart | undefined>
): Work<ArrangedPart> {
  const { places, guide } = pinned
  const own = part.nodes.flatMap(({ key }) => (places.has(key) ? key : []))
  const moves = own.map((key) =>
    between(guide.positions.get(key)!, places.get(key)!)
  )
  if (moves.every((move) => isSamePlace(move, moves[0]))) {
    const usual = (yield* arrange(part))!
    const by = between(usual.centers.get(own[0])!, places.get(own[0])!)
    // Parts that share their layers are no longer as they were in the guide.
    if (
      own.every((key) =>
        isSamePlace(between(usual.centers.get(key)!, places.get(key)!), by)
      )
    )
      return movePart(usual, by, places)
  }
  const kept = yield* arrange(part, { ...pinned, keepsLayers: true })
  if (kept) {
    const { before, after } = kept.placement!
    if (after <= MAX_MORE_CROSSINGS * before + 1) return kept
  }
  const planned =
    (yield* arrange(part, pinned)) ??
    (yield* arrange(part, { ...pinned, isCareful: true }))!
  return kept &&
    planned.placement!.after > WORTH_NEW_LAYERS * kept.placement!.after
    ? kept
    : planned
}

function overlap(
  a: PackablePart['box'],
  b: PackablePart['box'],
  gap: number
): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  )
}

function movePart(
  part: ArrangedPart,
  by: Point,
  pins: ReadonlyMap<string, Point>
): ArrangedPart {
  const move = ({ x, y }: Point) => ({ x: x + by.x, y: y + by.y })
  return {
    ...part,
    centers: new Map(
      [...part.centers].map(([key, center]) => [
        key,
        pins.get(key) ?? move(center)
      ])
    ),
    routes: new Map(
      [...part.routes].map(([key, points]) => [key, points.map(move)])
    ),
    box: { ...part.box, ...move(part.box) }
  }
}

/** The usual picture, moved as far as the pinned nodes on average. */
export function moveWithPins({
  places,
  guide
}: PinnedNodes): Pick<PreviousPicture, 'positions'> {
  let x = 0
  let y = 0
  for (const [key, pin] of places) {
    const move = between(guide.positions.get(key)!, pin)
    x += move.x / places.size
    y += move.y / places.size
  }
  return {
    positions: new Map(
      [...guide.positions].map(([key, place]) => [
        key,
        { x: place.x + x, y: place.y + y }
      ])
    )
  }
}
