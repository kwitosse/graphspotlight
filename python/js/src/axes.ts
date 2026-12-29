import type {
  CanvasGraphLayer,
  GraphLayerBounds
} from '@graphspotlight/renderer'
import type { EdgeData, GraphData, NodeData, Options } from './model'

interface Mark {
  readonly text: string
  readonly at: number
}
interface Axis {
  readonly title: string
  readonly marks: readonly Mark[]
}
export interface Axes {
  readonly x: Axis
  readonly y?: Axis
  /** The area that the lines cross. */
  readonly area: GraphLayerBounds
}

const MAX_MARKS = 8
const FONT_SIZE = 11
const GAP = 6
const DAY = 86_400_000

/** Lines and values behind the layouts whose places are numbers or moments. */
export function createAxisLayer(
  axes: () => Axes | null,
  colors: () => { readonly line: string; readonly text: string }
): CanvasGraphLayer<NodeData, EdgeData> {
  const marksOf = (zoom: number) => {
    const found = axes()
    if (!found) return null
    const { x, y, area } = found
    // Texts stay readable from afar, up to a size that fits.
    const size = Math.min(FONT_SIZE / zoom, 26)
    const right = area.x + area.width
    const bottom = area.y + area.height
    return {
      size,
      lines: [
        ...x.marks.map(({ at }) => [at, area.y, at, bottom] as const),
        ...(y?.marks ?? []).map(({ at }) => [area.x, at, right, at] as const)
      ],
      texts: [
        ...x.marks.map(({ text, at }) => ({
          text,
          x: at,
          y: bottom + size + GAP,
          textAnchor: 'middle' as const
        })),
        ...(y?.marks ?? []).map(({ text, at }) => ({
          text,
          x: area.x - GAP,
          y: at + size * 0.35,
          textAnchor: 'end' as const
        })),
        ...(y
          ? [
              {
                text: `${x.title} →`,
                x: right,
                y: bottom + 2.4 * size + GAP,
                textAnchor: 'end' as const
              },
              {
                text: `${y.title} ↑`,
                x: area.x,
                y: area.y - GAP,
                textAnchor: 'middle' as const
              }
            ]
          : [])
      ]
    }
  }
  return {
    id: 'axes',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    bounds() {
      const found = axes()
      if (!found) return []
      const { x, y, width, height } = found.area
      const left = found.y ? 60 : 0
      const top = found.y ? 30 : 0
      return [
        {
          x: x - left,
          y: y - top,
          width: width + left,
          height: height + top + (found.y ? 64 : 34)
        }
      ]
    },
    draw(context, { snapshot, viewport }) {
      const marks = marksOf(viewport.zoom)
      if (!marks) return
      const { line, text } = colors()
      context.strokeStyle = line
      context.lineWidth = 1 / viewport.zoom
      context.beginPath()
      for (const [x1, y1, x2, y2] of marks.lines) {
        context.moveTo(x1, y1)
        context.lineTo(x2, y2)
      }
      context.stroke()
      context.fillStyle = text
      context.font = `${marks.size}px ${snapshot.theme.label.fontFamily}`
      context.textBaseline = 'alphabetic'
      for (const { text, x, y, textAnchor } of marks.texts) {
        context.textAlign = textAnchor === 'middle' ? 'center' : 'right'
        context.fillText(text, x, y)
      }
    },
    svg({ snapshot, viewport }) {
      const marks = marksOf(viewport.zoom)
      if (!marks) return []
      const { line, text: fill } = colors()
      return [
        ...marks.lines.map(([x1, y1, x2, y2]) => ({
          type: 'line' as const,
          x1,
          y1,
          x2,
          y2,
          stroke: line,
          strokeWidth: 1 / viewport.zoom
        })),
        ...marks.texts.map((mark) => ({
          type: 'text' as const,
          ...mark,
          fontSize: marks.size,
          fontFamily: snapshot.theme.label.fontFamily,
          fill
        }))
      ]
    }
  }
}

