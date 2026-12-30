import type { RenderSize } from './contract.js'
import {
  edgeLane,
  loopSide,
  quadraticPoint,
  type EdgeLane,
  type EdgePathGeometry
} from './edge-geometry.js'
import { pathFrame, pathLengths } from './label-placement.js'
import type { ScreenPoint } from './viewport.js'

// Automatic mode keeps 3 px free around each label.
const LABEL_GAP = 7

/** CSS pixels between a routed loop and its label. */
const LOOP_LABEL_GAP = 4

/**
 * Whether more than five edges join the same two nodes. Their labels stay on
 * their own lines, because next to such a fan one would stand alone.
 */
export const isCrowded = (lane: EdgeLane | undefined): boolean =>
  lane !== undefined && lane.last > 2

/**
 * The center of an edge label. The label of a routed loop lies outside it, not
 * on the node. Labels of parallel edges move just far enough to
 * clear each other: the outer ones away from the fan, the others along their
 * own edge. This depends only on the edge, its lane and its label size, and
 * changes continuously with them.
 */
export function parallelLabelPoint(
  geometry: EdgePathGeometry,
  { width, height }: RenderSize,
  border = 0
): ScreenPoint {
  const side = loopSide(geometry)
  if (side !== undefined)
    return {
      x: geometry.label.x + side.x * ((width + border) / 2 + LOOP_LABEL_GAP),
      y: geometry.label.y + side.y * ((height + border) / 2 + LOOP_LABEL_GAP)
    }
  const lane = edgeLane(geometry)
  if (lane === undefined) return geometry.label
  const { slot, last, gap, middle, dx, dy } = lane
  const size = { width: width + border, height: height + border }
  const row = size.height + LABEL_GAP
  if (geometry.kind === 'loop') {
    const { x, y } = geometry.label
    return { x, y: y - clamp(slot * (row - gap), 0, size.height) }
  }
  const rank = Math.abs(slot)
  const half = Math.sign(slot)
  // Slot 0 may bend to one side. It then shares the space with its neighbor.
  const center =
    middle && middle * gap - Math.max(0, row - (1 - middle) * gap) / 2
  let across =
    slot === 0
      ? center - middle * gap
      : half * Math.max(0, half * center + rank * (row - gap))
  // The label keeps touching its own edge.
  across = clamp(across, -size.height / 2, size.height / 2)
  const steep = Math.abs(dy),
    flat = Math.abs(dx)
  if (rank === last && !isCrowded(lane)) {
    // Two boxes on opposite sides, each this far out, never overlap if they
    // have the same height. Side by side on steep edges, else one above.
    const column = Math.max(size.width, size.height) + LABEL_GAP
    const out = Math.min(
      column / 2 / steep,
      Math.max(row / 2 / flat, row / flat - row / 2 / steep)
    )
    across = half * Math.max(half * across, out - gap / 2)
  }
  const { x, y } =
    last < 1 ? geometry.label : staggered(geometry, lane, size, row)
  return { x: x - dy * across, y: y + dx * across }
}

/** The point on the edge that keeps labels of three or more edges in rows. */
function staggered(
  geometry: Exclude<EdgePathGeometry, { kind: 'loop' }>,
  { slot, last, dx, dy }: EdgeLane,
  size: RenderSize,
  row: number
): ScreenPoint {
  if (slot === 0 || dy === 0) return geometry.label
  // With this step, neighbors are one row apart at every angle. The rows must
  // change their order somewhere in a full turn. That happens gradually from
  // 95 to 110 degrees, where few layouts put an edge.
  const flip = clamp((-dx - 0.09) / 0.25, 0, 1)
  const step =
    row *
    ((flip < 1 ? ((1 - flip) * dy) / (1 + dx) : 0) -
      (flip > 0 ? (flip * dy) / (1 - dx) : 0))
  const { source, target } = geometry
  const length = Math.hypot(target.x - source.x, target.y - source.y)
  const extent = Math.abs(dx) * size.width + Math.abs(dy) * size.height
  // Stay between the two nodes.
  const room = Math.max(0, (length - extent) / 2)
  const along =
    clamp(step * last, -room, room) *
    (slot / last) *
    ((target.x - source.x) * dx + (target.y - source.y) * dy < 0 ? -1 : 1)
  if (along === 0) return geometry.label
  if (geometry.kind === 'polyline') {
    const lengths = pathLengths(geometry.points)
    const middle = lengths[lengths.length - 1] / 2
    return pathFrame(geometry.points, lengths, middle + along)
  }
  if (geometry.kind === 'line') return geometry.label
  return quadraticPoint(source, geometry.control, target, 0.5 + along / length)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
