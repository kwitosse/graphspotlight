import type { GraphId } from '@graphspotlight/core'
import type {
  CanvasGraphLayer,
  GraphLayerContext,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'
import { namePaper } from './group-style.js'

/** The result of `suggestEdges` fits as it is. */
export interface SuggestedEdgeEnds {
  /** Nothing is drawn while one of the two is hidden or missing. */
  readonly nodeIds: readonly [GraphId, GraphId]
}

export interface SuggestedEdgeLayerOptions {
  readonly id?: string
  /**
   * The pairs to connect. A function is read for every frame, for example
   * because people accept or reject suggestions.
   */
  readonly suggestions:
    readonly SuggestedEdgeEnds[] | (() => readonly SuggestedEdgeEnds[])
  /** Color of the line and its question mark. Defaults to a violet. */
  readonly color?: string
}

interface Arc {
  readonly from: Point
  readonly bend: Point
  readonly to: Point
  /** The point furthest from the straight line. */
  readonly middle: Point
  readonly opacity: number
  /** The place of the question mark, if the line is long enough on screen. */
  readonly mark: Point | null
}
interface Point {
  readonly x: number
  readonly y: number
}

// Readable on the light and the dark background of the built-in themes.
const COLOR = '#8b5cf6'
// All in CSS pixels, so that the line looks the same at every zoom.
const LINE_WIDTH = 2
const DASH = [6, 5]
const MARK_RADIUS = 8
const MARK_FONT_SIZE = 12
const MARK_LINE_WIDTH = 1.5
/** How far the middle leaves the straight line, as a share of its length. */
const BEND = 0.12
/** Where on the line the question mark can stand. The first free place wins. */
const MARK_PLACES = [0.5, 0.4, 0.6, 0.3, 0.7]

/**
 * Creates a layer that draws suggested edges as dashed arcs with a question
 * mark. They are only a drawing: the graph, its layout, clicks and data exports
 * do not know them. Pictures of the graph show them. Add it with
 * `renderer.addLayer()`.
 */
export function createSuggestedEdgeLayer<N = unknown, E = unknown>(
  options: SuggestedEdgeLayerOptions
): CanvasGraphLayer<N, E> {
  const { suggestions, color = COLOR } = options
  const read =
    typeof suggestions === 'function' ? suggestions : () => suggestions
  const arcsOf = ({ snapshot, viewport }: GraphLayerContext<N, E>): Arc[] => {
    const pairs = read()
    if (pairs.length === 0) return []
    const ends = new Set(pairs.flatMap(({ nodeIds }) => nodeIds.map(String)))
    const shown = new Map(
      snapshot.nodes
        .filter(
          ({ key, style, needsLayout }) =>
            ends.has(key) && style.visible && style.opacity > 0 && !needsLayout
        )
        .map((node) => [node.key as string, node])
    )
    // Nodes cover the line, but its question mark should stay in sight.
    const room = MARK_RADIUS / viewport.zoom
    const isFree = ({ x, y }: Point) =>
      !snapshot.nodes.some(
        ({ position, size, style }) =>
          style.visible &&
          Math.abs(position.x - x) < size.width / 2 + room &&
          Math.abs(position.y - y) < size.height / 2 + room
      )
    const findMarkPlace = (from: Point, bend: Point, to: Point): Point => {
      const places = MARK_PLACES.map((t) => {
        const at = (a: number, b: number, c: number) =>
          (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c
        return { x: at(from.x, bend.x, to.x), y: at(from.y, bend.y, to.y) }
      })
      return places.find(isFree) ?? places[0]!
    }
    return pairs.flatMap(({ nodeIds }): Arc[] => {
      const [first, second] = nodeIds.map((id) => shown.get(String(id)))
      if (!first || !second || first === second) return []
      const from = first.position
      const to = second.position
      const [dx, dy] = [to.x - from.x, to.y - from.y]
      const between = (share: number) => ({
        x: (from.x + to.x) / 2 - dy * share,
        y: (from.y + to.y) / 2 + dx * share
      })
      // The curve reaches half as far as its control point.
      const bend = between(2 * BEND)
      return [
        {
          from,
          bend,
          to,
          middle: between(BEND),
          opacity: Math.min(1, first.style.opacity, second.style.opacity),
          mark:
            Math.hypot(dx, dy) * viewport.zoom > 6 * MARK_RADIUS
              ? findMarkPlace(from, bend, to)
              : null
        }
      ]
    })
  }
  return {
    id: options.id ?? 'suggested-edges',
    type: 'canvas',
    coordinates: 'world',
    order: 'underlay',
    bounds: (layer) =>
      arcsOf(layer).map(({ from, to, middle }) => {
        const xs = [from.x, to.x, middle.x]
        const ys = [from.y, to.y, middle.y]
        const [x, y] = [Math.min(...xs), Math.min(...ys)]
        return {
          x,
          y,
          width: Math.max(...xs) - x,
          height: Math.max(...ys) - y,
          margin: {
            top: MARK_RADIUS + 1,
            right: MARK_RADIUS + 1,
            bottom: MARK_RADIUS + 1,
            left: MARK_RADIUS + 1
          }
        }
      }),
    svg(layer) {
      const { zoom } = layer.viewport
      const { theme } = layer.snapshot
      return arcsOf(layer).flatMap(
        ({ from, bend, to, mark, opacity }): GraphSvgPrimitive[] => {
          const line: GraphSvgPrimitive = {
            type: 'path',
            commands: [
              ['M', from.x, from.y],
              ['Q', bend.x, bend.y, to.x, to.y]
            ],
            fill: 'none',
            stroke: color,
            strokeWidth: LINE_WIDTH / zoom,
            strokeDash: DASH.map((length) => length / zoom),
            opacity
          }
          if (!mark) return [line]
          return [
            line,
            {
              type: 'circle',
              cx: mark.x,
              cy: mark.y,
              r: MARK_RADIUS / zoom,
              fill: namePaper(theme),
              stroke: color,
              strokeWidth: MARK_LINE_WIDTH / zoom,
              opacity
            },
            {
              type: 'text',
              text: '?',
              x: mark.x,
              y: mark.y + (MARK_FONT_SIZE * 0.36) / zoom,
              fontSize: MARK_FONT_SIZE / zoom,
              fontFamily: theme.label.fontFamily,
              fontWeight: 700,
              textAnchor: 'middle',
              fill: color,
              opacity
            }
          ]
        }
      )
    },
    draw(context, layer) {
      const { zoom } = layer.viewport
      const { theme } = layer.snapshot
      const alpha = context.globalAlpha
      const dash = DASH.map((length) => length / zoom)
      context.strokeStyle = color
      context.font = `700 ${MARK_FONT_SIZE / zoom}px ${theme.label.fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      for (const arc of arcsOf(layer)) {
        const { from, bend, to, mark } = arc
        context.globalAlpha = alpha * arc.opacity
        context.lineWidth = LINE_WIDTH / zoom
        context.setLineDash(dash)
        context.beginPath()
        context.moveTo(from.x, from.y)
        context.quadraticCurveTo(bend.x, bend.y, to.x, to.y)
        context.stroke()
        context.setLineDash([])
        if (!mark) continue
        context.beginPath()
        context.arc(mark.x, mark.y, MARK_RADIUS / zoom, 0, Math.PI * 2)
        context.fillStyle = namePaper(theme)
        context.fill()
        context.lineWidth = MARK_LINE_WIDTH / zoom
        context.stroke()
        context.fillStyle = color
        context.fillText('?', mark.x, mark.y + (MARK_FONT_SIZE * 0.36) / zoom)
      }
      context.globalAlpha = alpha
    }
  }
}
