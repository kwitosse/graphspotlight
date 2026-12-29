import type { ResolvedTheme } from '@graphspotlight/renderer'

import type { Events } from './events.js'
import type { Bubble, Marks, TimeRange } from './marks.js'
import type { Row } from './rows.js'
import type { Tick } from './ticks.js'

export interface Scene {
  readonly theme: ResolvedTheme
  readonly width: number
  readonly height: number
  readonly rowHeight: number
  readonly rows: readonly Row[]
  /** The middle of a row, or an edge of the area when it is out of sight. */
  readonly placeOf: (row: number) => {
    readonly y: number
    readonly side: number
  }
  readonly range: TimeRange
  readonly ticks: readonly Tick[]
  readonly events: Events
  readonly marks: Marks
  readonly nodeColors: readonly string[]
  readonly edgeColors: readonly string[]
  /** Something is brought out, so the rest steps back. */
  readonly fades: boolean
  readonly marked: ReadonlySet<number>
  /** Where the pinned rows end, or 0. */
  readonly pinnedHeight: number
  /** What the keyboard has reached. */
  readonly focus: { readonly x: number; readonly row: number } | null
}

const FADED = 0.22
export const DOT = 4
const ARROW = 7

/** Larger numbers get larger circles, but never touch the next row. */
export const bubbleRadius = (count: number, rowHeight: number): number =>
  Math.min(rowHeight / 2 - 2, 7.5 + 1.5 * Math.log10(count) * 1.2 + 0.5)

/** 1234 becomes 1.2k, because a circle has room for four letters. */
export function shortNumber(count: number): string {
  if (count < 1000) return String(count)
  const [value, unit] =
    count < 999_500 ? [count / 1000, 'k'] : [count / 1e6, 'M']
  return `${value < 9.95 ? value.toFixed(1).replace('.0', '') : Math.round(value)}${unit}`
}

export function paintChart(
  context: CanvasRenderingContext2D,
  scene: Scene
): void {
  const { theme, width, height, rows, placeOf, marks, rowHeight } = scene
  context.fillStyle = theme.backgroundColor
  context.fillRect(0, 0, width, height)
  const ink = theme.label.fill
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    context.beginPath()
    context.moveTo(x1, y1)
    context.lineTo(x2, y2)
    context.stroke()
  }

  context.lineWidth = 1
  context.strokeStyle = ink
  const scale = width / (scene.range.end - scene.range.start)
  for (const { time, major } of scene.ticks) {
    context.globalAlpha = major ? 0.22 : 0.09
    const x = Math.round((time - scene.range.start) * scale) + 0.5
    line(x, 0, x, height)
  }
  rows.forEach((row, index) => {
    const { y, side } = placeOf(index)
    if (side !== 0) return
    if (scene.marked.has(index)) {
      context.globalAlpha = 0.1
      context.fillStyle = ink
      context.fillRect(0, y - rowHeight / 2, width, rowHeight)
    }
    // The heading of an open group has no events of its own.
    if (row.open) return
    context.globalAlpha = 0.14
    line(0, Math.round(y) + 0.5, width, Math.round(y) + 0.5)
  })

  /** The part of a line between two rows that is in sight. */
  const between = (from: number, to: number) => {
    const [a, b] = [placeOf(from), placeOf(to)]
    return a.side !== 0 && a.side === b.side ? null : ([a, b] as const)
  }
  const paintLinks = (active: boolean) => {
    context.strokeStyle = theme.edge.stroke
    context.lineWidth = active ? 2.5 : 1.5
    context.globalAlpha = active ? 1 : scene.fades ? 0.2 : 0.55
    for (const link of marks.links) {
      const ends = link.active === active && between(link.from, link.to)
      if (ends) line(link.x, ends[0].y, link.x, ends[1].y)
    }
  }
  const most = Math.max(1, ...marks.bubbles.map(({ count }) => count))
  const paintBubble = ({ x, row }: Bubble, count: number) => {
    const { y } = placeOf(row)
    const { members } = rows[row]!
    const color =
      members.length === 1 ? scene.nodeColors[members[0]!.place]! : ink
    const alpha = context.globalAlpha
    if (count === 1) {
      context.beginPath()
      context.arc(x, y, DOT, 0, 2 * Math.PI)
      context.fillStyle = color
      context.fill()
      return
    }
    context.beginPath()
    context.arc(x, y, bubbleRadius(count, rowHeight), 0, 2 * Math.PI)
    // Lines behind the circle must not run through its number.
    context.globalAlpha = 1
    context.fillStyle = theme.backgroundColor
    context.fill()
    // Busy times are darker, so that they stand out before anyone reads.
    context.globalAlpha = alpha * (0.08 + 0.32 * Math.sqrt(count / most))
    context.fillStyle = color
    context.fill()
    context.globalAlpha = alpha
    context.strokeStyle = color
    context.lineWidth = 2
    context.stroke()
    context.fillStyle = ink
    context.fillText(shortNumber(count), x, y + 0.5)
  }
  const paintSingles = (active: boolean) => {
    for (const single of marks.singles) {
      if (single.active !== active) continue
      const ends = between(single.source, single.target)
      if (!ends) continue
      const { index, x } = single
      const { events, nodeColors, edgeColors } = scene
      const [source, target] = ends
      const isLoop = single.source === single.target
      const place = events.lines[index]!
      const lineColor = place < 0 ? theme.edge.stroke : edgeColors[place]!
      const [sourceColor, targetColor] = [
        nodeColors[events.sources[index]!]!,
        nodeColors[events.targets[index]!]!
      ]
      const direction = Math.sign(target.y - source.y)
      const isArrow = events.records[index]!.directed && !isLoop
      const length = (events.ends[index]! - events.starts[index]!) * scale
      if (length >= 2) {
        const alpha = context.globalAlpha
        context.globalAlpha = alpha * 0.45
        for (const [end, color] of [
          [source, sourceColor],
          [target, targetColor]
        ] as const) {
          if (end.side !== 0) continue
          context.fillStyle = color
          context.fillRect(x, end.y - 3, length, 6)
        }
        context.globalAlpha = alpha
      }
      if (!isLoop) {
        context.strokeStyle = lineColor
        context.lineWidth = active ? 2.5 : 1.5
        const tip =
          isArrow && target.side === 0 ? target.y - direction * ARROW : target.y
        line(x, source.y, x, tip)
      }
      const dot = (y: number, color: string) => {
        context.beginPath()
        context.arc(x, y, DOT, 0, 2 * Math.PI)
        context.fillStyle = color
        context.fill()
      }
      if (source.side === 0) dot(source.y, sourceColor)
      if (isLoop || target.side !== 0) continue
      if (!isArrow) dot(target.y, targetColor)
      else {
        const back = target.y - direction * (ARROW + 1)
        context.beginPath()
        context.moveTo(x, target.y + direction)
        context.lineTo(x - 5, back)
        context.lineTo(x + 5, back)
        context.closePath()
        context.fillStyle = targetColor
        context.fill()
      }
    }
  }

  context.font = '600 10px system-ui,sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  paintLinks(false)
  context.globalAlpha = scene.fades ? FADED : 1
  paintSingles(false)
  for (const bubble of marks.bubbles)
    if (bubble.active === 0) paintBubble(bubble, bubble.count)
  paintLinks(true)
  context.globalAlpha = 1
  for (const bubble of marks.bubbles)
    if (bubble.active > 0) paintBubble(bubble, bubble.active)
  paintSingles(true)

  if (scene.pinnedHeight > 0) {
    context.globalAlpha = 0.5
    context.strokeStyle = ink
    context.lineWidth = 1
    line(0, scene.pinnedHeight - 0.5, width, scene.pinnedHeight - 0.5)
  }
  if (scene.focus) {
    const { y, side } = placeOf(scene.focus.row)
    if (side === 0) {
      context.globalAlpha = 1
      context.strokeStyle = ink
      context.lineWidth = 2
      context.beginPath()
      context.arc(scene.focus.x, y, rowHeight / 2 - 1, 0, 2 * Math.PI)
      context.stroke()
    }
  }
  context.globalAlpha = 1
}