/** Reads the marks from the places that the layout gave to the nodes. */
export function readAxes(
  { nodes }: GraphData,
  options: Options,
  places: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
  regions: readonly GraphLayerBounds[]
): Axes | null {
  const { layout, layoutOptions = {}, axisTitles = ['', ''] } = options
  if (places.size === 0) return null
  const pairs = (name: string, axis: 'x' | 'y') =>
    nodes.flatMap(({ id, layout }) => {
      const value = toNumber(layout?.[name])
      const place = places.get(id)
      return place && Number.isFinite(value)
        ? [[value, place[axis]] as const]
        : []
    })
  if (layout === 'timeline') {
    const moments = pairs('time', 'x')
    const isDate = nodes.some(({ layout }) => typeof layout?.time === 'string')
    const marks = marksFor(moments, isDate ? dateSteps : numberSteps, false)
    const left = Math.min(...regions.map(({ x }) => x))
    const top = Math.min(...regions.map(({ y }) => y))
    if (!marks || !Number.isFinite(left)) return null
    return {
      x: { title: axisTitles[0], marks },
      area: {
        x: left,
        y: top,
        width: Math.max(...regions.map(({ x, width }) => x + width)) - left,
        height: Math.max(...regions.map(({ y, height }) => y + height)) - top
      }
    }
  }
  if (layout !== 'scatter') return null
  const [xs, ys] = [pairs('x', 'x'), pairs('y', 'y')]
  const [x, y] = [
    marksFor(xs, numberSteps, layoutOptions.xScale === 'log'),
    marksFor(ys, numberSteps, layoutOptions.yScale === 'log')
  ]
  if (!x || !y) return null
  const ends = (values: readonly (readonly [number, number])[]) => {
    const all = values.map(([, at]) => at)
    return [Math.min(...all) - 30, Math.max(...all) + 30] as const
  }
  const [left, right] = ends(xs)
  const [top, bottom] = ends(ys)
  return {
    x: { title: axisTitles[0], marks: x },
    y: { title: axisTitles[1], marks: y },
    area: { x: left, y: top, width: right - left, height: bottom - top }
  }
}

const toNumber = (value: unknown): number =>
  typeof value === 'number' ? value : Date.parse(String(value))

function marksFor(
  pairs: readonly (readonly [value: number, at: number])[],
  steps: (low: number, high: number) => readonly (readonly [number, string])[],
  log: boolean
): readonly Mark[] | null {
  const scale = log ? Math.log10 : (value: number) => value
  const sorted = [...pairs].sort((a, b) => a[0] - b[0])
  const [low, high] = [sorted[0], sorted.at(-1)]
  if (!low || !high || low[0] === high[0]) return null
  const from = scale(low[0])
  const span = scale(high[0]) - from
  const values = log ? powers(low[0], high[0]) : steps(low[0], high[0])
  return values.map(([value, text]) => ({
    text,
    at: low[1] + ((scale(value) - from) / span) * (high[1] - low[1])
  }))
}

function numberSteps(low: number, high: number) {
  const rough = (high - low) / (MAX_MARKS - 1)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].find((size) => size * power >= rough)! * power
  const marks: (readonly [number, string])[] = []
  for (let index = Math.ceil(low / step); index * step <= high; index += 1) {
    const value = Number((index * step).toPrecision(12))
    marks.push([value, compact(value)])
  }
  return marks
}

function powers(low: number, high: number) {
  const marks: (readonly [number, string])[] = []
  for (let value = 10 ** Math.ceil(Math.log10(low)); value <= high; value *= 10)
    marks.push([value, compact(value)])
  return marks.length > 1 ? marks : numberSteps(low, high)
}

const compact = (value: number) =>
  Math.abs(value) >= 10_000
    ? value.toLocaleString('en', { notation: 'compact' })
    : String(value)

const HOUR = DAY / 24
const FIXED = [
  HOUR / 60,
  HOUR / 12,
  HOUR / 4,
  HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY,
  2 * DAY,
  7 * DAY,
  14 * DAY
]

/** Even steps of a clock or calendar, in the time zone of the data. */
function dateSteps(low: number, high: number) {
  const span = high - low
  const marks: (readonly [number, string])[] = []
  const show = (value: number, format: Intl.DateTimeFormatOptions) =>
    marks.push([value, new Date(value).toLocaleString('en', format)])
  const day = { day: 'numeric', month: 'short' } as const
  const step = FIXED.find((size) => span / size <= MAX_MARKS)
  if (step) {
    const offset = new Date(low).getTimezoneOffset() * 60_000
    const isUtc = low % DAY === 0
    const shift = isUtc ? 0 : offset
    const zone = isUtc ? { timeZone: 'UTC' } : {}
    for (
      let value = Math.ceil((low - shift) / step) * step + shift;
      value <= high;
      value += step
    )
      show(
        value,
        step >= DAY
          ? { ...day, ...zone }
          : {
              ...zone,
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
              ...(span > DAY && day)
            }
      )
    return marks
  }
  const months = span / (30.4 * DAY)
  const size =
    [1, 3, 6, 12, 24, 60, 120, 240, 600, 1200].find(
      (count) => months / count <= MAX_MARKS
    ) ?? 6000
  const start = new Date(low)
  let month =
    Math.floor((start.getUTCFullYear() * 12 + start.getUTCMonth()) / size) *
    size
  for (; ; month += size) {
    const date = new Date(0)
    date.setUTCFullYear(Math.floor(month / 12), month % 12, 1)
    const value = date.getTime()
    if (value > high) return marks
    if (value >= low)
      show(value, {
        timeZone: 'UTC',
        year: 'numeric',
        ...(size < 12 && { month: 'short' })
      })
  }
}
