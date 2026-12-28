import type {
  GraphAnnotation,
  GraphAnnotationAnchor,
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
