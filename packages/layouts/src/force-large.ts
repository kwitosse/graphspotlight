import { arrangeByDistance } from './distance-positions.js'
import { applyFlatForces, type FlatLinks } from './flat-forces.js'
import type { ResolvedForceLayoutOptions } from './force.js'
import { arrangeByMerging } from './multilevel-positions.js'
import { runAtOnce } from './slices.js'

/** From here on, the forces run on flat arrays and from a better start. */
export const LARGE_FORCE_NODE_COUNT = 5_000
/** A good start leaves little to do for the forces. */
const REFINING_TICKS = 40
const REFINING_ALPHA = 0.3
const FINAL_ALPHA = 0.001
/** Only the last steps have to keep nodes from touching. */
const COLLISION_TICKS = 8

/**
 * The forces of the force layout for large graphs. With d3-force, 100,000 nodes
 * take more than a minute. Without places of their own, the nodes start from an
 * arrangement of merged neighbors, which also leaves fewer folds.
 */
export function arrangeLargeForces(
  x: Float64Array,
  y: Float64Array,
  links: Pick<FlatLinks, 'source' | 'target' | 'length'>,
  radius: Float64Array,
  options: ResolvedForceLayoutOptions,
  /** `new` finds places, `placed` moves freely and `settled` makes room. */
  start: 'new' | 'placed' | 'settled'
): void {
  const { source, target, length } = links
  const { center, chargeStrength, linkDistance } = options
  for (let node = 0; node < x.length; node++) {
    x[node]! -= center.x
    y[node]! -= center.y
  }
  if (start === 'new') {
    const points = runAtOnce(
      arrangeByDistance(
        x.length,
        Array.from(source, (node, link) => [node, target[link]!] as const),
        linkDistance,
        undefined,
        (part, neighbors, atX, atY) =>
          arrangeByMerging(
            part,
            neighbors,
            radius,
            linkDistance,
            chargeStrength,
            atX,
            atY
          )
      )
    )
    for (const [node, point] of points.entries()) {
      x[node] = point.x
      y[node] = point.y
    }
  }
  runAtOnce(
    applyFlatForces(
      { x, y, mass: new Float64Array(x.length).fill(1), radius },
      { ...links, weight: new Float64Array(length.length).fill(1) },
      {
        ticks:
          start === 'placed'
            ? options.iterations
            : Math.min(options.iterations, REFINING_TICKS),
        startAlpha: start === 'placed' ? 1 : REFINING_ALPHA,
        finalAlpha: FINAL_ALPHA,
        charge: chargeStrength,
        centerStrength: options.centerStrength,
        collisionTicks: COLLISION_TICKS
      }
    )
  )
  for (let node = 0; node < x.length; node++) {
    x[node]! += center.x
    y[node]! += center.y
  }
}
