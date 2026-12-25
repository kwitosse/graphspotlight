import type { RenderNode, RenderSnapshot } from './contract.js'
import { STILL, type CanvasNodeVisual } from './custom-visuals.js'
import type { CanvasImageAsset } from './image-assets.js'
import { nodeContains, nodeExtent, paintedNodeShape } from './node-shapes.js'
import {
  arc,
  box,
  circle,
  fitText,
  inkOn,
  paintMarks,
  paletteResolver,
  polyline,
  svgMarks,
  type Mark,
  type TextMark,
  type VisualPalette
} from './visual-marks.js'

/** A state that is shown as a symbol in its color. */
export type VisualStatus = 'good' | 'warning' | 'critical'

export interface NodeVisualOptions {
  /** Colors for this visual, for example a color theme of your app. */
  readonly palette?: VisualPalette
}

type Of<NodeData, Value> = (node: RenderNode<NodeData>) => Value
/** Missing and non-finite numbers are shown as missing, never as zero. */
type Maybe<Value> = Value | null | undefined
type Color<NodeData> = string | Of<NodeData, string | undefined>

interface Kit<NodeData> {
  readonly node: RenderNode<NodeData>
  readonly palette: Required<VisualPalette>
  /** Size of the body in graph units. The origin is its center. */
  readonly width: number
  readonly height: number
  /** Radius of the largest circle inside. */
  readonly radius: number
  /** Corner radius of the body. */
  readonly corner: number
  /** Half of the outline, which stays free. */
  readonly inset: number
  readonly timeMs: number
  text(
    value: string,
    x: number,
    y: number,
    size: number,
    options?: {
      space?: number
      fill?: string
      weight?: number
      anchor?: TextMark['anchor']
    }
  ): TextMark
}

const TURN = Math.PI * 2
const TOP = -Math.PI / 2
/** Below this size on screen only the body is drawn. */
const MIN_PIXELS = 8

function nodeVisual<N, E>(
  options: NodeVisualOptions,
  draw: (kit: Kit<N>) => readonly Mark[],
  extra?: Partial<CanvasNodeVisual<N, E>>
): CanvasNodeVisual<N, E> {
  const colors = paletteResolver(options.palette)
  const marks = (
    node: RenderNode<N>,
    { theme, viewport }: RenderSnapshot<N, E>,
    timeMs: number
  ) => {
    const { x, y } = nodeExtent(node)
    const palette = colors(theme)
    const radius = Math.min(x, y)
    const shape = paintedNodeShape(node)
    return draw({
      node,
      palette,
      width: x * 2,
      height: y * 2,
      radius,
      corner:
        shape === 'rounded-rect' ? radius / 4 : shape === 'square' ? 0 : radius,
      inset: node.style.strokeWidth / 2 / viewport.zoom,
      timeMs,
      text: (value, x, y, size, options = {}) => {
        const { space, weight = 400, anchor, fill } = options
        const family = theme.label.fontFamily
        return {
          text:
            space === undefined
              ? value
              : fitText(value, space, size, weight, family),
          x,
          y,
          size,
          weight,
          family,
          anchor,
          fill: fill ?? palette.surface.text
        }
      }
    })
  }
  return Object.freeze<CanvasNodeVisual<N, E>>({
    bounds(node) {
      const { x, y } = nodeExtent(node)
      return { minX: -x, minY: -y, maxX: x, maxY: y }
    },
    body({ node, snapshot }) {
      const { surface } = colors(snapshot.theme)
      return {
        fill: surface.fill,
        // An outline of its own, for example of a selected node, stays visible.
        ...(node.style.stroke === snapshot.theme.node.stroke && {
          stroke: surface.border
        })
      }
    },
    draw(context, { node, snapshot }, { timeMs } = STILL) {
      const { zoom } = snapshot.viewport
      const { x, y } = nodeExtent(node)
      if (Math.max(x, y) * 2 * zoom < MIN_PIXELS) return
      paintMarks(context, marks(node, snapshot, timeMs), zoom)
    },
    svg: ({ node, snapshot }, { timeMs } = STILL) =>
      svgMarks(marks(node, snapshot, timeMs)),
    hitTest: (point, { node }) => nodeContains(node, point),
    ...extra
  })
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function shareOf(value: unknown, min: number, max: number): number | null {
  return isNumber(value) && max > min
    ? Math.min(1, Math.max(0, (value - min) / (max - min)))
    : null
}

function colorOf<N>(
  color: Color<N> | undefined,
  { node, palette }: Kit<N>
): string {
  return (
    (typeof color === 'function' ? color(node) : color) ?? palette.colors[0]
  )
}

let compact: Intl.NumberFormat | undefined
function format(value: Maybe<string | number>): string {
  if (typeof value === 'string') return value
  if (!isNumber(value)) return '–'
  compact ??= new Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1
  })
  return compact.format(value)
}
const percent = (share: number | null) =>
  share === null ? '–' : `${Math.round(share * 100)}%`

