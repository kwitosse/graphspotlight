import { markerReach, MovedViewport, type MovedEdges } from './camera-scene.js'
import { eachInOrder } from './changed-places.js'
import type { RenderEdge, RenderSnapshot } from './contract.js'
import {
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import type { CanvasItemPainter } from './item-painter.js'
import { placeAfter, placeBefore } from './moved-places.js'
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
  area: RepaintArea | null,
  /** Only edges at these places are drawn. */
  only?: Iterable<number>,
  /** Which edges to draw, counted from below. Not together with the others. */
  isDue?: (index: number) => boolean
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
  const packed = near && moved.packed()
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
  painter.move(moved)
  const draw = (edge: RenderEdge, place: number): void => {
    // Old bounds say nothing about edges that change shape with the zoom.
    const geometry = reshaped.get(place)
    const from = placeBefore(moved.shift, place)
    if (!geometry && !view.shows(moved.bounds[from])) return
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
      const geometry = packed
        ? packed.geometries[from]!
        : scene.geometries.get(edge.key)!
      if (
        geometry.kind === 'line' &&
        !view.crosses(geometry.source, geometry.target)
      )
        return
      const markers =
        (packed ? packed.markers[from] : scene.edgeMarkers.get(edge.key)) ??
        NO_MARKERS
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
          : area.touches(movedBounds(moved, from)))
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
  }
  const edges = recordChanges(snapshot.edges)
  const visit = (place: number) =>
    draw(edges.changed.get(place) ?? edges.base[place], place)
  if (only) for (const place of only) visit(place)
  else if (area && near) {
    const last = new Set(edges.raised)
    for (const place of placesNear(moved, area, near))
      if (!last.has(place)) visit(place)
    edges.raised.forEach(visit)
  } else if (isDue) {
    let index = 0
    eachInOrder(edges, (edge, place) => {
      if (isDue(index++)) draw(edge, place)
    })
  } else eachInOrder(edges, draw)
  painter.move(null)
}

/**
 * Rising places of the edges that may touch the marked part of the page, and of
 * all with a new shape. A partial paint draws few of thousands, so this reads
 * only numbers.
 */
function placesNear(
  moved: MovedEdges,
  area: RepaintArea,
  near: ScreenBounds
): readonly number[] {
  const { scale, x, y, reshaped } = moved
  const { boxes, lines, halo } = moved.packed()
  const reach = moved.margin + halo
  const places = [...reshaped.keys()]
  for (let at = 0; at < boxes.length; at += 4)
    if (
      boxes[at] <= near.maxX &&
      boxes[at + 1] <= near.maxY &&
      boxes[at + 2] >= near.minX &&
      boxes[at + 3] >= near.minY &&
      // Other shapes than lines are looked at more closely later.
      (Number.isNaN(lines[at]) ||
        area.mayTouchLine(
          lines[at] * scale + x,
          lines[at + 1] * scale + y,
          lines[at + 2] * scale + x,
          lines[at + 3] * scale + y,
          reach
        ))
    ) {
      const place = placeAfter(moved.shift, at / 4)
      if (place >= 0 && !reshaped.has(place)) places.push(place)
    }
  return places.sort((a, b) => a - b)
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
