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

/** Walk the viewport-clipped centerline in source-to-target order. */
export function visibleEdgeAnchor(
  geometry: EdgePathGeometry,
  viewport: ViewportSize
): GraphItemAnchor | undefined {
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