/** A symbol per state, so that color never carries the meaning alone. */
function statusMarks<N>(
  { palette }: Kit<N>,
  status: Maybe<VisualStatus>,
  x: number,
  y: number,
  r: number
): Mark[] {
  if (!status) return []
  const color = palette.status[status]
  if (!color) return []
  const at = (points: [number, number][]) =>
    polyline(points.map(([dx, dy]) => [x + dx * r, y + dy * r]))
  const line = {
    stroke: inkOn(color),
    width: r * 0.26,
    cap: 'round'
  } as const
  const symbol: Mark[] =
    status === 'good'
      ? [
          {
            ...line,
            trace: at([
              [-0.42, 0.04],
              [-0.1, 0.36],
              [0.44, -0.3]
            ])
          }
        ]
      : status === 'warning'
        ? [
            {
              ...line,
              trace: at([
                [0, -0.48],
                [0, 0.08]
              ])
            },
            { trace: circle(x, y + r * 0.45, r * 0.16), fill: line.stroke }
          ]
        : [
            {
              ...line,
              trace: at([
                [-0.33, -0.33],
                [0.33, 0.33]
              ])
            },
            {
              ...line,
              trace: at([
                [-0.33, 0.33],
                [0.33, -0.33]
              ])
            }
          ]
  return [{ trace: circle(x, y, r), fill: color }, ...symbol]
}

/** The free area for a chart inside a round or rectangular body. */
function chartArea<N>({ width, height, radius, corner }: Kit<N>) {
  if (corner >= radius && radius > 0) {
    const half = radius * 0.62
    return { x: -half, y: -half, width: half * 2, height: half * 2 }
  }
  const pad = Math.min(width, height) * 0.14
  return {
    x: pad - width / 2,
    y: pad - height / 2,
    width: width - pad * 2,
    height: height - pad * 2
  }
}

export interface CardVisualOptions<N = unknown> extends NodeVisualOptions {
  /** Defaults to the label of the node. */
  readonly title?: Of<N, string>
  readonly subtitle?: Of<N, Maybe<string>>
  /** One or two characters in the colored tile. Defaults to the first letter. */
  readonly symbol?: Of<N, string>
  /** Color of the tile. */
  readonly color?: Color<N>
  readonly status?: Of<N, Maybe<VisualStatus>>
}

const labelOf = (node: RenderNode) => node.label ?? String(node.id)

/** A card with a colored tile, a title and a second line. */
export function createCardVisual<N = unknown, E = unknown>(
  options: CardVisualOptions<N> = {}
): CanvasNodeVisual<N, E> {
  const { title = labelOf, subtitle, symbol, status } = options
  return nodeVisual(options, (kit) => {
    const { node, palette, width, height } = kit
    const u = Math.min(height / 56, width / 140)
    const color = colorOf(options.color, kit)
    const name = title(node),
      second = subtitle?.(node),
      state = status?.(node)
    const left = -width / 2 + 12 * u,
      x = left + 42 * u
    const space = width / 2 - x - (state ? 32 : 12) * u
    return [
      { trace: box(left, -16 * u, 32 * u, 32 * u, 8 * u), fill: color },
      kit.text(
        symbol?.(node) ?? (Array.from(name)[0] ?? '').toUpperCase(),
        left + 16 * u,
        5.5 * u,
        16 * u,
        { anchor: 'middle', weight: 700, fill: inkOn(color) }
      ),
      kit.text(name, x, (second ? -2 : 5) * u, 14 * u, { space, weight: 600 }),
      ...(second
        ? [
            kit.text(second, x, 15 * u, 12 * u, {
              space,
              fill: palette.surface.mutedText
            })
          ]
        : []),
      ...statusMarks(kit, state, width / 2 - 20 * u, 0, 8 * u)
    ]
  })
}

