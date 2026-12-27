import type {
  CanvasGraphLayer,
  GraphLayerContext,
  GraphSvgPathCommand,
  RenderNode,
  RenderSnapshot
} from '@graphspotlight/renderer'
import {
  interpolateOpaqueColor,
  parseOpaqueColor,
  rgbPaint,
  sameNumbers,
  smoothRings,
  traceContours,
  traceSmoothRings,
  type ContourGrid,
  type OpaqueRgb
} from '@graphspotlight/renderer/internal'

/** @experimental */
export interface HeatLayerOptions<NodeData = unknown> {
  readonly id?: string
  /**
   * How much heat a node gives. Defaults to 1, which shows where nodes are
   * close together. `undefined` and `null` count as 0.
   */
  readonly value?: (node: RenderNode<NodeData>) => number | null | undefined
  /** How far the heat of a node reaches, in graph units. Defaults to 90. */
  readonly radius?: number
  /**
   * The heat that gets the last color. A single node reaches its own value at
   * its middle, and the heat of nearby nodes adds up. Defaults to the hottest
   * spot, so set it to compare several graphs or changing data.
   */
  readonly max?: number
  /** From low to high, as hex or `rgb()` colors. */
  readonly colors?: readonly string[]
  /** Opacity of the hottest spot, from 0 to 1. Defaults to 0.75. */
  readonly opacity?: number
  /** Number of steps from low to high, from 1 to 32. Defaults to 12. */
  readonly levels?: number
}

/** Yellow to dark red. */
const COLORS = ['#fde68a', '#fb923c', '#dc2626', '#991b1b']
const SAMPLES_PER_RADIUS = 7
const MAX_SAMPLES = 200_000
/** The first step is this part of the highest value. */
const LOWEST = 0.06

interface HeatBand {
  readonly commands: readonly GraphSvgPathCommand[]
  readonly fill: string
  readonly opacity: number
}

/**
 * Creates a layer that shades the areas behind a graph where a value is high.
 * Add it with `renderer.addLayer()`. It follows nodes that move and changing
 * data, and is part of exported images.
 *
 * @experimental
 */
export function createHeatLayer<NodeData = unknown, EdgeData = unknown>(
  options: HeatLayerOptions<NodeData> = {}
): CanvasGraphLayer<NodeData, EdgeData> {
  const { radius = 90, max, opacity = 0.75, levels = 12 } = options
  if (!(radius > 0 && radius < Infinity))
    throw new RangeError('Heat radius must be finite and positive.')
  if (max !== undefined && !(max > 0 && max < Infinity))
    throw new RangeError('Heat max must be finite and positive.')
  if (!(opacity >= 0 && opacity <= 1))
    throw new RangeError('Heat opacity must be from 0 to 1.')
  if (!Number.isInteger(levels) || levels < 1 || levels > 32)
    throw new RangeError('Heat levels must be a whole number from 1 to 32.')
  const paints = createPaints(options.colors ?? COLORS, levels, opacity)
  let cache:
    | {
        /** Place and value of every warm node, one after the other. */
        readonly sources: readonly number[]
        readonly bands: readonly HeatBand[]
        readonly grid: ContourGrid | null
      }
    | undefined
  const heatOf = ({
    snapshot
  }: Pick<GraphLayerContext<NodeData, EdgeData>, 'snapshot'>) => {
    // Every camera move brings new nodes, mostly with the same heat.
    const sources = heatSources(snapshot, options.value)
    if (cache && sameNumbers(cache.sources, sources)) return cache
    const grid = createHeatGrid(sources, radius)
    const top = max ?? grid?.values.reduce((a, b) => Math.max(a, b), 0) ?? 0
    const bands: HeatBand[] = []
    if (grid && top > 0)
      paints.forEach((paint, index) => {
        const level = top * (LOWEST + ((1 - LOWEST) * index) / levels)
        const rings = traceContours(grid, level)
        if (rings.length > 0)
          bands.push({ ...paint, commands: smoothRings(rings) })
      })
    cache = { sources, grid, bands }
    return cache
  }
  return {
    id: options.id ?? 'heat',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    bounds(layer) {
      const { grid } = heatOf(layer)
      if (!grid) return []
      const { left, top, step, columns, rows } = grid
      return [
        {
          x: left,
          y: top,
          width: (columns - 1) * step,
          height: (rows - 1) * step
        }
      ]
    },
    svg: (layer) =>
      heatOf(layer).bands.map(({ commands, fill, opacity }) => ({
        type: 'path',
        commands,
        fill,
        opacity,
        fillRule: 'evenodd'
      })),
    draw(context, layer) {
      const alpha = context.globalAlpha
      for (const { commands, fill, opacity } of heatOf(layer).bands) {
        context.globalAlpha = alpha * opacity
        context.fillStyle = fill
        context.beginPath()
        traceSmoothRings(context, commands)
        context.fill('evenodd')
      }
      context.globalAlpha = alpha
    }
  }
}

