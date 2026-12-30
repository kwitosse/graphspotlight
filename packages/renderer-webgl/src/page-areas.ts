import type { SceneRuns } from './active-items.js'
import type { CameraPlacement } from './camera-frames.js'
import { NODE_INSTANCE_FLOATS, PART_CODE } from './scene.js'
import {
  EDGE_INSTANCE_FLOATS,
  EDGE_KIND,
  type InstanceRange,
  type WorldScene
} from './world-scene.js'

/** A part of the page in CSS pixels. */
export interface PageArea {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** What decides how large nodes are on the page, see `DrawOptions`. */
export interface NodeLook extends CameraPlacement {
  readonly crowd?: number
}

interface EdgeLook extends CameraPlacement {
  readonly minWorldStroke: number | null
}

/** For smoothed borders. */
const PADDING = 2

/**
 * Calls back with where the node shader draws an instance, or a little more.
 * Without objects, because this runs for every node.
 */
function withNodeBox<Result>(
  nodes: Float32Array,
  at: number,
  { scale, offsetX, offsetY, crowd = 1 }: NodeLook,
  use: (left: number, top: number, right: number, bottom: number) => Result
): Result {
  const halfX = nodes[at + 2],
    halfY = nodes[at + 3]
  const isPart = (nodes[at + 4] & PART_CODE) !== 0
  const longest = isPart ? nodes[at + 12] : Math.max(halfX, halfY)
  const minSize = nodes[at + 14]
  const least = minSize > 0 ? minSize * crowd : -minSize
  const most = nodes[at + 15]
  const half = Math.max(1e-6, longest * scale)
  const size =
    scale *
    Math.min(Math.max(1, least / 2 / half), most > 0 ? most / 2 / half : 1e9)
  const x = nodes[at] * scale + offsetX + (isPart ? nodes[at + 10] * size : 0)
  const y =
    nodes[at + 1] * scale + offsetY + (isPart ? nodes[at + 11] * size : 0)
  // Sharp corners reach farther than the outline is wide.
  const pad = PADDING + (isPart ? 0 : 2 * nodes[at + 5])
  const reachX = halfX * size + pad,
    reachY = halfY * size + pad
  return use(x - reachX, y - reachY, x + reachX, y + reachY)
}

/** Where these looks of a node are on the page. */
export function nodeArea(
  looks: readonly Float32Array[],
  look: NodeLook
): PageArea {
  let area: PageArea = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity
  }
  for (const nodes of looks)
    for (let at = 0; at < nodes.length; at += NODE_INSTANCE_FLOATS)
      area = withNodeBox(nodes, at, look, (left, top, right, bottom) => ({
        left: Math.min(area.left, left),
        top: Math.min(area.top, top),
        right: Math.max(area.right, right),
        bottom: Math.max(area.bottom, bottom)
      }))
  return area
}

/** The instances that can reach into an area, in paint order. */
export function instancesIn(
  scene: WorldScene,
  runs: SceneRuns,
  area: PageArea,
  look: NodeLook & EdgeLook
): { readonly nodes: Float32Array; readonly edges: Float32Array } {
  const { edges: bytes, nodes } = scene
  const edges = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4
  )
  const { left, top, right, bottom } = area
  const overlaps = (l: number, t: number, r: number, b: number) =>
    l <= right && r >= left && t <= bottom && b >= top
  return {
    nodes: collect(nodes, runs.nodes, NODE_INSTANCE_FLOATS, (at) =>
      withNodeBox(nodes, at, look, overlaps)
    ),
    edges: collect(edges, runs.edges, EDGE_INSTANCE_FLOATS, (at) =>
      edgeReaches(edges, at, area, look)
    )
  }
}

function collect(
  all: Float32Array,
  runs: readonly InstanceRange[],
  floats: number,
  reaches: (at: number) => boolean
): Float32Array {
  const found: number[] = []
  for (const [from, to] of runs)
    for (let at = from * floats; at < to * floats; at += floats)
      if (reaches(at)) found.push(at)
  const result = new Float32Array(found.length * floats)
  found.forEach((at, index) =>
    result.set(all.subarray(at, at + floats), index * floats)
  )
  return result
}

/** Whether the edge shader can draw an instance into the area. */
function edgeReaches(
  edges: Float32Array,
  at: number,
  { left, top, right, bottom }: PageArea,
  { scale, offsetX, offsetY, minWorldStroke }: EdgeLook
): boolean {
  const x = edges[at] * scale + offsetX,
    y = edges[at + 1] * scale + offsetY
  const size = edges[at + 4],
    kind = Math.trunc(edges[at + 5])
  const isLine = kind < EDGE_KIND.triangle || kind >= EDGE_KIND.pattern
  // The other numbers of an arrow head are its direction.
  const endX = isLine ? edges[at + 2] * scale + offsetX : x,
    endY = isLine ? edges[at + 3] * scale + offsetY : y
  const isWorld =
    isLine && minWorldStroke !== null && !(kind & EDGE_KIND.fixedWidth)
  const pad =
    PADDING + 1.5 * (isWorld ? Math.max(minWorldStroke, size * scale) : size)
  if (
    Math.min(x, endX) - pad > right ||
    Math.max(x, endX) + pad < left ||
    Math.min(y, endY) - pad > bottom ||
    Math.max(y, endY) + pad < top
  )
    return false
  // A slanted line can still pass by at a corner.
  const alongX = endX - x,
    alongY = endY - y
  const middleX = (left + right) / 2 - x,
    middleY = (top + bottom) / 2 - y
  return (
    Math.abs(alongX * middleY - alongY * middleX) <=
    (Math.abs(alongX) * (bottom - top)) / 2 +
      (Math.abs(alongY) * (right - left)) / 2 +
      pad * Math.hypot(alongX, alongY)
  )
}
