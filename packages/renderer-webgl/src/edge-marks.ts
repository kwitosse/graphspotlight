import type { EdgeDrawing } from '@graphspotlight/renderer/internal'

import type { ColorResolver, RgbaColor } from './color.js'
import { PathFlattener } from './scene.js'

type EdgeMark = EdgeDrawing['marks'][number]

/**
 * Takes over straight strokes and filled circles in CSS pixels. `turnStart` and
 * `turnEnd` say how much the ends of a stroke lean towards its neighbors.
 */
export interface MarkSink {
  stroke(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    capStart: boolean,
    capEnd: boolean,
    turnStart: number,
    turnEnd: number,
    color: RgbaColor,
    opacity: number
  ): void
  circle(
    x: number,
    y: number,
    radius: number,
    color: RgbaColor,
    opacity: number
  ): void
}

/** Longer edges get longer dashes, so that no edge needs more parts. */
const MAX_DASHES = 1_024
const MAX_BLEND_PIECES = 32
const MAX_TAPER_PIECES = 64

/**
 * Takes the parts of a ready-made edge style apart, because the shader knows
 * only straight strokes of one width and color.
 */
export function createMarkWriter(colors: ColorResolver) {
  const flattener = new PathFlattener()
  return (sink: MarkSink, mark: EdgeMark): void => {
    const { opacity = 1, shape } = mark
    if (mark.fill && shape?.kind === 'circle')
      sink.circle(shape.x, shape.y, shape.radius, colors(mark.fill), opacity)
    if (mark.fill && shape?.kind === 'taper') {
      const { path, start, end } = shape
      const steps = Math.max(
        1,
        Math.min(MAX_TAPER_PIECES, Math.ceil(Math.abs(start - end) * 4))
      )
      const color = colors(mark.fill)
      flattener.reset()
      path.trace(flattener, 0, path.length)
      for (const points of flattener.paths) {
        const line = split(points, path.length / steps)
        const { ends, length } = new Lengths(line)
        strokePath(sink, line, false, opacity, (index) => ({
          width:
            start +
            ((end - start) * (ends[index - 1] + ends[index])) / 2 / length,
          color
        }))
      }
    }
    if (!mark.stroke) return
    const { width = 1, dash, blend } = mark
    const round = mark.cap === 'round'
    const look = { width, color: colors(mark.stroke) }
    flattener.reset()
    mark.trace(flattener)
    for (const points of flattener.paths)
      if (dash) {
        const lengths = new Lengths(points)
        const cycle = dash.reduce((sum, part) => sum + part, 0)
        const longer = Math.max(
          1,
          Math.ceil(lengths.length / cycle / MAX_DASHES)
        )
        dashPath(
          lengths,
          dash.map((part) => part * longer),
          (mark.dashOffset ?? 0) * longer,
          (part) => strokePath(sink, part, round, opacity, () => look)
        )
      } else if (blend) {
        const from = colors(blend.start),
          to = colors(blend.end)
        const dx = blend.to.x - blend.from.x,
          dy = blend.to.y - blend.from.y
        const square = dx * dx + dy * dy
        const line = split(
          points,
          Math.max(5, new Lengths(points).length / MAX_BLEND_PIECES)
        )
        strokePath(sink, line, round, opacity, (index) => {
          const at = index * 2
          const x = (line[at - 2] + line[at]) / 2 - blend.from.x,
            y = (line[at - 1] + line[at + 1]) / 2 - blend.from.y
          const share =
            square > 0
              ? Math.min(1, Math.max(0, (x * dx + y * dy) / square))
              : 0
          const mix = (channel: number) =>
            from[channel] + (to[channel] - from[channel]) * share
          return { width, color: [mix(0), mix(1), mix(2), mix(3)] }
        })
      } else strokePath(sink, points, round, opacity, () => look)
  }
}

/** `lookOf` gets the number of the point where a piece ends. */
function strokePath(
  sink: MarkSink,
  points: readonly number[],
  round: boolean,
  opacity: number,
  lookOf: (index: number) => { width: number; color: RgbaColor }
): void {
  let turn = 0
  for (let at = 2; at < points.length; at += 2) {
    const x0 = points[at - 2],
      y0 = points[at - 1],
      x1 = points[at],
      y1 = points[at + 1]
    const isLast = at === points.length - 2
    const before = turn
    turn = isLast
      ? 0
      : halfTurn(x1 - x0, y1 - y0, points[at + 2] - x1, points[at + 3] - y1)
    const { width, color } = lookOf(at / 2)
    sink.stroke(
      x0,
      y0,
      x1,
      y1,
      width,
      round && at === 2,
      round && isLast,
      before,
      turn,
      color,
      opacity
    )
  }
}

/**
 * How far the ends of two pieces lean so that they meet without a gap: the
 * tangent of half the angle between them. Sharper corners are cut off.
 */
function halfTurn(ax: number, ay: number, bx: number, by: number): number {
  const cross = ax * by - ay * bx
  const size = Math.hypot(ax, ay) * Math.hypot(bx, by) + ax * bx + ay * by
  return size > 0 ? Math.max(-1, Math.min(1, cross / size)) : 0
}

/** Adds points so that no piece is longer than `step`. */
function split(points: readonly number[], step: number): number[] {
  const result = [points[0], points[1]]
  for (let at = 2; at < points.length; at += 2) {
    const x = points[at - 2],
      y = points[at - 1]
    const dx = points[at] - x,
      dy = points[at + 1] - y
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step - 1e-6) || 1)
    for (let piece = 1; piece <= count; piece++)
      result.push(x + (dx * piece) / count, y + (dy * piece) / count)
  }
  return result
}

/** Cuts parts out of a path with straight pieces. */
class Lengths {
  readonly ends: number[] = [0]
  private index = 1

  constructor(private readonly points: readonly number[]) {
    for (let at = 2; at < points.length; at += 2)
      this.ends.push(
        this.length +
          Math.hypot(
            points[at] - points[at - 2],
            points[at + 1] - points[at - 1]
          )
      )
  }

  get length(): number {
    return this.ends[this.ends.length - 1]
  }

  /** The parts have to follow each other. */
  cut(from: number, to: number): number[] {
    const { points, ends } = this
    const part: number[] = []
    const push = (distance: number) => {
      while (this.index < ends.length - 1 && ends[this.index] < distance) {
        if (part.length > 0)
          part.push(points[this.index * 2], points[this.index * 2 + 1])
        this.index++
      }
      const start = ends[this.index - 1]
      const share = (distance - start) / (ends[this.index] - start || 1)
      const at = this.index * 2
      part.push(
        points[at - 2] + (points[at] - points[at - 2]) * share,
        points[at - 1] + (points[at + 1] - points[at - 1]) * share
      )
    }
    push(from)
    push(to)
    return part
  }
}

function dashPath(
  lengths: Lengths,
  dash: readonly number[],
  offset: number,
  emit: (part: readonly number[]) => void
): void {
  const { length } = lengths
  const parts = dash.length % 2 ? [...dash, ...dash] : dash
  const cycle = parts.reduce((sum, part) => sum + part, 0)
  if (!(cycle > 0) || !(length > 0)) return
  let at = -(((offset % cycle) + cycle) % cycle)
  while (at < length)
    for (let index = 0; index < parts.length; index++) {
      const from = Math.max(0, at)
      at += parts[index]
      const to = Math.min(length, at)
      if (index % 2 === 0 && to > from) emit(lengths.cut(from, to))
    }
}
