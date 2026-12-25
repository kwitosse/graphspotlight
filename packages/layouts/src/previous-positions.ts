import type { Point } from '@graphspotlight/core'

import type { Neighbors } from './distance-positions.js'

/** With fewer known nodes than this share, a part is arranged from scratch. */
const MIN_KNOWN_SHARE = 0.5
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/**
 * Starts a connected part where most of its nodes were before, with new nodes
 * beside their neighbors. Returns false when too few nodes are known.
 */
export function startFromPrevious(
  nodes: readonly number[],
  { offsets, targets }: Neighbors,
  linkLength: number,
  previous: readonly (Point | undefined)[],
  x: Float64Array,
  y: Float64Array
): boolean {
  const queue = nodes.filter((node) => previous[node] !== undefined)
  if (queue.length <= nodes.length * MIN_KNOWN_SHARE) return false
  const placed = new Set(queue)
  for (const node of queue) {
    const point = previous[node]!
    x[node] = point.x
    y[node] = point.y
  }
  for (const node of queue)
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const neighbor = targets[at]!
      if (placed.has(neighbor)) continue
      const angle = placed.size * GOLDEN_ANGLE
      x[neighbor] = x[node]! + Math.cos(angle) * linkLength
      y[neighbor] = y[node]! + Math.sin(angle) * linkLength
      placed.add(neighbor)
      queue.push(neighbor)
    }
  return true
}

/**
 * Turns, mirrors and moves an arrangement so that its nodes come as close as
 * possible to where they were before. Distances between nodes do not change.
 */
export function alignWithPrevious(
  points: readonly Point[],
  previous: readonly (Point | undefined)[]
): Point[] {
  const from = { x: 0, y: 0 }
  const to = { x: 0, y: 0 }
  let known = 0
  for (const [index, before] of previous.entries()) {
    if (!before) continue
    known++
    from.x += points[index]!.x
    from.y += points[index]!.y
    to.x += before.x
    to.y += before.y
  }
  if (known === 0) return [...points]
  from.x /= known
  from.y /= known
  to.x /= known
  to.y /= known

  // The rotation with the least squared movement has a closed form, once for
  // the arrangement as it is and once for its mirror image.
  let cos = 0
  let sin = 0
  let mirroredCos = 0
  let mirroredSin = 0
  for (const [index, before] of previous.entries()) {
    if (!before) continue
    const x = points[index]!.x - from.x
    const y = points[index]!.y - from.y
    const beforeX = before.x - to.x
    const beforeY = before.y - to.y
    cos += x * beforeX + y * beforeY
    sin += x * beforeY - y * beforeX
    mirroredCos += y * beforeY - x * beforeX
    mirroredSin -= x * beforeY + y * beforeX
  }
  // Two nodes fit equally well both ways. Rounding must not mirror them.
  const mirror =
    Math.hypot(mirroredCos, mirroredSin) > Math.hypot(cos, sin) * (1 + 1e-9)
  if (mirror) {
    cos = mirroredCos
    sin = mirroredSin
  }
  const length = Math.hypot(cos, sin)
  cos = length > 0 ? cos / length : 1
  sin = length > 0 ? sin / length : 0
  return points.map((point) => {
    const x = (point.x - from.x) * (mirror ? -1 : 1)
    const y = point.y - from.y
    return { x: to.x + x * cos - y * sin, y: to.y + x * sin + y * cos }
  })
}
