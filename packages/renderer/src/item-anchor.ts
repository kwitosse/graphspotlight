import type { GraphItemAnchor } from './contract.js'
import { flattenEdgePath } from './edge-crossings.js'
import type { EdgePathGeometry } from './edge-geometry.js'
import type { ScreenPoint, ViewportSize } from './viewport.js'

function visibleSegment(
  start: ScreenPoint,
  end: ScreenPoint,
  viewport: ViewportSize
) {
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return null
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (![dx, dy].every(Number.isFinite)) return null
  let from = 0
  let to = 1
  for (const [position, step, limit] of [
    [start.x, dx, viewport.width],
    [start.y, dy, viewport.height]
  ]) {
    if (step === 0) {
      if (position < 0 || position > limit) return null
      continue
    }
    const low = -position / step
    const high = (limit - position) / step
    from = Math.max(from, Math.min(low, high))
    to = Math.min(to, Math.max(low, high))
    if (from >= to) return null
  }
  const length = Math.hypot(dx, dy) * (to - from)
  if (!Number.isFinite(length) || length <= 0) return null
  return {
    source: { x: start.x + dx * from, y: start.y + dy * from },
    target: { x: start.x + dx * to, y: start.y + dy * to },
    length
  }
}

// Split the actual Canvas arc at its intersections with the viewport.
// The remaining intervals have constant radius, so their angle lengths
// give the exact half-distance without interpolating across a chord.
function visibleLoopAnchor(
  loop: Extract<EdgePathGeometry, { kind: 'loop' }>,
  view: ViewportSize
): GraphItemAnchor | undefined {
  const { center, radius, startAngle, endAngle, counterclockwise } = loop
  const rawSweep = endAngle - startAngle
  if (!Number.isFinite(rawSweep) || !Number.isFinite(radius) || radius <= 0)
    return undefined
  const turn = Math.PI * 2
  const direction = counterclockwise ? -1 : 1
  const modulo = (angle: number) => ((angle % turn) + turn) % turn
  const sweep = Math.abs(rawSweep) >= turn ? turn : modulo(direction * rawSweep)
  if (sweep === 0) return undefined
  const cuts = [0, sweep]
  const addCut = (angle: number) => {
    const offset = modulo(direction * (angle - startAngle))
    if (offset > 0 && offset < sweep) cuts.push(offset)
  }
  for (const x of [0, view.width]) {
    const relative = (x - center.x) / radius
    if (Math.abs(relative) > 1) continue
    const angle = Math.acos(relative)
    addCut(angle)
    addCut(-angle)
  }
  for (const y of [0, view.height]) {
    const relative = (y - center.y) / radius
    if (Math.abs(relative) > 1) continue
    const angle = Math.asin(relative)
    addCut(angle)
    addCut(Math.PI - angle)
  }
  cuts.sort((a, b) => a - b)
  const at = (offset: number) => {
    const angle = startAngle + direction * offset
    return {
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle)
    }
  }
  const visible: { from: number; to: number }[] = []
  let total = 0
  for (let index = 1; index < cuts.length; index++) {
    const from = cuts[index - 1],
      to = cuts[index]
    if (to <= from) continue
    const middle = at((from + to) / 2)
    if (
      middle.x >= 0 &&
      middle.x <= view.width &&
      middle.y >= 0 &&
      middle.y <= view.height
    ) {
      visible.push({ from, to })
      total += to - from
    }
  }
  let remaining = total / 2
  for (const { from, to } of visible) {
    if (remaining <= to - from) {
      const source = at(visible[0].from)
      const target = at(visible[visible.length - 1].to)
      return { type: 'edge', source, target, midpoint: at(from + remaining) }
    }
    remaining -= to - from
  }
  return undefined
}

/** Walk the viewport-clipped centerline in source-to-target order. */
export function visibleEdgeAnchor(
  geometry: EdgePathGeometry,
  viewport: ViewportSize
): GraphItemAnchor | undefined {
  if (geometry.kind === 'loop') return visibleLoopAnchor(geometry, viewport)
  const path = flattenEdgePath(geometry, 512)
  if (!path) return undefined
  const segments = []
  let total = 0
  for (let index = 1; index < path.points.length; index++) {
    const segment = visibleSegment(
      path.points[index - 1],
      path.points[index],
      viewport
    )
    if (!segment) continue
    segments.push(segment)
    total += segment.length
  }
  if (!segments.length || !Number.isFinite(total)) return undefined
  let remaining = total / 2
  for (const { source, target, length } of segments) {
    if (remaining <= length) {
      const fraction = remaining / length
      return {
        type: 'edge',
        source: segments[0].source,
        target: segments[segments.length - 1].target,
        midpoint: {
          x: source.x + (target.x - source.x) * fraction,
          y: source.y + (target.y - source.y) * fraction
        }
      }
    }
    remaining -= length
  }
  return undefined
}