export interface MetricCardVisualOptions<
  N = unknown
> extends NodeVisualOptions {
  readonly title?: Of<N, string>
  readonly value: Of<N, Maybe<string | number>>
  /** Change against before as a share: 0.12 is shown as 12% up. */
  readonly change?: Of<N, Maybe<number>>
  /** Which direction is an improvement. Default: up. */
  readonly better?: 'up' | 'down'
  /** Earlier values, drawn as a small line. */
  readonly history?: Of<N, Maybe<readonly number[]>>
  readonly color?: Color<N>
}

/** A card with one key figure, its change and its history. */
export function createMetricCardVisual<N = unknown, E = unknown>(
  options: MetricCardVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { title = labelOf, value, change, history, better = 'up' } = options
  return nodeVisual(options, (kit) => {
    const { node, palette, width, height } = kit
    const u = Math.min(height / 84, width / 130)
    const left = -width / 2 + 14 * u,
      space = width - 28 * u
    const muted = palette.surface.mutedText
    const values = history?.(node)
    const marks: Mark[] = [
      kit.text(title(node), left, -22 * u, 12 * u, { space, fill: muted }),
      kit.text(format(value(node)), left, 6 * u, 24 * u, {
        space: values?.length ? space * 0.55 : space,
        weight: 700
      })
    ]
    const moved = change?.(node)
    if (isNumber(moved)) {
      const up = moved > 0,
        tip = up ? 17 * u : 26 * u,
        base = up ? 25 * u : 18 * u
      if (moved !== 0)
        marks.push({
          trace: polyline(
            [
              [left, base],
              [left + 9 * u, base],
              [left + 4.5 * u, tip]
            ],
            true
          ),
          fill: palette.status[up === (better === 'up') ? 'good' : 'critical']
        })
      marks.push(
        kit.text(
          percent(Math.abs(moved)),
          left + (moved === 0 ? 0 : 13 * u),
          25.5 * u,
          12 * u,
          { fill: muted }
        )
      )
    }
    if (values)
      marks.push(
        ...lineMarks(
          values,
          {
            x: width * 0.12,
            y: -10 * u,
            width: width * 0.38 - 16 * u,
            height: 34 * u
          },
          colorOf(options.color, kit),
          1.8 * u
        )
      )
    return marks
  })
}

export interface FieldCardVisualOptions<N = unknown> extends NodeVisualOptions {
  readonly title?: Of<N, string>
  /** Rows of a name and a value or type. */
  readonly fields: Of<
    N,
    readonly { readonly name: string; readonly value?: string | number }[]
  >
  /** Color of the header. */
  readonly color?: Color<N>
}

/** A table card with a header and rows, for example for a database schema. */
export function createFieldCardVisual<N = unknown, E = unknown>(
  options: FieldCardVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { title = labelOf, fields } = options
  return nodeVisual(options, (kit) => {
    const { node, palette, width, height, inset, corner } = kit
    const rows = fields(node)
    // Half a row is spare: more height for the header and a calm lower edge.
    const row = height / (rows.length + 1.5)
    const header = row * 1.3
    const text = Math.min(row * 0.58, width * 0.09)
    const pad = text * 0.8,
      left = -width / 2 + pad,
      right = width / 2 - pad,
      top = -height / 2
    const color = colorOf(options.color, kit)
    const half = (right - left) / 2 - pad / 2
    return [
      {
        trace: box(
          -width / 2 + inset,
          top + inset,
          width - inset * 2,
          header - inset,
          [Math.max(0, corner - inset), 0]
        ),
        fill: color
      },
      kit.text(title(node), left, top + header / 2 + text * 0.36, text * 1.08, {
        space: right - left,
        weight: 700,
        fill: inkOn(color)
      }),
      ...rows.flatMap(({ name, value }, i): Mark[] => {
        const y = top + header + row * i,
          base = y + row / 2 + text * 0.35
        return [
          ...(i > 0
            ? [
                {
                  trace: polyline([
                    [left, y],
                    [right, y]
                  ]),
                  stroke: palette.surface.border,
                  width: row * 0.04
                }
              ]
            : []),
          kit.text(name, left, base, text, {
            space: value === undefined ? right - left : half
          }),
          ...(value === undefined
            ? []
            : [
                kit.text(format(value), right, base, text, {
                  space: half,
                  anchor: 'end',
                  fill: palette.surface.mutedText
                })
              ])
        ]
      })
    ]
  })
}