export function paintAxis(
  context: CanvasRenderingContext2D,
  {
    theme,
    width,
    range,
    ticks
  }: Pick<Scene, 'theme' | 'width' | 'range' | 'ticks'>,
  height: number
): void {
  context.clearRect(0, 0, width, height)
  context.fillStyle = theme.label.fill
  context.textBaseline = 'middle'
  context.textAlign = 'center'
  const scale = width / (range.end - range.start)
  // The larger units first. The others only take the room that is left.
  const taken: (readonly [number, number])[] = []
  for (const wanted of [true, false])
    for (const { time, text, major } of ticks) {
      if (major !== wanted) continue
      context.font = `${major ? 600 : 400} 11px system-ui,sans-serif`
      const half = context.measureText(text).width / 2
      const x = Math.min(
        Math.max((time - range.start) * scale, half + 2),
        width - half - 2
      )
      if (taken.some(([from, to]) => x + half + 6 > from && x - half - 6 < to))
        continue
      taken.push([x - half, x + half])
      context.globalAlpha = major ? 1 : 0.8
      context.fillText(text, x, height / 2)
    }
  context.globalAlpha = 1
}

/** How many events begin in each part of the time. */
export function countBars(
  starts: Float64Array,
  { start, end }: TimeRange,
  bars: number
): Uint32Array {
  const counts = new Uint32Array(bars)
  const scale = bars / (end - start)
  for (let index = 0; index < starts.length; index++) {
    const bar = Math.floor((starts[index]! - start) * scale)
    counts[Math.min(bars - 1, Math.max(0, bar))]!++
  }
  return counts
}

export function paintOverview(
  context: CanvasRenderingContext2D,
  counts: Uint32Array,
  { start, end }: TimeRange,
  shown: TimeRange,
  width: number,
  height: number,
  color: string
): void {
  context.clearRect(0, 0, width, height)
  const bars = counts.length
  const most = counts.reduce((a, b) => Math.max(a, b), 1)
  context.fillStyle = color
  counts.forEach((count, bar) => {
    if (count === 0) return
    const time = start + ((bar + 0.5) / bars) * (end - start)
    context.globalAlpha = time >= shown.start && time <= shown.end ? 0.75 : 0.25
    // A few very busy moments must not hide all others.
    const size = Math.max(1.5, Math.sqrt(count / most) * height)
    context.fillRect(
      bar * (width / bars),
      height - size,
      width / bars - 1,
      size
    )
  })
  context.globalAlpha = 1
}
