import type { ResolvedTheme } from './contract.js'
import { textRuler } from './canvas-tools.js'
import { fontVersion } from './font-loads.js'
import { parseOpaqueColor } from './opaque-color.js'
import { renderColorScheme } from './styles.js'
import { SvgPathBuilder } from './svg-export.js'
import type { GraphSvgPrimitive } from './svg-primitives.js'
import type { ScreenPoint } from './viewport.js'

/**
 * Colors of the ready-made node and edge visuals. Every part is optional and
 * falls back to a set that fits the light or dark background of the graph.
 */
export interface VisualPalette {
  /** Categories in a fixed order: slices, rings, bars. */
  readonly colors?: readonly string[]
  readonly status?: {
    readonly good: string
    readonly warning: string
    readonly critical: string
  }
  /** The ground of cards and charts, and the text on it. */
  readonly surface?: {
    readonly fill: string
    readonly border: string
    readonly text: string
    readonly mutedText: string
  }
}

const LIGHT: Required<VisualPalette> = {
  colors: ['#3f63f2', '#e0601a', '#0a9482', '#b07a00', '#d6458c', '#7a5ae0'],
  status: { good: '#1a7f4b', warning: '#b26a00', critical: '#cf2f3c' },
  surface: {
    fill: '#ffffff',
    border: '#cfd7e3',
    text: '#1a2233',
    mutedText: '#5b687d'
  }
}
const DARK: Required<VisualPalette> = {
  colors: ['#6f8cff', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#4f9d2f'],
  status: { good: '#3fbf7f', warning: '#e0a030', critical: '#ff7b7f' },
  surface: {
    fill: '#1a2332',
    border: '#3a4a61',
    text: '#e9eef7',
    mutedText: '#a3b1c6'
  }
}

/** Picks the colors for a theme. A palette can name only some of them. */
export function paletteResolver(
  palette: VisualPalette | undefined
): (theme: ResolvedTheme) => Required<VisualPalette> {
  const complete = (base: Required<VisualPalette>) => ({
    colors: palette?.colors?.length ? palette.colors : base.colors,
    status: { ...base.status, ...palette?.status },
    surface: { ...base.surface, ...palette?.surface }
  })
  const light = complete(LIGHT),
    dark = complete(DARK)
  const known = new WeakMap<ResolvedTheme, Required<VisualPalette>>()
  return (theme) => {
    let result = known.get(theme)
    if (!result)
      known.set(
        theme,
        (result = renderColorScheme(theme) === 'dark' ? dark : light)
      )
    return result
  }
}

/** The path commands Canvas and the SVG writer share. */
export type PathSink = Pick<
  CanvasRenderingContext2D,
  'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'arc' | 'closePath'
>

export interface PathMark {
  readonly trace: (path: PathSink) => void
  readonly fill?: string
  readonly stroke?: string
  readonly width?: number
  readonly cap?: 'round'
  readonly dash?: readonly number[]
  readonly dashOffset?: number
  readonly opacity?: number
  /** Replaces `stroke` with a blend between two points. */
  readonly blend?: {
    readonly from: ScreenPoint
    readonly to: ScreenPoint
    readonly start: string
    readonly end: string
    /** The same path as points, for SVG. */
    readonly points: readonly ScreenPoint[]
  }
  /** What a filled trace shows, for renderers that have only lines. */
  readonly shape?:
    | {
        readonly kind: 'circle'
        readonly x: number
        readonly y: number
        readonly radius: number
      }
    | {
        /** A line that changes its width evenly from one end to the other. */
        readonly kind: 'taper'
        readonly path: MeasuredPath
        readonly start: number
        readonly end: number
      }
}
export interface TextMark {
  readonly text: string
  readonly x: number
  readonly y: number
  readonly size: number
  readonly fill: string
  readonly family: string
  readonly weight?: number
  readonly anchor?: 'start' | 'middle' | 'end'
}
/** Drawn on Canvas only. `otherwise` stands in for it in SVG. */
export interface ImageMark {
  readonly image: CanvasImageSource
  readonly width: number
  readonly height: number
  readonly radius: number
  readonly otherwise: readonly Mark[]
}
/** One description for Canvas and SVG, in the coordinates of the visual. */
export type Mark = PathMark | TextMark | ImageMark

/** Text smaller than this many CSS pixels is unreadable and slow to draw. */
const MIN_TEXT_PIXELS = 4

export function paintMarks(
  context: CanvasRenderingContext2D,
  marks: readonly Mark[],
  zoom: number
): void {
  const opacity = context.globalAlpha
  context.lineJoin = 'round'
  for (const mark of marks) {
    if ('text' in mark) {
      if (mark.size * zoom < MIN_TEXT_PIXELS) continue
      context.globalAlpha = opacity
      context.fillStyle = mark.fill
      context.font = font(mark)
      context.textAlign =
        mark.anchor === 'middle'
          ? 'center'
          : mark.anchor === 'end'
            ? 'right'
            : 'left'
      context.textBaseline = 'alphabetic'
      context.fillText(mark.text, mark.x, mark.y)
      continue
    }
    if ('image' in mark) {
      paintImage(context, mark, opacity)
      continue
    }
    context.globalAlpha = opacity * (mark.opacity ?? 1)
    context.beginPath()
    mark.trace(context)
    if (mark.fill) {
      context.fillStyle = mark.fill
      context.fill()
    }
    if (!mark.stroke) continue
    context.strokeStyle = mark.stroke
    if (mark.blend) context.strokeStyle = gradient(context, mark.blend)
    context.lineWidth = mark.width ?? 1
    context.lineCap = mark.cap ?? 'butt'
    if (mark.dash) {
      context.setLineDash(mark.dash as number[])
      context.lineDashOffset = mark.dashOffset ?? 0
    }
    context.stroke()
    if (mark.dash) context.setLineDash([])
  }
  context.globalAlpha = opacity
}

function paintImage(
  context: CanvasRenderingContext2D,
  { image, width, height, radius }: ImageMark,
  opacity: number
): void {
  const side = Math.min(width, height)
  context.save()
  context.globalAlpha = opacity
  context.beginPath()
  context.arc(0, 0, radius, 0, Math.PI * 2)
  context.clip()
  context.drawImage(
    image,
    (width - side) / 2,
    (height - side) / 2,
    side,
    side,
    -radius,
    -radius,
    radius * 2,
    radius * 2
  )
  context.restore()
}

function gradient(
  context: CanvasRenderingContext2D,
  { from, to, start, end }: NonNullable<PathMark['blend']>
): CanvasGradient | string {
  const result = context.createLinearGradient(from.x, from.y, to.x, to.y)
  try {
    result.addColorStop(0, start)
    result.addColorStop(1, end)
    return result
  } catch {
    // Canvas throws on a color it cannot parse. One bad color must not stop
    // the whole graph from being drawn.
    return start
  }
}

export function svgMarks(marks: readonly Mark[]): GraphSvgPrimitive[] {
  return marks.flatMap((mark): GraphSvgPrimitive[] => {
    if ('text' in mark)
      return [
        {
          type: 'text',
          x: mark.x,
          y: mark.y,
          text: mark.text,
          fontSize: mark.size,
          fontFamily: mark.family,
          fontWeight: mark.weight ?? 400,
          textAnchor: mark.anchor ?? 'start',
          fill: mark.fill,
          stroke: 'none'
        }
      ]
    if ('image' in mark) return svgMarks(mark.otherwise)
    const paint = {
      type: 'path' as const,
      fill: mark.fill ?? 'none',
      stroke: mark.stroke ?? 'none',
      strokeWidth: mark.width ?? 1,
      strokeLineCap: mark.cap ?? ('butt' as const),
      strokeLineJoin: 'round' as const,
      opacity: mark.opacity ?? 1,
      ...(mark.dash && {
        strokeDash: mark.dash,
        strokeDashOffset: mark.dashOffset ?? 0
      })
    }
    if (mark.blend) return blendedPieces(mark.blend, paint)
    const path = new SvgPathBuilder()
    mark.trace(path)
    return [{ ...paint, commands: path.commands }]
  })
}

const BLEND_PIECES = 24

/** SVG primitives have plain colors, so a gradient becomes short pieces. */
function blendedPieces(
  { from, to, start, end, points }: NonNullable<PathMark['blend']>,
  paint: Omit<Extract<GraphSvgPrimitive, { type: 'path' }>, 'commands'>
): GraphSvgPrimitive[] {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    square = dx * dx + dy * dy
  const path = measurePath(points)
  return Array.from({ length: BLEND_PIECES }, (_, index) => {
    const a = (path.length * index) / BLEND_PIECES
    const middle = path.at(a + path.length / BLEND_PIECES / 2)
    const share =
      square > 0
        ? ((middle.x - from.x) * dx + (middle.y - from.y) * dy) / square
        : 0
    const sink = new SvgPathBuilder()
    // A little overlap hides the seams.
    path.trace(sink, a, a + path.length / BLEND_PIECES + 0.5)
    return {
      ...paint,
      stroke: mixColors(start, end, Math.min(1, Math.max(0, share))),
      commands: sink.commands
    }
  })
}

export function mixColors(from: string, to: string, share: number): string {
  const a = parseOpaqueColor(from),
    b = parseOpaqueColor(to)
  if (!a || !b) return share < 0.5 ? from : to
  return `rgb(${a.map((value, i) => Math.round(value + (b[i] - value) * share)).join(',')})`
}

/** Black or white, whichever is easier to read on a color. */
export function inkOn(color: string): string {
  const rgb = parseOpaqueColor(color)
  if (!rgb) return '#ffffff'
  const [r, g, b] = rgb.map((value) => {
    const share = value / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#111827' : '#ffffff'
}

export interface MeasuredPath {
  readonly length: number
  at(distance: number): {
    readonly x: number
    readonly y: number
    readonly tx: number
    readonly ty: number
  }
  /** Appends the part between two distances. */
  trace(path: PathSink, from: number, to: number): void
}

export function measurePath(points: readonly ScreenPoint[]): MeasuredPath {
  const ends = [0]
  for (let i = 1; i < points.length; i++)
    ends.push(
      ends[i - 1] +
        Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    )
  const length = ends[ends.length - 1]
  const at = (distance: number) => {
    let i = 1
    while (i < ends.length - 1 && ends[i] < distance) i++
    // Repeated points have no direction. Use the nearest piece that has one.
    while (i > 1 && ends[i] === ends[i - 1]) i--
    while (i < ends.length - 1 && ends[i] === ends[i - 1]) i++
    const a = points[i - 1] ?? { x: 0, y: 0 },
      b = points[i] ?? a,
      piece = (ends[i] ?? 0) - ends[i - 1]
    if (!(piece > 0)) return { x: a.x, y: a.y, tx: 1, ty: 0 }
    const share = Math.min(1, Math.max(0, (distance - ends[i - 1]) / piece))
    const dx = b.x - a.x,
      dy = b.y - a.y
    return {
      x: a.x + dx * share,
      y: a.y + dy * share,
      tx: dx / piece,
      ty: dy / piece
    }
  }
  return {
    length,
    at,
    trace(path, from, to) {
      const start = Math.max(0, from),
        end = Math.min(length, to)
      if (end <= start) return
      const first = at(start),
        last = at(end)
      path.moveTo(first.x, first.y)
      for (let i = 1; i < ends.length - 1; i++)
        if (ends[i] > start && ends[i] < end)
          path.lineTo(points[i].x, points[i].y)
      path.lineTo(last.x, last.y)
    }
  }
}

const MAX_TEXTS = 4096
const widths = new Map<string, number>()
let widthsVersion = 0

function font(mark: Pick<TextMark, 'weight' | 'size' | 'family'>): string {
  return `${mark.weight ?? 400} ${mark.size}px ${mark.family}`
}

/** Width at 100 units, so that one entry serves every size. */
function textWidth(text: string, weight: number, family: string): number {
  if (widthsVersion !== fontVersion()) {
    widthsVersion = fontVersion()
    widths.clear()
  }
  const key = `${weight} ${family}\n${text}`
  const known = widths.get(key)
  if (known !== undefined) return known
  const ruler = textRuler()
  if (ruler) ruler.font = font({ weight, size: 100, family })
  const width = ruler ? ruler.measureText(text).width : text.length * 56
  if (widths.size >= MAX_TEXTS) widths.clear()
  widths.set(key, width)
  return width
}

/** Shortens a text with an ellipsis until it fits. */
export function fitText(
  text: string,
  space: number,
  size: number,
  weight: number,
  family: string
): string {
  const fits = (value: string) =>
    (textWidth(value, weight, family) * size) / 100 <= space
  if (!text || fits(text)) return text
  const letters = Array.from(text)
  let low = 0,
    high = letters.length - 1
  const cut = (count: number) =>
    letters.slice(0, count).join('').trimEnd() + '…'
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(cut(middle))) low = middle
    else high = middle - 1
  }
  return low > 0 ? cut(low) : ''
}

export function circle(x: number, y: number, r: number): PathMark['trace'] {
  return (path) => {
    path.moveTo(x + r, y)
    path.arc(x, y, r, 0, Math.PI * 2)
  }
}

/** A filled circle. */
export function dot(
  x: number,
  y: number,
  radius: number,
  fill: string
): PathMark {
  return {
    trace: circle(x, y, radius),
    fill,
    shape: { kind: 'circle', x, y, radius }
  }
}

export function arc(r: number, start: number, end: number): PathMark['trace'] {
  return (path) => {
    path.moveTo(Math.cos(start) * r, Math.sin(start) * r)
    path.arc(0, 0, r, start, end)
  }
}

export function box(
  x: number,
  y: number,
  width: number,
  height: number,
  corner: number | readonly [top: number, bottom: number] = 0
): PathMark['trace'] {
  const limit = Math.min(width, height) / 2
  const [top, bottom] = (
    typeof corner === 'number' ? [corner, corner] : corner
  ).map((value) => Math.max(0, Math.min(value, limit)))
  const right = x + width,
    base = y + height,
    quarter = Math.PI / 2
  return (path) => {
    path.moveTo(x + top, y)
    path.lineTo(right - top, y)
    if (top) path.arc(right - top, y + top, top, -quarter, 0)
    path.lineTo(right, base - bottom)
    if (bottom) path.arc(right - bottom, base - bottom, bottom, 0, quarter)
    path.lineTo(x + bottom, base)
    if (bottom)
      path.arc(x + bottom, base - bottom, bottom, quarter, quarter * 2)
    path.lineTo(x, y + top)
    if (top) path.arc(x + top, y + top, top, quarter * 2, quarter * 3)
    path.closePath()
  }
}

export function polyline(
  points: readonly (readonly [number, number])[],
  closed = false
): PathMark['trace'] {
  return (path) => {
    points.forEach(([x, y], i) =>
      i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)
    )
    if (closed) path.closePath()
  }
}