interface RangeOptions<N> extends NodeVisualOptions {
  readonly value: Of<N, Maybe<number>>
  /** Default: 0. */
  readonly min?: number
  /** Default: 1. */
  readonly max?: number
  readonly color?: Color<N>
}

export interface ProgressCardVisualOptions<
  N = unknown
> extends RangeOptions<N> {
  readonly title?: Of<N, string>
}

/** A card with a title, a percentage and a bar. */
export function createProgressCardVisual<N = unknown, E = unknown>(
  options: ProgressCardVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { title = labelOf, value, min = 0, max = 1 } = options
  return nodeVisual(options, (kit) => {
    const { node, width, height, palette } = kit
    const u = Math.min(height / 56, width / 120)
    const share = shareOf(value(node), min, max)
    const left = -width / 2 + 14 * u,
      space = width - 28 * u
    const color = colorOf(options.color, kit)
    const bar = (part: number) => box(left, 8 * u, space * part, 7 * u, 3.5 * u)
    return [
      kit.text(title(node), left, -5 * u, 13 * u, {
        space: space - 44 * u,
        weight: 600
      }),
      kit.text(percent(share), left + space, -5 * u, 13 * u, {
        anchor: 'end',
        fill: palette.surface.mutedText
      }),
      { trace: bar(1), fill: color, opacity: 0.18 },
      ...(share ? [{ trace: bar(share), fill: color }] : [])
    ]
  })
}

export interface ProgressRingVisualOptions<
  N = unknown
> extends RangeOptions<N> {
  /** Text in the middle. Defaults to the percentage. */
  readonly text?: Of<N, string>
}

/** A ring that closes as the value grows, with the percentage inside. */
export function createProgressRingVisual<N = unknown, E = unknown>(
  options: ProgressRingVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { value, min = 0, max = 1, text } = options
  return nodeVisual(options, (kit) => {
    const { node, radius } = kit
    const share = shareOf(value(node), min, max)
    const color = colorOf(options.color, kit)
    const r = radius * 0.78,
      width = radius * 0.2
    return [
      { trace: circle(0, 0, r), stroke: color, width, opacity: 0.18 },
      ...(share
        ? [
            {
              trace: arc(r, TOP, TOP + TURN * share),
              stroke: color,
              width,
              cap: 'round'
            } as const
          ]
        : []),
      kit.text(
        text?.(node) ?? percent(share),
        0,
        radius * 0.15,
        radius * 0.42,
        { anchor: 'middle', weight: 700, space: radius * 1.25 }
      )
    ]
  })
}

export interface ActivityRingsVisualOptions<
  N = unknown
> extends NodeVisualOptions {
  /** Shares from 0 to 1, from the outer to the inner ring. At most four. */
  readonly values: Of<N, readonly Maybe<number>[]>
}

/** Up to four rings inside each other, one per goal. */
export function createActivityRingsVisual<N = unknown, E = unknown>(
  options: ActivityRingsVisualOptions<N>
): CanvasNodeVisual<N, E> {
  return nodeVisual(options, ({ node, radius, palette }) => {
    const values = options.values(node).slice(0, 4)
    const step = (radius * 0.8) / Math.max(3, values.length),
      width = step * 0.74
    return values.flatMap((value, i): Mark[] => {
      const share = shareOf(value, 0, 1)
      const r = radius * 0.94 - width / 2 - step * i
      const color = palette.colors[i % palette.colors.length]
      const ring = { stroke: color, width }
      return [
        { ...ring, trace: circle(0, 0, r), opacity: 0.18 },
        ...(share
          ? [
              {
                ...ring,
                trace: arc(r, TOP, TOP + TURN * share),
                cap: 'round'
              } as const
            ]
          : [])
      ]
    })
  })
}

