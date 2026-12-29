import type { EdgeMarkerShape, ResolvedEdgeMarkerStyle } from './contract.js'

/** Distance behind the tip and to the side, in lengths of the marker. */
export type MarkerPoint = readonly [back: number, side: number]

export interface MarkerLine {
  readonly points: readonly MarkerPoint[]
  readonly closed: boolean
}

/** What a marker looks like around its tip, in CSS pixels. */
export interface MarkerDrawing {
  readonly filled: boolean
  readonly lines: readonly MarkerLine[]
  readonly strokeWidth: number
  /** The line of the edge ends this far behind the tip. */
  readonly depth: number
  /** Corners that a stroke reaches with its miters. */
  readonly corners?: readonly MarkerPoint[]
}

/** Half the angle of an open arrow. */
const OPEN = Math.PI / 6
const BACK = Math.cos(Math.PI / 7)
const SIDE = Math.sin(Math.PI / 7)

const bar = (back: number): MarkerLine => ({
  points: [
    [back, 0.4],
    [back, -0.4]
  ],
  closed: false
})
const foot = (length: number): MarkerLine => ({
  points: [
    [0, 0.45],
    [length, 0],
    [0, -0.45]
  ],
  closed: false
})
/** From the ring to the node, because the line itself ends at the ring. */
const toe = (length: number): MarkerLine => ({
  points: [
    [length, 0],
    [0, 0]
  ],
  closed: false
})
const RING = 20
const ring = (center: number, radius: number): MarkerLine => ({
  points: Array.from({ length: RING }, (_, index) => {
    const angle = (index / RING) * Math.PI * 2
    return [center - Math.cos(angle) * radius, Math.sin(angle) * radius]
  }),
  closed: true
})

const OUTLINES: Partial<Record<EdgeMarkerShape, readonly MarkerPoint[]>> = {
  triangle: [
    [0, 0],
    [BACK, SIDE],
    [BACK, -SIDE]
  ],
  diamond: [
    [0, 0],
    [0.5, 0.5],
    [1, 0],
    [0.5, -0.5]
  ],
  circle: ring(0.5, 0.5).points
}
/** The signs of a data model: how many rows of a table a line stands for. */
const CROWS_FEET: Partial<Record<EdgeMarkerShape, readonly MarkerLine[]>> = {
  'crow-one': [bar(0.4), bar(0.75)],
  'crow-many': [foot(0.8)],
  'crow-zero-or-one': [bar(0.3), toe(0.56), ring(0.78, 0.22)],
  'crow-zero-or-many': [foot(0.56), toe(0.56), ring(0.78, 0.22)],
  'crow-one-or-many': [foot(0.65), bar(0.9)]
}

/** Null for the plain solid shapes, which every renderer draws directly. */
export function markerDrawing(
  marker: ResolvedEdgeMarkerStyle,
  edgeWidth: number
): MarkerDrawing | null {
  const { shape, size } = marker
  // Lines thicker than this would fill the shape.
  const strokeWidth = Math.min(Math.max(1, edgeWidth), Math.max(1, size / 5))
  const crow = CROWS_FEET[shape]
  if (crow)
    return {
      filled: false,
      strokeWidth,
      depth: shape.startsWith('crow-zero') ? size : 0,
      lines: scaled(crow, size)
    }
  if (shape === 'open-arrow') {
    // The outer corner of the stroke is the tip, not its middle.
    const inset = strokeWidth / 2 / Math.sin(OPEN)
    const back = Math.max(inset, size * Math.cos(OPEN))
    const side = (back - inset) * Math.tan(OPEN)
    return {
      filled: false,
      strokeWidth,
      depth: edgeWidth > 1.5 ? inset * 2 : 0,
      lines: [
        {
          points: [
            [back, side],
            [inset, 0],
            [back, -side]
          ],
          closed: false
        }
      ]
    }
  }
  const outline = shape === 'custom' ? marker.points : OUTLINES[shape]
  if (!outline || (!marker.hollow && shape !== 'custom')) return null
  const [{ points }] = scaled([{ points: outline, closed: true }], size)
  const drawn = marker.hollow ? insetPolygon(points, strokeWidth / 2) : points
  return {
    filled: !marker.hollow,
    strokeWidth,
    // In the middle of the outline, which hides the end of the line.
    depth: depthAlongLine(drawn),
    lines: [{ points: drawn, closed: true }],
    corners: points
  }
}

function scaled(lines: readonly MarkerLine[], size: number): MarkerLine[] {
  return lines.map(({ points, closed }) => ({
    points: points.map(([back, side]) => [back * size, side * size] as const),
    closed
  }))
}

