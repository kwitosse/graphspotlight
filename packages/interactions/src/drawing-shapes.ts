import type {
  GraphAnnotation,
  GraphAnnotationAnchor,
  GraphAnnotationResolution,
  ResolvedGraphAnnotation,
  ScreenPoint,
  WorldPoint
} from '@graphspotlight/renderer'

/** A place that a pointer has chosen: a node, or a point in the graph. */
export interface DrawingPlace {
  readonly point: WorldPoint
  readonly anchor: GraphAnnotationAnchor
}
type Shape = Pick<GraphAnnotation, 'anchor' | 'shape' | 'screenOffset'>

const at = (x: number, y: number): GraphAnnotationAnchor => ({
  type: 'world',
  position: { x, y }
})
const shifted = (anchor: GraphAnnotationAnchor, by: WorldPoint) =>
  anchor.type === 'world'
    ? at(anchor.position.x + by.x, anchor.position.y + by.y)
    : anchor

/** A shape between two places. */
export function spanDrawing(
  type: 'ellipse' | 'box' | 'arrow' | 'distance',
  from: DrawingPlace,
  to: DrawingPlace,
  isSquare: boolean
): Shape {
  if (type === 'arrow' || type === 'distance')
    return { anchor: from.anchor, shape: { type, to: to.anchor } }
  let width = to.point.x - from.point.x
  let height = to.point.y - from.point.y
  if (isSquare) {
    const side = Math.max(Math.abs(width), Math.abs(height))
    width = width < 0 ? -side : side
    height = height < 0 ? -side : side
  }
  return {
    anchor: at(from.point.x + width / 2, from.point.y + height / 2),
    shape: { type, size: sizeOf(width, height) }
  }
}
/** A shape without any width could not be drawn, saved or grabbed. */
const sizeOf = (width: number, height: number) => ({
  width: Math.max(Math.abs(width), 1e-3),
  height: Math.max(Math.abs(height), 1e-3)
})

/** What hangs on a node stays there, except for a line or an area. */
export function moveDrawing(
  { anchor, shape, screenOffset }: GraphAnnotation,
  by: WorldPoint,
  zoom: number
): Shape {
  if (anchor.type !== 'world' && shape && 'points' in shape)
    return {
      anchor,
      shape: {
        ...shape,
        points: shape.points.map(({ x, y }) => ({ x: x + by.x, y: y + by.y }))
      }
    }
  if (anchor.type !== 'world' && !shape)
    return {
      anchor,
      screenOffset: {
        x: (screenOffset?.x ?? 0) + by.x * zoom,
        y: (screenOffset?.y ?? 0) + by.y * zoom
      }
    }
  return {
    anchor: shifted(anchor, by),
    ...(shape && {
      shape: 'to' in shape ? { ...shape, to: shifted(shape.to, by) } : shape
    })
  }
}

/** Moves the lower right side, or the end of an arrow or a distance. */
export function resizeDrawing(
  { anchor, shape }: GraphAnnotation,
  by: WorldPoint
): Shape {
  if (!shape) return { anchor }
  if ('to' in shape)
    return { anchor, shape: { ...shape, to: shifted(shape.to, by) } }
  if ('size' in shape) {
    const { width, height } = shape.size
    const size = {
      width: Math.max(width + by.x, Math.min(width, 1)),
      height: Math.max(height + by.y, Math.min(height, 1))
    }
    return {
      anchor: shifted(anchor, {
        x: (size.width - width) / 2,
        y: (size.height - height) / 2
      }),
      shape: { ...shape, size }
    }
  }
  const scale = (axis: 'x' | 'y') => {
    const values = shape.points.map((point) => point[axis])
    const least = values.reduce((a, b) => Math.min(a, b))
    const length = values.reduce((a, b) => Math.max(a, b)) - least
    // A straight line has no width that could grow.
    const factor = length > 0 ? Math.max(length + by[axis], 1) / length : 1
    return (value: number) => least + (value - least) * factor
  }
  const [x, y] = [scale('x'), scale('y')]
  return {
    anchor,
    shape: {
      ...shape,
      points: shape.points.map((point) => ({ x: x(point.x), y: y(point.y) }))
    }
  }
}