export interface PieVisualOptions<N = unknown> extends NodeVisualOptions {
  /** One amount per category, in a fixed order. */
  readonly values: Of<N, readonly Maybe<number>[]>
  /** Size of the hole from 0, a full pie, to 0.9. Default: 0.6. */
  readonly hole?: number
  /** Text in the hole, for example the total. */
  readonly text?: Of<N, string>
}

/** A donut or pie with a slice per category. */
export function createPieVisual<N = unknown, E = unknown>(
  options: PieVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { values, hole = 0.6, text } = options
  if (!(hole >= 0 && hole <= 0.9))
    throw new RangeError('The hole of a pie must be between 0 and 0.9.')
  return nodeVisual(options, (kit) => {
    const { node, radius, palette } = kit
    const outer = radius * 0.94,
      inner = outer * hole
    const parts = values(node).map((value) =>
      isNumber(value) && value > 0 ? value : 0
    )
    // Colors never repeat: what comes after the last one is one gray slice.
    const { colors } = palette
    const slices = parts.slice(0, colors.length)
    slices.push(parts.slice(colors.length).reduce((a, b) => a + b, 0))
    const total = slices.reduce((a, b) => a + b, 0)
    const center = text
      ? [
          kit.text(text(node), 0, radius * 0.13, radius * 0.38, {
            anchor: 'middle',
            weight: 700,
            space: inner * 1.7
          })
        ]
      : []
    if (!(total > 0) || !Number.isFinite(total))
      return [
        {
          trace: circle(0, 0, (outer + inner) / 2),
          stroke: palette.surface.border,
          width: outer - inner
        },
        ...center
      ]
    let start = TOP
    const whole = slices.some((slice) => slice === total)
    return [
      ...slices.flatMap((slice, i): Mark[] => {
        if (slice === 0) return []
        const from = start,
          to = (start += (TURN * slice) / total)
        return [
          {
            trace(path) {
              path.moveTo(Math.cos(from) * outer, Math.sin(from) * outer)
              path.arc(0, 0, outer, from, to)
              if (inner > 0) path.arc(0, 0, inner, to, from, true)
              else if (!whole) path.lineTo(0, 0)
              path.closePath()
            },
            fill: colors[i] ?? palette.surface.mutedText,
            // The gap between two slices.
            ...(whole
              ? {}
              : { stroke: palette.surface.fill, width: radius * 0.045 })
          }
        ]
      }),
      ...center
    ]
  })
}

export interface GaugeVisualOptions<N = unknown> extends RangeOptions<N> {
  /** Text below the needle. Defaults to the value. */
  readonly text?: Of<N, string>
}

const GAUGE_START = Math.PI * 0.8
const GAUGE_SWEEP = Math.PI * 1.4

/** A dial with a needle. */
export function createGaugeVisual<N = unknown, E = unknown>(
  options: GaugeVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { value, min = 0, max = 1, text } = options
  return nodeVisual(options, (kit) => {
    const { node, radius, palette } = kit
    const current = value(node)
    const share = shareOf(current, min, max)
    const color = colorOf(options.color, kit)
    const r = radius * 0.78
    const dial = { width: radius * 0.16, stroke: color, cap: 'round' } as const
    const angle = GAUGE_START + GAUGE_SWEEP * (share ?? 0)
    return [
      {
        ...dial,
        trace: arc(r, GAUGE_START, GAUGE_START + GAUGE_SWEEP),
        opacity: 0.18
      },
      ...(share === null
        ? []
        : [
            ...(share > 0
              ? [{ ...dial, trace: arc(r, GAUGE_START, angle) }]
              : []),
            {
              trace: polyline([
                [0, 0],
                [Math.cos(angle) * r * 0.68, Math.sin(angle) * r * 0.68]
              ]),
              stroke: palette.surface.text,
              width: radius * 0.07,
              cap: 'round'
            } as const,
            { trace: circle(0, 0, radius * 0.1), fill: palette.surface.text }
          ]),
      kit.text(
        text?.(node) ?? format(current),
        0,
        radius * 0.62,
        radius * 0.34,
        { anchor: 'middle', weight: 700, space: radius * 0.95 }
      )
    ]
  })
}

