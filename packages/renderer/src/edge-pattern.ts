import type { RenderEdge } from './contract.js'
import type { CanvasEdgeVisual } from './custom-visuals.js'
import {
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry
} from './edge-decorations.js'
import {
  distanceToEdgePath,
  edgePathBounds,
  traceEdgePath
} from './edge-geometry.js'
import { drawEdgeMarker, HALO_OPACITY } from './item-painter.js'
import { samplePath } from './label-placement.js'
import { measurePath } from './visual-marks.js'

/** A small drawing that repeats along an edge. All sizes are CSS pixels. */
export interface CanvasEdgePattern<EdgeData = unknown> {
  /** Distance after which the drawing repeats. */
  readonly length: number
  /** Size of the drawing across the edge. */
  readonly width: number
  /**
   * Draws the pattern once. The edge runs along x, from 0 to `length`, and y
   * is 0 on it. The fill and line color are the color of the edge, the line
   * width is its width. Of the edge, use only the style: edges with the same
   * color and width share one drawing in WebGL.
   */
  draw(context: CanvasRenderingContext2D, edge: RenderEdge<EdgeData>): void
}

const patterns = new WeakMap<object, CanvasEdgePattern<never>>()

/** The pattern behind a visual, for renderers that repeat it themselves. */
export function edgePatternOf(
  visual: object
): CanvasEdgePattern<unknown> | undefined {
  return patterns.get(visual) as CanvasEdgePattern<unknown> | undefined
}

/**
 * An edge style that repeats a small drawing along the edge. Unlike other
 * custom edge visuals, `WebGLGraphRenderer` draws it on the GPU. The Canvas
 * renderer and image exports show the same drawing. Arrows and the glow of
 * the style stay.
 */
export function createCanvasEdgePatternVisual<
  NodeData = unknown,
  EdgeData = unknown
>(pattern: CanvasEdgePattern<EdgeData>): CanvasEdgeVisual<NodeData, EdgeData> {
  const { length, width } = pattern
  for (const size of [length, width])
    if (!Number.isFinite(size) || size <= 0 || size > 256)
      throw new RangeError(
        'The length and width of an edge pattern must be above 0 and at most 256 pixels.'
      )
  if (typeof pattern.draw !== 'function')
    throw new TypeError('An edge pattern needs a draw function.')
  const visual = Object.freeze<CanvasEdgeVisual<NodeData, EdgeData>>({
    bounds: ({ edge, geometry }) =>
      edgePathBounds(
        geometry,
        Math.max(
          width / 2,
          edge.style.strokeWidth / 2 + (edge.style.haloWidth ?? 0),
          edge.style.arrow.size,
          6
        ) + 1
      ),
    draw(context, { edge, geometry, snapshot }) {
      const markers = resolveEdgeMarkerGeometries(
        edge,
        geometry,
        snapshot.displayDetail?.arrows ?? true
      )
      const { haloWidth = 0, strokeWidth, opacity } = edge.style
      if (haloWidth > 0) {
        context.save()
        context.globalAlpha = opacity * HALO_OPACITY
        context.lineWidth = strokeWidth + 2 * haloWidth
        context.lineCap = 'round'
        traceEdgePath(context, geometry)
        context.stroke()
        context.restore()
      }
      const path = measurePath(
        samplePath(strokedEdgeGeometry(geometry, markers, width))
      )
      for (let from = 0; from < path.length; from += length) {
        const visible = Math.min(length, path.length - from)
        const { x, y, tx, ty } = path.at(from + visible / 2)
        context.save()
        context.transform(tx, ty, -ty, tx, x, y)
        context.translate(-visible / 2, 0)
        context.beginPath()
        context.rect(0, -width / 2, visible, width)
        context.clip()
        context.beginPath()
        pattern.draw(context, edge)
        context.restore()
      }
      for (const marker of markers) drawEdgeMarker(context, marker)
    },
    hitTest(point, { geometry }) {
      const distance = distanceToEdgePath(point, geometry)
      return distance <= Math.max(6, width / 2) ? distance : false
    }
  })
  patterns.set(visual, pattern)
  return visual
}
