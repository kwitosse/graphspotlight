import type { Point } from '@graphspotlight/core'

import { packParts, type PackablePart } from './hierarchical-packing.js'
import type { LayoutSize } from './types.js'

/** Directions to try. Half a turn is enough, the rest only swaps the sides. */
const TURNS = 36
/** The first picture is not enlarged beyond this, so more room is no gain. */
const MOST_ZOOM = 1.25
/** A turn that gains less than this share is not worth a slanted picture. */
const WORTH = 0.98
/** Small parts lie along the longer side of the view, even in a larger box. */
const ACROSS = 0.8
/** A part with more than this share of the nodes shapes the whole picture. */
const MAIN_SHARE = 0.5
/** Room between separate parts of the graph. */
const PART_GAP = 44

interface Extent {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/**
 * Turns a picture so that it can be shown as large as possible in a view of the
 * given size. Parts without a link between them are turned one by one and
 * packed into the shape of the view. Distances inside a part do not change.
 */
export function* fitShapeToView(
  points: readonly Point[],
  links: readonly (readonly [number, number])[],
  sizes: readonly LayoutSize[],
  view: LayoutSize
): Generator<void, { readonly points: Point[]; readonly zoom: number }> {
  const result = [...points]
  const parts = findParts(points.length, links)
  yield
  const fillsView = (extent: Extent) =>
    Math.min(MOST_ZOOM, zoomToFit(extent, view))
  const staysSmall = (extent: Extent) => {
    const { width, height } = sizeOf(extent)
    return (
      (liesAlong(extent, view) ? 1 : ACROSS) /
      ((width + PART_GAP) * (height + PART_GAP))
    )
  }
  const boxes: PackablePart[] = []
  for (const part of parts) {
    const { angle, extent } = yield* findTurn(
      part,
      points,
      sizes,
      part.length > points.length * MAIN_SHARE ? fillsView : staysSmall,
      view
    )
    turn(part, result, angle)
    boxes.push({
      box: { x: extent.left, y: extent.top, ...sizeOf(extent) },
      moved: { x: 0, y: 0 }
    })
  }
  if (parts.length > 1) packParts(boxes, PART_GAP, view.width / view.height)
  for (const [index, part] of parts.entries()) {
    const { x, y } = boxes[index]!.moved
    for (const node of part)
      result[node] = { x: result[node]!.x + x, y: result[node]!.y + y }
    yield
  }
  const everything = measure([...result.keys()], result, sizes, 0)
  return { points: result, zoom: fillsView(everything) }
}

/** The zoom at which a picture of this extent fills the view. */
function zoomToFit(extent: Extent, view: LayoutSize): number {
  const { width, height } = sizeOf(extent)
  return Math.min(
    view.width / Math.max(1, width),
    view.height / Math.max(1, height)
  )
}

/** Whether the longer side of a box is that of the view. */
function liesAlong(extent: Extent, view: LayoutSize): boolean {
  const { width, height } = sizeOf(extent)
  return view.width >= view.height ? width >= height : height >= width
}

const sizeOf = ({ left, right, top, bottom }: Extent): LayoutSize => ({
  width: right - left,
  height: bottom - top
})

/** The turn with the highest score, and among equal ones the smallest box. */
function* findTurn(
  part: readonly number[],
  points: readonly Point[],
  sizes: readonly LayoutSize[],
  scoreOf: (extent: Extent) => number,
  view: LayoutSize
): Generator<void, { readonly angle: number; readonly extent: Extent }> {
  const candidates: {
    readonly angle: number
    readonly extent: Extent
    readonly score: number
    readonly area: number
  }[] = []
  // A single node looks the same from everywhere.
  const turns = part.length === 1 ? 1 : TURNS
  for (let step = 0; step < turns; step++) {
    const angle = (step / TURNS) * Math.PI
    const extent = measure(part, points, sizes, angle)
    const { width, height } = sizeOf(extent)
    candidates.push({
      angle,
      extent,
      score: scoreOf(extent),
      area: (width * height) / (liesAlong(extent, view) ? 1 : ACROSS)
    })
    if (part.length > 1000) yield
  }
  const enough = WORTH * Math.max(...candidates.map(({ score }) => score))
  return candidates
    .filter(({ score }) => score >= enough)
    .reduce((best, next) => (next.area < best.area ? next : best))
}

function measure(
  part: readonly number[],
  points: readonly Point[],
  sizes: readonly LayoutSize[],
  angle: number
): Extent {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const node of part) {
    const point = points[node]!
    const { width, height } = sizes[node]!
    const x = point.x * cos - point.y * sin
    const y = point.x * sin + point.y * cos
    left = Math.min(left, x - width / 2)
    right = Math.max(right, x + width / 2)
    top = Math.min(top, y - height / 2)
    bottom = Math.max(bottom, y + height / 2)
  }
  return { left, right, top, bottom }
}

function turn(part: readonly number[], points: Point[], angle: number): void {
  if (angle === 0) return
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  for (const node of part) {
    const { x, y } = points[node]!
    points[node] = { x: x * cos - y * sin, y: x * sin + y * cos }
  }
}

/** The nodes of each connected part, in the order of the graph. */
function findParts(
  count: number,
  links: readonly (readonly [number, number])[]
): number[][] {
  const parents = Uint32Array.from({ length: count }, (_, node) => node)
  const rootOf = (node: number): number => {
    while (parents[node] !== node) {
      parents[node] = parents[parents[node]!]!
      node = parents[node]!
    }
    return node
  }
  for (const [source, target] of links) {
    const a = rootOf(source)
    const b = rootOf(target)
    parents[Math.max(a, b)] = Math.min(a, b)
  }
  const parts = new Map<number, number[]>()
  for (let node = 0; node < count; node++) {
    const root = rootOf(node)
    const part = parts.get(root)
    if (part) part.push(node)
    else parts.set(root, [node])
  }
  return [...parts.values()]
}