export interface BarsVisualOptions<N = unknown> extends NodeVisualOptions {
  readonly values: Of<N, readonly Maybe<number>[]>
  /** Value of a full bar. Give all nodes the same to make them comparable. */
  readonly max?: number
  readonly color?: Color<N>
}

/** Small columns. Negative values hang below the baseline. */
export function createBarsVisual<N = unknown, E = unknown>(
  options: BarsVisualOptions<N>
): CanvasNodeVisual<N, E> {
  return nodeVisual(options, (kit) => {
    const values = options.values(kit.node)
    const area = chartArea(kit)
    const known = values.filter(isNumber)
    const high = Math.max(0, options.max ?? 0, ...known),
      low = Math.min(0, ...known),
      span = high - low || 1
    const step = area.width / Math.max(1, values.length),
      bar = step * 0.72
    const zero = area.y + (area.height * high) / span
    const color = colorOf(options.color, kit)
    return [
      ...values.flatMap((value, i): Mark[] => {
        if (!isNumber(value) || value === 0) return []
        const height = (area.height * Math.abs(value)) / span
        const corner = Math.min(bar * 0.3, height)
        return [
          {
            trace: box(
              area.x + step * i + (step - bar) / 2,
              value > 0 ? zero - height : zero,
              bar,
              height,
              value > 0 ? [corner, 0] : [0, corner]
            ),
            fill: color
          }
        ]
      }),
      {
        trace: polyline([
          [area.x, zero],
          [area.x + area.width, zero]
        ]),
        stroke: kit.palette.surface.border,
        width: area.height * 0.03
      }
    ]
  })
}

export interface SparklineVisualOptions<N = unknown> extends NodeVisualOptions {
  readonly values: Of<N, readonly Maybe<number>[]>
  readonly color?: Color<N>
}

/** A line of recent values with a dot on the latest one. */
export function createSparklineVisual<N = unknown, E = unknown>(
  options: SparklineVisualOptions<N>
): CanvasNodeVisual<N, E> {
  return nodeVisual(options, (kit) => {
    const area = chartArea(kit)
    return lineMarks(
      options.values(kit.node),
      area,
      colorOf(options.color, kit),
      Math.min(area.width, area.height) * 0.06
    )
  })
}

function lineMarks(
  values: readonly Maybe<number>[],
  area: { x: number; y: number; width: number; height: number },
  color: string,
  width: number
): Mark[] {
  const known = values.filter(isNumber)
  if (known.length === 0) return []
  const high = Math.max(...known),
    low = Math.min(...known)
  const step = area.width / Math.max(1, values.length - 1)
  // Missing values leave a gap instead of a made-up line.
  const runs: [number, number][][] = [[]]
  values.forEach((value, i) => {
    if (isNumber(value))
      runs[runs.length - 1].push([
        area.x + step * i,
        area.y +
          area.height * (high > low ? 1 - (value - low) / (high - low) : 0.5)
      ])
    else if (runs[runs.length - 1].length) runs.push([])
  })
  const base = area.y + area.height
  const marks = runs.flatMap((run): Mark[] =>
    run.length > 1
      ? [
          {
            trace: polyline(
              [[run[0][0], base], ...run, [run[run.length - 1][0], base]],
              true
            ),
            fill: color,
            opacity: 0.14
          },
          { trace: polyline(run), stroke: color, width, cap: 'round' }
        ]
      : []
  )
  const last = runs.filter((run) => run.length).pop()!
  marks.push({
    trace: circle(...last[last.length - 1], width * 1.6),
    fill: color
  })
  return marks
}

export interface RadarVisualOptions<N = unknown> extends NodeVisualOptions {
  /** Three or more values, clockwise from the top. */
  readonly values: Of<N, readonly Maybe<number>[]>
  /** Value at the outer edge. Default: 1. */
  readonly max?: number
  readonly color?: Color<N>
}

