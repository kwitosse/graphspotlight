import type { CameraPlacement } from './camera-frames.js'
import { DEFAULT_MIN_NODE_SIZE } from '@graphspotlight/renderer/internal'
import { NODE_INSTANCE_FLOATS } from './scene.js'
import {
  EDGE_INSTANCE_FLOATS,
  EDGE_KIND,
  type WorldScene
} from './world-scene.js'

const MAX_SAMPLES = 4_096
/** Lines up to this many CSS pixels are cheap, so none of them is left out. */
const SHORT_LINE = 8
/** Share of nodes left out on each side, because a few can lie far away. */
const OUTSIDE = 0.05
/** Width of a node in a crowd, as a share of the distance between two. */
const CROWD_WIDTH = 0.9
/** In device pixels. Such a node is pale, but still there. */
const MIN_CROWD_WIDTH = 0.5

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
export class SceneSample {
  /** Both ends of some lines, relative to the origin of the scene. */
  private readonly ends: Float32Array
  /** Lines of the scene for each one here. */
  private readonly share: number
  /** Width and height of the part with most nodes, in graph units. */
  private readonly extent: readonly [number, number]
  private readonly nodeCount: number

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
      const kind = data[at + 5]
      if (kind >= 0 && (kind < EDGE_KIND.triangle || kind >= EDGE_KIND.pattern))
        ends.push(data[at], data[at + 1], data[at + 2], data[at + 3])
    }
    this.ends = new Float32Array(ends)
    this.share = samples > 0 ? count / samples : 0
    this.extent = [nodeExtent(scene, 0), nodeExtent(scene, 1)]
    this.nodeCount = scene.nodeCount * (1 - 2 * OUTSIDE) ** 2
  }

  /**
   * With this many nodes on screen, their smallest size would cover everything
   * with one color. Returns the factor for that size that keeps gaps.
   */
  crowd(scale: number, pixelRatio: number): number {
    const [width, height] = this.extent
    const area =
      (width * scale + DEFAULT_MIN_NODE_SIZE) *
      (height * scale + DEFAULT_MIN_NODE_SIZE)
    const size = Math.sqrt(area / this.nodeCount) * CROWD_WIDTH
    return Math.min(
      1,
      Math.max(size, MIN_CROWD_WIDTH / pixelRatio) / DEFAULT_MIN_NODE_SIZE
    )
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

function nodeExtent({ nodes, nodeCount }: WorldScene, axis: 0 | 1): number {
  const samples = Math.min(nodeCount, MAX_SAMPLES)
  if (samples === 0) return 0
  const places = new Float32Array(samples)
  for (let sample = 0; sample < samples; sample++) {
    const node = Math.floor(((sample + 0.5) * nodeCount) / samples)
    places[sample] = nodes[node * NODE_INSTANCE_FLOATS + axis]
  }
  places.sort()
  const outside = Math.floor(samples * OUTSIDE)
  return places[samples - 1 - outside] - places[outside]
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
