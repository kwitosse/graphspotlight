import type { LaneTableLayout, PlacedLane } from '@graphspotlight/layouts'
import type {
  CanvasGraphLayer,
  GraphLayerContext,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'
import { fitText } from '@graphspotlight/renderer/internal'

type LaneStyle<Value> = Value | ((lane: PlacedLane) => Value)

export interface LaneTableLayerOptions {
  readonly id?: string
  /** The layout that arranged the graph. */
  readonly layout: Pick<LaneTableLayout, 'getGeometry'>
  /** The color of a whole row or column. Use a translucent one. */
  readonly fill?: LaneStyle<string>
  /** The color behind the title. */
  readonly headerFill?: LaneStyle<string>
  readonly stroke?: string
  /** The color of the titles. Default is that of the node labels. */
  readonly color?: string
  /** Size of the titles in graph units. Default 13. */
  readonly fontSize?: number
}

const INSET = 10

/**
 * Creates a layer that draws the rows and columns of a lane table with their
 * titles behind the graph. Add it with `renderer.addLayer()`. It is part of every
 * export.
 */
export function createLaneTableLayer<N = unknown, E = unknown>(
  options: LaneTableLayerOptions
): CanvasGraphLayer<N, E> {
  const {
    layout,
    fill = 'rgba(80,120,200,0.05)',
    headerFill = 'rgba(80,120,200,0.14)',
    stroke = 'rgba(80,120,200,0.4)',
    fontSize = 13
  } = options
  const read = (style: LaneStyle<string>, lane: PlacedLane) =>
    typeof style === 'function' ? style(lane) : style

  /** All that is drawn, so that every export shows the same as the screen. */
  const shapes = ({
    snapshot,
    viewport
  }: GraphLayerContext<N, E>): GraphSvgPrimitive[] => {
    const geometry = layout.getGeometry()
    if (!geometry) return []
    const { label } = snapshot.theme
    const lanes = [...geometry.columns, ...geometry.rows]
    const strokeWidth = 1 / viewport.zoom
    return [
      ...lanes.map((lane): GraphSvgPrimitive => {
        const { x, y, width, height } = lane
        return { type: 'rect', x, y, width, height, fill: read(fill, lane) }
      }),
      ...lanes.map((lane): GraphSvgPrimitive => ({
        type: 'rect',
        ...lane.header,
        fill: read(headerFill, lane)
      })),
      ...lanes.map(({ x, y, width, height }): GraphSvgPrimitive => ({
        type: 'rect',
        x,
        y,
        width,
        height,
        fill: 'none',
        stroke,
        strokeWidth
      })),
      ...lanes.flatMap(({ title, header }): GraphSvgPrimitive[] => {
        const text = fitText(
          title,
          header.width - INSET * 2,
          fontSize,
          600,
          label.fontFamily
        )
        return text
          ? [
              {
                type: 'text',
                text,
                x: header.x + INSET,
                y: header.y + header.height / 2 + fontSize * 0.35,
                fontSize,
                fontWeight: 600,
                fontFamily: label.fontFamily,
                textAnchor: 'start',
                fill: options.color ?? label.fill
              }
            ]
          : []
      })
    ]
  }

  return {
    id: options.id ?? 'lane-table',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    bounds: () => {
      const geometry = layout.getGeometry()
      if (!geometry) return []
      const { x, y, width, height } = geometry
      return [{ x, y, width, height }]
    },
    svg: shapes,
    draw(context, layer) {
      context.textBaseline = 'alphabetic'
      context.textAlign = 'left'
      for (const shape of shapes(layer))
        if (shape.type === 'text') {
          context.font = `${shape.fontWeight} ${shape.fontSize}px ${shape.fontFamily}`
          context.fillStyle = shape.fill!
          context.fillText(shape.text, shape.x, shape.y)
        } else if (shape.type === 'rect') {
          const { x, y, width, height } = shape
          if (shape.stroke) {
            context.strokeStyle = shape.stroke
            context.lineWidth = shape.strokeWidth!
            context.strokeRect(x, y, width, height)
          } else {
            context.fillStyle = shape.fill!
            context.fillRect(x, y, width, height)
          }
        }
    }
  }
}