/** A profile over several criteria. */
export function createRadarVisual<N = unknown, E = unknown>(
  options: RadarVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { max = 1 } = options
  return nodeVisual(options, (kit) => {
    const values = options.values(kit.node)
    if (values.length < 3) return []
    const { palette } = kit
    const r = kit.radius * 0.84
    const color = colorOf(options.color, kit)
    const corner = (i: number, share: number): [number, number] => {
      const angle = TOP + (TURN * i) / values.length
      return [Math.cos(angle) * r * share, Math.sin(angle) * r * share]
    }
    const grid = { stroke: palette.surface.border, width: r * 0.025 }
    const profile = polyline(
      values.map((value, i) => corner(i, shareOf(value, 0, max) ?? 0)),
      true
    )
    return [
      ...[0.5, 1].map((share) => ({
        ...grid,
        trace: polyline(
          values.map((_, i) => corner(i, share)),
          true
        )
      })),
      ...values.map((_, i) => ({
        ...grid,
        trace: polyline([[0, 0], corner(i, 1)])
      })),
      { trace: profile, fill: color, opacity: 0.25 },
      { trace: profile, stroke: color, width: r * 0.07 }
    ]
  })
}

export interface FillLevelVisualOptions<N = unknown> extends RangeOptions<N> {
  /** Text on top. Defaults to the percentage. */
  readonly text?: Of<N, string>
  /** Let the surface move. Default: false. */
  readonly animated?: boolean
}

/** A tank that fills from the bottom, round or rectangular. */
export function createFillLevelVisual<N = unknown, E = unknown>(
  options: FillLevelVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { value, min = 0, max = 1, text, animated = false } = options
  return nodeVisual(
    options,
    (kit) => {
      const { node, radius, width, height, corner, inset, timeMs } = kit
      const share = shareOf(value(node), min, max)
      const color = colorOf(options.color, kit)
      const round = corner >= radius
      const half = (round ? radius : width / 2) - inset,
        depth = (round ? radius : height / 2) - inset
      const y = depth - depth * 2 * (share ?? 0)
      const reach = round ? Math.sqrt(Math.max(0, half * half - y * y)) : half
      // The wave gets flat near the top and the bottom.
      const wave =
        Math.min(depth * 0.12, depth - Math.abs(y)) *
        (animated ? Math.cos(timeMs / 700) : 1)
      const edge = Math.max(0, corner - inset)
      return [
        ...(share
          ? [
              {
                trace(path) {
                  path.moveTo(-reach, y)
                  path.quadraticCurveTo(-reach / 2, y - wave, 0, y)
                  path.quadraticCurveTo(reach / 2, y + wave, reach, y)
                  if (round) {
                    const angle = Math.asin(y / half)
                    path.arc(0, 0, half, angle, Math.PI - angle)
                  } else {
                    const cut = Math.min(edge, depth - y)
                    path.lineTo(half, depth - cut)
                    path.lineTo(half - cut * 0.3, depth - cut * 0.3)
                    path.lineTo(half - cut, depth)
                    path.lineTo(cut - half, depth)
                    path.lineTo(cut * 0.3 - half, depth - cut * 0.3)
                    path.lineTo(-half, depth - cut)
                  }
                  path.closePath()
                },
                fill: color,
                opacity: 0.45
              } satisfies Mark
            ]
          : []),
        kit.text(
          text?.(node) ?? percent(share),
          0,
          radius * 0.16,
          radius * 0.46,
          { anchor: 'middle', weight: 700, space: radius * 1.6 }
        )
      ]
    },
    { animated }
  )
}

export interface AvatarVisualOptions<N = unknown> extends NodeVisualOptions {
  /** Defaults to the label of the node. Gives the initials. */
  readonly name?: Of<N, string>
  /**
   * A picture from `createCanvasImageCache`. The initials show until it is
   * loaded, when it fails and in SVG files.
   */
  readonly image?: Of<N, Maybe<CanvasImageAsset>>
  readonly color?: Color<N>
  readonly status?: Of<N, Maybe<VisualStatus>>
}

