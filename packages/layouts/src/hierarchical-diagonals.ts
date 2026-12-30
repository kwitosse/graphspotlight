import type { Point } from '@graphspotlight/core'
import {
  MAX_CLEARANCE,
  MAX_LANE_SPACING,
  type GroupFrame,
  type RankedEdge
} from './hierarchical-routes.js'
import { drawDiagonals, type SquareRoute } from './routing-diagonals.js'
import { BoxIndex, type RoutingBox } from './routing-grid.js'
import { crossesBox, isClearSlant } from './routing-slants.js'
import { isDue, type Work } from './slices.js'
import type { LayoutSize } from './types.js'

interface Body {
  readonly key: string
  readonly center: Point
  readonly size: LayoutSize
}

/** Turns the corners of right-angled routes between ranks into diagonals. */
export function* withDiagonals(
  routes: ReadonlyMap<string, readonly Point[]>,
  edges: readonly RankedEdge[],
  bodies: readonly Body[],
  edgeSpacing: number,
  frames: readonly GroupFrame[] = []
): Work<ReadonlyMap<string, readonly Point[]>> {
  const clearance = Math.min(MAX_CLEARANCE, edgeSpacing / 2)
  const boxes = new Map(
    bodies.map(({ key, center, size }): [string, RoutingBox] => {
      const half = { x: size.width / 2, y: size.height / 2 }
      return [
        key,
        {
          key,
          center,
          half,
          left: center.x - half.x - clearance,
          right: center.x + half.x + clearance,
          top: center.y - half.y - clearance,
          bottom: center.y + half.y + clearance
        }
      ]
    })
  )
  const index = new BoxIndex([...boxes.values()])
  const groups = frames.map(({ box, boxSize, nodeKeys }) => ({
    nodeKeys,
    room: {
      left: box.x - boxSize.width / 2,
      right: box.x + boxSize.width / 2,
      top: box.y - boxSize.height / 2,
      bottom: box.y + boxSize.height / 2
    }
  }))
  // The size of the picture limits the work already.
  const budget = {
    checks: 0,
    visited: 0,
    maxChecks: Infinity,
    maxVisited: Infinity,
    maxGridPoints: Infinity,
    checkpoint: async () => {}
  }
  const placed = []
  const turning: SquareRoute[] = []
  const keys: string[] = []
  for (const ends of edges) {
    const source = boxes.get(ends.sourceKey)
    const target = boxes.get(ends.targetKey)
    if (!source || !target || source === target) continue
    const points = routes.get(ends.key)
    if (points) {
      keys.push(ends.key)
      turning.push({ ends, points, source, target })
    } else placed.push({ ends, points: [source.center, target.center] })
  }
  const work = drawDiagonals(turning, {
    placed,
    spacing: Math.min(MAX_LANE_SPACING, edgeSpacing),
    separate: false,
    isClear: (a, b, { sourceKey, targetKey }) =>
      isClearSlant(a, b, [], index, budget) &&
      groups.every(
        ({ nodeKeys, room }) =>
          !crossesBox(a, b, room) ||
          nodeKeys.has(sourceKey) ||
          nodeKeys.has(targetKey)
      )
  })
  const result = new Map(routes)
  for (;;) {
    const { done, value } = work.next()
    if (done) {
      value.forEach((points, at) => result.set(keys[at], points))
      return result
    }
    if (isDue()) yield
  }
}
