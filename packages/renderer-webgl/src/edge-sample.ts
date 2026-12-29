import type { CameraPlacement } from './camera-frames.js'
import {
  EDGE_INSTANCE_FLOATS,
  EDGE_KIND,
  type WorldScene
} from './world-scene.js'

const MAX_SAMPLES = 4_096
/** Lines up to this many CSS pixels are cheap, so none of them is left out. */
const SHORT_LINE = 8

export interface ViewSize {
  readonly width: number
  readonly height: number
}

/** How long all lines of a scene are together within one view. */
export interface EdgeLengths {
  /** In CSS pixels. */
  readonly total: number
  /**
   * The length up to which every line is drawn, so that they are not longer
   * than `limit` together. Of longer lines, a share is drawn that costs as much
   * as this length. Returns 0 if no line has to be left out.
   */
  longest(limit: number): number
}

/**
 * Drawing a line costs the graphics card as much as it is long on screen. A few
 * thousand lines tell this well enough for millions of them.
 */
export class EdgeSample {
  /** Both ends of some lines, relative to the origin of the scene. */
  private readonly ends: Float32Array
  /** Lines of the scene for each one here. */
  private readonly share: number

  constructor(scene: WorldScene) {
    const count = scene.edgeCount
    const data = new Float32Array(
      scene.edges.buffer,
      scene.edges.byteOffset,
      count * EDGE_INSTANCE_FLOATS
    )
    const samples = Math.min(count, MAX_SAMPLES)
    const ends: number[] = []
    for (let sample = 0; sample < samples; sample++) {
      const at =
        Math.floor(((sample + 0.5) * count) / samples) * EDGE_INSTANCE_FLOATS
      // Arrows are small, and their first values mean something else.
      if (data[at + 5] < EDGE_KIND.triangle)
        ends.push(data[at], data[at + 1], data[at + 2], data[at + 3])
    }
    this.ends = new Float32Array(ends)
    this.share = samples > 0 ? count / samples : 0
  }

  measure(
    { scale, offsetX, offsetY }: CameraPlacement,
    { width, height }: ViewSize
  ): EdgeLengths {
    const { ends, share } = this
    const lengths = new Float32Array(ends.length / 4)
    let total = 0
    for (let line = 0; line < lengths.length; line++) {
      const at = line * 4
      const length = visibleLength(
        ends[at] * scale + offsetX,
        ends[at + 1] * scale + offsetY,
        ends[at + 2] * scale + offsetX,
        ends[at + 3] * scale + offsetY,
        width,
        height
      )
      lengths[line] = length
      total += length
    }
    return {
      total: total * share,
      longest(limit) {
        if (total * share <= limit) return 0
        lengths.sort()
        let shorter = 0
        for (let line = 0; line < lengths.length; line++) {
          const rest = lengths.length - line
          if ((shorter + lengths[line] * rest) * share > limit)
            return Math.max(SHORT_LINE, (limit / share - shorter) / rest)
          shorter += lengths[line]
        }
        return 0
      }
    }
  }
}

/** The length of the part of a line that is in view. */
export function visibleLength(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  height: number
): number {
  const dx = bx - ax || 1e-6,
    dy = by - ay || 1e-6
  const left = -ax / dx,
    right = (width - ax) / dx
  const top = -ay / dy,
    bottom = (height - ay) / dy
  const from = Math.max(0, Math.min(left, right), Math.min(top, bottom))
  const to = Math.min(1, Math.max(left, right), Math.max(top, bottom))
  return Math.max(0, to - from) * Math.hypot(dx, dy)
}