/** Where a line that comes from behind meets the outline. */
function depthAlongLine(points: readonly MarkerPoint[]): number {
  let depth = 0
  points.forEach(([back, side], index) => {
    const [nextBack, nextSide] = points[(index + 1) % points.length]
    if (side === 0) depth = Math.max(depth, back)
    else if (side * nextSide < 0)
      depth = Math.max(
        depth,
        back + ((nextBack - back) * side) / (side - nextSide)
      )
  })
  return depth
}

/** Moves every side inwards, so that a stroke stays inside the outline. */
function insetPolygon(
  points: readonly MarkerPoint[],
  distance: number
): MarkerPoint[] {
  const corners = points.filter(
    ([x, y], index) =>
      Math.hypot(
        x - points[(index + 1) % points.length][0],
        y - points[(index + 1) % points.length][1]
      ) > 1e-6
  )
  let area = 0
  corners.forEach(([x, y], index) => {
    const [nextX, nextY] = corners[(index + 1) % corners.length]
    area += x * nextY - nextX * y
  })
  return miterOffsets(corners, true).map(([x, y], index) => [
    corners[index][0] + x * distance * Math.sign(area),
    corners[index][1] + y * distance * Math.sign(area)
  ])
}

/** Sharper corners than this are cut off, as Canvas does. */
const MITER_LIMIT = 10

/**
 * For every corner, the way to the left side of a stroke of half width 1. Both
 * sides next to the corner stay parallel to the line.
 */
function miterOffsets(
  points: readonly MarkerPoint[],
  closed: boolean
): MarkerPoint[] {
  const count = points.length
  const normal = (index: number): MarkerPoint | null => {
    if (!closed && (index < 0 || index >= count - 1)) return null
    const [x, y] = points[(index + count) % count]
    const [nextX, nextY] = points[(index + 1) % count]
    const length = Math.hypot(nextX - x, nextY - y) || 1
    return [(y - nextY) / length, (nextX - x) / length]
  }
  return points.map((_, index) => {
    const before = normal(index - 1)
    const after = normal(index)
    const [ax, ay] = before ?? after ?? [0, 0]
    const [bx, by] = after ?? before ?? [0, 0]
    const x = ax + bx,
      y = ay + by
    const scale = Math.min(2 / (x * x + y * y || 1), MITER_LIMIT ** 2 / 2)
    return [x * scale, y * scale]
  })
}

type Point = Readonly<{ x: number; y: number }>

/**
 * The marker as triangles, six numbers each, for renderers without paths.
 *
 * @hidden
 */
export function markerTriangles(
  marker: Readonly<{
    filled: boolean
    lines: readonly Readonly<{ points: readonly Point[]; closed: boolean }>[]
    strokeWidth: number
  }>
): number[] {
  const out: number[] = []
  for (const { points, closed } of marker.lines) {
    if (marker.filled) {
      fillPolygon(points, out)
      continue
    }
    const half = marker.strokeWidth / 2
    const offsets = miterOffsets(
      points.map(({ x, y }) => [x, y] as const),
      closed
    )
    for (let index = closed ? 0 : 1; index < points.length; index++) {
      const from = (index + points.length - 1) % points.length
      const a = points[from],
        b = points[index]
      const [ax, ay] = offsets[from],
        [bx, by] = offsets[index]
      const corner = (p: Point, x: number, y: number) =>
        [p.x + x * half, p.y + y * half] as const
      const left = corner(a, ax, ay),
        right = corner(a, -ax, -ay),
        nextLeft = corner(b, bx, by),
        nextRight = corner(b, -bx, -by)
      out.push(...left, ...right, ...nextLeft)
      out.push(...nextLeft, ...right, ...nextRight)
    }
  }
  return out
}

/** Cuts off one corner after the other that has no other corner inside. */
function fillPolygon(points: readonly Point[], out: number[]): void {
  const rest = [...points]
  const cross = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  let area = 0
  for (let index = 1; index < rest.length - 1; index++)
    area += cross(rest[0], rest[index], rest[index + 1])
  const turn = Math.sign(area)
  while (rest.length >= 3) {
    let cut = rest.findIndex((b, index) => {
      const a = rest[(index + rest.length - 1) % rest.length]
      const c = rest[(index + 1) % rest.length]
      return (
        cross(a, b, c) * turn > 0 &&
        !rest.some(
          (p) =>
            p !== a &&
            p !== b &&
            p !== c &&
            cross(a, b, p) * turn >= 0 &&
            cross(b, c, p) * turn >= 0 &&
            cross(c, a, p) * turn >= 0
        )
      )
    })
    // Only corners on one line are left, or the outline crosses itself.
    if (cut < 0) cut = 0
    const a = rest[(cut + rest.length - 1) % rest.length]
    const c = rest[(cut + 1) % rest.length]
    out.push(a.x, a.y, rest[cut].x, rest[cut].y, c.x, c.y)
    rest.splice(cut, 1)
  }
}