function heatSources<NodeData, EdgeData>(
  { nodes }: RenderSnapshot<NodeData, EdgeData>,
  valueOf: HeatLayerOptions<NodeData>['value']
): readonly number[] {
  const sources: number[] = []
  for (const node of nodes) {
    if (!node.style.visible || node.style.opacity <= 0 || node.needsLayout)
      continue
    const value = valueOf ? (valueOf(node) ?? 0) : 1
    if (!(value >= 0 && value < Infinity))
      throw new RangeError(
        `The heat of node ${JSON.stringify(node.id)} must be finite and nonnegative.`
      )
    if (value > 0) sources.push(node.position.x, node.position.y, value)
  }
  return sources
}

/** The sum of all nodes, each one fading out toward its radius. */
function createHeatGrid(
  sources: readonly number[],
  radius: number
): ContourGrid | null {
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let index = 0; index < sources.length; index += 3) {
    const [x, y] = [sources[index]!, sources[index + 1]!]
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  if (sources.length === 0) return null
  const width = maxX - minX + 2 * radius
  const height = maxY - minY + 2 * radius
  const step = Math.max(
    radius / SAMPLES_PER_RADIUS,
    Math.sqrt((width * height) / MAX_SAMPLES)
  )
  // One more sample on each side is always cold, so every line closes.
  const left = minX - radius - step
  const top = minY - radius - step
  const columns = Math.ceil(width / step) + 3
  const rows = Math.ceil(height / step) + 3
  const values = new Float32Array(columns * rows)
  for (let index = 0; index < sources.length; index += 3) {
    const [x, y] = [sources[index]!, sources[index + 1]!]
    const value = sources[index + 2]!
    const lastRow = Math.floor((y + radius - top) / step)
    const lastColumn = Math.floor((x + radius - left) / step)
    for (
      let row = Math.ceil((y - radius - top) / step);
      row <= lastRow;
      row++
    ) {
      const dy = (top + row * step - y) / radius
      for (
        let column = Math.ceil((x - radius - left) / step);
        column <= lastColumn;
        column++
      ) {
        const dx = (left + column * step - x) / radius
        const near = 1 - dx * dx - dy * dy
        if (near > 0) values[row * columns + column]! += value * near * near
      }
    }
  }
  return { values, columns, rows, left, top, step }
}

/**
 * The fills of all steps. They lie on top of each other, so that no gap shows
 * between two steps. Each one is chosen so that all up to it give its color.
 */
function createPaints(
  colors: readonly string[],
  levels: number,
  opacity: number
): readonly Omit<HeatBand, 'commands'>[] {
  const stops = colors.map((color) => {
    const channels = parseOpaqueColor(color)
    if (!channels)
      throw new TypeError(
        `Heat color ${JSON.stringify(color)} must be a hex or rgb() color.`
      )
    return channels
  })
  if (stops.length === 0)
    throw new TypeError('A heat layer needs at least one color.')
  const colorAt = (part: number) => {
    const place = part * (stops.length - 1)
    const index = Math.min(Math.floor(place), Math.max(0, stops.length - 2))
    return interpolateOpaqueColor(
      stops[index]!,
      stops[index + 1] ?? stops[index]!,
      place - index
    )
  }
  /** What the steps so far look like together, color times opacity. */
  let sum: OpaqueRgb = [0, 0, 0]
  let covered = 0
  return Array.from({ length: levels }, (_, index) => {
    const part = levels === 1 ? 1 : index / (levels - 1)
    const wanted = opacity * (0.2 + 0.8 * part)
    const own = covered < 1 ? (wanted - covered) / (1 - covered) : 0
    const target = colorAt(part)
    const color = target.map((channel, place) =>
      own > 0
        ? Math.max(
            0,
            Math.min(255, (channel * wanted - (1 - own) * sum[place]!) / own)
          )
        : channel
    ) as unknown as OpaqueRgb
    sum = sum.map(
      (channel, place) => channel * (1 - own) + color[place]! * own
    ) as unknown as OpaqueRgb
    covered = wanted
    return { fill: rgbPaint(color), opacity: own }
  })
}