/** A person as a round picture or initials, with a status in the corner. */
export function createAvatarVisual<N = unknown, E = unknown>(
  options: AvatarVisualOptions<N> = {}
): CanvasNodeVisual<N, E> {
  const { name = labelOf, image, status } = options
  return nodeVisual(options, (kit) => {
    const { node, radius, palette } = kit
    const r = Math.max(0, radius - kit.inset)
    const color = colorOf(options.color, kit)
    const words = name(node).trim().split(/\s+/)
    const initials = (
      words.length > 1 ? [words[0], words[words.length - 1]] : words
    )
      .map((word) => Array.from(word)[0] ?? '')
      .join('')
      .toUpperCase()
    const letters: Mark[] = [
      { trace: circle(0, 0, r), fill: color },
      kit.text(initials, 0, radius * 0.27, radius * 0.76, {
        anchor: 'middle',
        weight: 600,
        fill: inkOn(color)
      })
    ]
    const picture = image?.(node)?.getState()
    const state = status?.(node)
    const corner = radius * 0.69,
      dot = radius * 0.25
    return [
      ...(picture?.status === 'ready' && picture.exportReady
        ? [
            {
              image: picture.source,
              width: picture.width,
              height: picture.height,
              radius: r,
              otherwise: letters
            }
          ]
        : letters),
      ...(state
        ? [
            {
              trace: circle(corner, corner, dot * 1.22),
              fill: palette.surface.fill
            },
            ...statusMarks(kit, state, corner, corner, dot)
          ]
        : [])
    ]
  })
}

export interface HeatTilesVisualOptions<N = unknown> extends NodeVisualOptions {
  /** Row by row. */
  readonly values: Of<N, readonly Maybe<number>[]>
  /** Default: as many as rows. */
  readonly columns?: number
  /** Value of the strongest tile. Default: 1. */
  readonly max?: number
  readonly color?: Color<N>
}

/** A small calendar of tiles that get stronger with their value. */
export function createHeatTilesVisual<N = unknown, E = unknown>(
  options: HeatTilesVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const { max = 1 } = options
  return nodeVisual(options, (kit) => {
    const values = options.values(kit.node)
    const columns = Math.max(
      1,
      Math.floor(options.columns ?? Math.ceil(Math.sqrt(values.length)))
    )
    const rows = Math.max(1, Math.ceil(values.length / columns))
    const area = chartArea(kit)
    const step = Math.min(area.width / columns, area.height / rows),
      side = step * 0.84
    const left = (-step * columns) / 2 + (step - side) / 2,
      top = (-step * rows) / 2 + (step - side) / 2
    const color = colorOf(options.color, kit)
    return values.map((value, i) => {
      const share = shareOf(value, 0, max)
      const trace = box(
        left + step * (i % columns),
        top + step * Math.floor(i / columns),
        side,
        side,
        side * 0.22
      )
      return share === null
        ? { trace, stroke: kit.palette.surface.border, width: side * 0.08 }
        : { trace, fill: color, opacity: 0.12 + 0.88 * share }
    })
  })
}

export interface PulseVisualOptions<N = unknown> extends NodeVisualOptions {
  readonly color?: Color<N>
  /** Time of one ring from the middle to the edge. 0 keeps the rings still. */
  readonly durationMs?: number
}

/**
 * A dot that sends out rings. Use it for the few nodes that need attention. The
 * dot has half the size of the node, and the rings fill the rest.
 */
export function createPulseVisual<N = unknown, E = unknown>(
  options: PulseVisualOptions<N> = {}
): CanvasNodeVisual<N, E> {
  const { durationMs = 1800 } = options
  if (!Number.isFinite(durationMs) || durationMs < 0)
    throw new RangeError('durationMs must be finite and nonnegative.')
  return nodeVisual(
    options,
    (kit) => {
      const { node, radius, inset, timeMs } = kit
      const color = colorOf(options.color, kit)
      const core = radius * 0.5
      const phase = durationMs > 0 ? timeMs / durationMs : 0
      return [
        ...[0.35, 0.85].map((offset) => {
          const share = (phase + offset) % 1
          return {
            trace: circle(0, 0, core + (radius - core) * share),
            fill: color,
            opacity: 0.32 * (1 - share)
          }
        }),
        {
          trace: circle(0, 0, core),
          fill: color,
          stroke: node.style.stroke,
          width: inset * 2
        }
      ]
    },
    {
      animated: durationMs > 0,
      body: undefined,
      measuredBody: 'replace',
      hitTest: (point, { node }) => {
        const { x, y } = nodeExtent(node)
        return Math.hypot(point.x, point.y) <= Math.min(x, y) * 0.5
      }
    }
  )
}
