import { markerReach, MovedViewport, type MovedEdges } from './camera-scene.js'
import { eachInOrder } from './changed-places.js'
import type { RenderEdge, RenderSnapshot } from './contract.js'
import {
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import type { CanvasItemPainter } from './item-painter.js'
import { recordChanges } from './record-changes.js'
import type { RepaintArea } from './repaint-area.js'
import { edgeScreenBounds, type ScreenBounds } from './spatial-scene.js'
import type { ScreenPoint } from './viewport.js'

const NO_MARKERS: readonly EdgeMarkerGeometry[] = Object.freeze([])

/** The edge with the stroke width that is painted. */
export function withStroke(
  edge: RenderEdge,
  strokeWidthOf: (width: number) => number
): RenderEdge {
  const { style } = edge
  const strokeWidth =
    style.strokeWidth > 0 ? strokeWidthOf(style.strokeWidth) : style.strokeWidth
  return strokeWidth === style.strokeWidth
    ? edge
    : { ...edge, style: { ...style, strokeWidth } }
}

/** Draws edges at their old shapes, moved to where the camera puts them now. */
export function drawMovedEdges(
  painter: CanvasItemPainter,
  snapshot: RenderSnapshot,
  moved: MovedEdges,
  arrows: boolean,
  /** The painted CSS-pixel width of an authored stroke. */
  strokeWidthOf: (width: number) => number,
  /** Only edges that can show here are drawn. */
  area: RepaintArea | null
): void {
  const { width, height } = snapshot.viewport
  const { scene, scale, reshaped } = moved
  const view = new MovedViewport(moved, width, height)
  const toPage = (point: ScreenPoint) => ({
    x: point.x * scale + moved.x,
    y: point.y * scale + moved.y
  })
  // The marked part of the page, in the coordinates of the old shapes.
  const near = area?.envelopeAt(moved)
  // Most edges have the same width as the one before.
  let lastWidth = NaN
  let lastPainted = 0
  const paintedWidth = (width: number): number => {
    if (width !== lastWidth) {
      lastPainted = width > 0 ? strokeWidthOf(width) : width
      lastWidth = width
    }
    return lastPainted
  }
  /** A quick test for a partial paint. A few edges pass it for nothing. */
  let canShow: ((place: number) => boolean) | undefined
  if (area && near) {
    const { boxes, lines, halo } = moved.packed()
    const reach = moved.margin + halo
    canShow = (place) => {
      const at = place * 4
      return (
        boxes[at] <= near.maxX &&
        boxes[at + 1] <= near.maxY &&
        boxes[at + 2] >= near.minX &&
        boxes[at + 3] >= near.minY &&
        (Number.isNaN(lines[at]) ||
          area.touchesSegment(
            lines[at] * scale + moved.x,
            lines[at + 1] * scale + moved.y,
            lines[at + 2] * scale + moved.x,
            lines[at + 3] * scale + moved.y,
            reach
          ))
      )
    }
  }
  painter.move(moved)
  eachInOrder(recordChanges(snapshot.edges), (edge, place) => {
    // Old bounds say nothing about edges that change shape with the zoom.
    const geometry = reshaped.get(place)
    if (!geometry && canShow && !canShow(place)) return
    if (!geometry && !view.shows(moved.bounds[place])) return
    const { style } = edge
    if (!style.visible || style.opacity <= 0) return
    if (geometry) {
      const painted = withStroke(edge, strokeWidthOf)
      const { strokeWidth } = painted.style
      const markers = resolveEdgeMarkerGeometries(painted, geometry, arrows)
      if (
        area &&
        !area.touches(edgeScreenBounds(painted.style, geometry, markers))
      )
        return
      painter.move(null)
      painter.edge(
        style,
        strokeWidth,
        strokedEdgeGeometry(geometry, markers, strokeWidth, 1, style.opacity),
        markers
      )
      painter.move(moved)
    } else {
      const geometry = scene.geometries.get(edge.key)!
      if (
        geometry.kind === 'line' &&
        !view.crosses(geometry.source, geometry.target)
      )
        return
      const markers = scene.edgeMarkers.get(edge.key) ?? NO_MARKERS
      const strokeWidth = paintedWidth(style.strokeWidth)
      // Heads far from the marked part need no paint either.
      const shown = area
        ? markers.filter((marker) => {
            const { x, y } = toPage(marker.tip)
            const reach = markerReach(marker) + strokeWidth + 1
            return area.touches({
              minX: x - reach,
              minY: y - reach,
              maxX: x + reach,
              maxY: y + reach
            })
          })
        : markers.some((marker) => view.contains(marker.tip))
          ? markers
          : NO_MARKERS
      if (
        area &&
        shown.length === 0 &&
        !(geometry.kind === 'line'
          ? area.touchesLine(
              toPage(geometry.source),
              toPage(geometry.target),
              strokeWidth / 2 + (style.haloWidth ?? 0) + 1
            )
          : area.touches(movedBounds(moved, place)))
      )
        return
      painter.edge(
        style,
        strokeWidth,
        strokedEdgeGeometry(
          geometry,
          markers,
          strokeWidth,
          scale,
          style.opacity
        ),
        shown,
        scale,
        style.stroke,
        true
      )
    }
  })
  painter.move(null)
}

function movedBounds(
  { bounds, scale, x, y, margin }: MovedEdges,
  place: number
): ScreenBounds {
  const box = bounds[place]
  return {
    minX: box.minX * scale + x - margin,
    minY: box.minY * scale + y - margin,
    maxX: box.maxX * scale + x + margin,
    maxY: box.maxY * scale + y + margin
  }
}
