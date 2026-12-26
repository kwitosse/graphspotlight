import type { LayoutRegion, RegionLayout } from '@graphspotlight/layouts'
import type {
  CanvasGraphLayer,
  GraphLayerBounds,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'

type RegionStyle<Value> = Value | ((region: LayoutRegion) => Value)

export interface RegionLayerOptions {
  readonly id?: string
  /** The layout that arranged the graph. */
  readonly layout: Pick<RegionLayout, 'getRegions'>
  readonly fill?: RegionStyle<string>
  readonly stroke?: RegionStyle<string>
  /**
   * Writes a name into the top of each area. Default true, which writes the ID.
   * Return an empty text for an area without a name.
   */
  readonly labels?: boolean | ((region: LayoutRegion) => string)
}

const LABEL_SIZE = 12
/** Where a name starts in a rectangle. It fits into the padding of a lane. */
const LABEL_INSET = 8
/** Names grow while the camera is far away, but only as far as they fit. */
const largestLabel = ({ radius }: LayoutRegion) =>
  radius === undefined ? 16 : Math.max(LABEL_SIZE, radius * 0.3)

/**
 * Creates a layer that draws the lanes, columns, clusters or rectangles of a
 * layout behind the graph. Add it with `renderer.addLayer()`. It shows the last
 * run of the layout, so run the layout again after nodes have moved.
 */
export function createRegionLayer<N = unknown, E = unknown>(
  options: RegionLayerOptions
): CanvasGraphLayer<N, E> {
  const { layout, labels = true } = options
  const read = <Value>(
    style: RegionStyle<Value> | undefined,
    region: LayoutRegion,
    fallback: Value
  ): Value =>
    style === undefined
      ? fallback
      : typeof style === 'function'
        ? (style as (region: LayoutRegion) => Value)(region)
        : style
  const colors = (region: LayoutRegion) => ({
    fill: read(options.fill, region, 'rgba(80,120,200,0.08)'),
    stroke: read(options.stroke, region, 'rgba(80,120,200,0.35)')
  })
  const name = (region: LayoutRegion, zoom: number) => {
    const text =
      typeof labels === 'function' ? labels(region) : labels ? region.id : ''
    if (!text) return null
    const fontSize = Math.min(
      Math.max(LABEL_SIZE, LABEL_SIZE / zoom),
      largestLabel(region)
    )
    return region.radius === undefined
      ? {
          text,
          fontSize,
          x: region.x + LABEL_INSET,
          y: region.y + LABEL_INSET + fontSize * 0.72
        }
      : {
          text,
          fontSize,
          x: region.x + region.radius,
          y: region.y - LABEL_INSET
        }
  }
  return {
    id: options.id ?? 'layout-regions',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    bounds: () =>
      layout.getRegions().map((region): GraphLayerBounds => {
        const { x, y, width, height, radius } = region
        const room =
          radius !== undefined && name(region, 1)
            ? largestLabel(region) + LABEL_INSET
            : 0
        return { x, y: y - room, width, height: height + room }
      }),
    svg: ({ snapshot, viewport }) =>
      layout.getRegions().flatMap((region): GraphSvgPrimitive[] => {
        const { x, y, width, height, radius } = region
        const style = { ...colors(region), strokeWidth: 1 / viewport.zoom }
        const label = name(region, viewport.zoom)
        return [
          radius === undefined
            ? { type: 'rect', x, y, width, height, ...style }
            : {
                type: 'circle',
                cx: x + radius,
                cy: y + radius,
                r: radius,
                ...style
              },
          ...(label
            ? [
                {
                  type: 'text' as const,
                  ...label,
                  fontFamily: snapshot.theme.label.fontFamily,
                  textAnchor: radius === undefined ? 'start' : 'middle',
                  fill: snapshot.theme.label.fill
                } as const
              ]
            : [])
        ]
      }),
    draw(context, { snapshot, viewport }) {
      const { label: text } = snapshot.theme
      context.lineWidth = 1 / viewport.zoom
      context.textBaseline = 'alphabetic'
      for (const region of layout.getRegions()) {
        const { x, y, width, height, radius } = region
        const { fill, stroke } = colors(region)
        context.fillStyle = fill
        context.strokeStyle = stroke
        context.beginPath()
        if (radius === undefined) context.rect(x, y, width, height)
        else context.arc(x + radius, y + radius, radius, 0, Math.PI * 2)
        context.fill()
        context.stroke()
        const label = name(region, viewport.zoom)
        if (!label) continue
        context.textAlign = radius === undefined ? 'left' : 'center'
        context.font = `${label.fontSize}px ${text.fontFamily}`
        context.fillStyle = text.fill
        context.fillText(label.text, label.x, label.y)
      }
    }
  }
}