/** Corners and ends that can be dragged, in CSS pixels. */
export function drawingHandles({
  shape
}: ResolvedGraphAnnotation): readonly ScreenPoint[] {
  if (!shape || shape.type === 'freehand') return []
  if ('points' in shape) return shape.points
  if ('from' in shape) return [shape.from, shape.to]
  return cornersOf(shape)
}
const cornersOf = (box: {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}): ScreenPoint[] => [
  { x: box.x, y: box.y },
  { x: box.x + box.width, y: box.y },
  { x: box.x + box.width, y: box.y + box.height },
  { x: box.x, y: box.y + box.height }
]

/** `origin` is where the anchor is in the graph. */
export function moveDrawingHandle(
  { anchor, shape }: GraphAnnotation,
  index: number,
  place: DrawingPlace,
  origin: WorldPoint
): Shape {
  if (!shape) return { anchor }
  if ('to' in shape)
    return index === 0
      ? { anchor: place.anchor, shape }
      : { anchor, shape: { ...shape, to: place.anchor } }
  const { x, y } = {
    x: place.point.x - origin.x,
    y: place.point.y - origin.y
  }
  if ('points' in shape)
    return {
      anchor,
      shape: {
        ...shape,
        points: shape.points.map((point, at) =>
          at === index ? { x, y } : point
        )
      }
    }
  // Around a node, both sides grow. Elsewhere the opposite corner stays.
  if (anchor.type !== 'world')
    return { anchor, shape: { ...shape, size: sizeOf(2 * x, 2 * y) } }
  const opposite = cornersOf({ x: -0.5, y: -0.5, width: 1, height: 1 })[
    (index + 2) % 4
  ]
  const fixed = {
    x: opposite.x * shape.size.width,
    y: opposite.y * shape.size.height
  }
  return {
    anchor: shifted(anchor, { x: (x + fixed.x) / 2, y: (y + fixed.y) / 2 }),
    shape: { ...shape, size: sizeOf(x - fixed.x, y - fixed.y) }
  }
}

/** The line that people see, also of a note without a shape. */
export function drawingOutline({
  shape,
  center,
  textLayout
}: ResolvedGraphAnnotation): {
  readonly points: readonly ScreenPoint[]
  readonly isClosed: boolean
} {
  if (!shape) {
    const { width, height } = textLayout!
    const { x, y } = center!
    return {
      points: cornersOf({ x: x - width / 2, y: y - height / 2, width, height }),
      isClosed: true
    }
  }
  if ('from' in shape)
    return { points: [shape.from, shape.to], isClosed: false }
  if ('points' in shape)
    return { points: shape.points, isClosed: shape.type === 'polygon' }
  if (shape.type === 'box') return { points: cornersOf(shape), isClosed: true }
  const points = Array.from({ length: 48 }, (_, index) => {
    const angle = (index * Math.PI) / 24
    return {
      x: shape.x + (shape.width / 2) * (1 + Math.cos(angle)),
      y: shape.y + (shape.height / 2) * (1 + Math.sin(angle))
    }
  })
  return { points, isClosed: true }
}

function distanceToLine(
  point: ScreenPoint,
  a: ScreenPoint,
  b: ScreenPoint
): number {
  const [x, y] = [b.x - a.x, b.y - a.y]
  const part =
    ((point.x - a.x) * x + (point.y - a.y) * y) / (x * x + y * y || 1)
  const along = Math.min(1, Math.max(0, part))
  return Math.hypot(point.x - a.x - x * along, point.y - a.y - y * along)
}

/**
 * The topmost drawing at a point. Only its line and its text count, so that
 * people still reach the nodes inside an area.
 */
export function drawingAt(
  resolution: GraphAnnotationResolution | null,
  point: ScreenPoint,
  reach: number
): ResolvedGraphAnnotation | undefined {
  return [...(resolution?.annotations ?? [])].reverse().find((item) => {
    if (item.status !== 'visible') return false
    const { width, height, fullText } = item.textLayout!
    if (
      (fullText || !item.shape) &&
      Math.abs(point.x - item.center!.x) <= width / 2 &&
      Math.abs(point.y - item.center!.y) <= height / 2
    )
      return true
    const { points, isClosed } = drawingOutline(item)
    return points.some(
      (to, index) =>
        (index > 0 || isClosed) &&
        distanceToLine(point, points.at(index - 1)!, to) <= reach
    )
  })
}
