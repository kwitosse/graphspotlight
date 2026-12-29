import { resolveObstacleRouterOptions } from '../obstacle-router-options.js'
import {
  gap,
  steppedArrangement,
  type ArrangementOptions,
  type Draft,
  type SteppedLayout
} from './arrange.js'
import {
  addRoom,
  createLevels,
  measureLevels,
  placeLevel,
  turnLevels
} from './orthogonal-levels.js'
import { ratePart, routeLevels } from './orthogonal-routes.js'

export interface OrthogonalLayoutOptions extends ArrangementOptions {
  /** Space between two edges side by side. Default 12. */
  readonly edgeGap?: number
}

/** Largest space between an edge and a node that it passes. */
const CLEARANCE = 8

/**
 * Creates a layout with right angles only, for graphs without a main direction:
 * database schemas, class diagrams and network plans. Linked nodes stand close
 * together and, where possible, in one row or column. All edges are horizontal
 * and vertical, have few bends and go around nodes. Open groups keep an area of
 * their own.
 *
 * `nodeGap` is 40 by default. Where many edges run between two nodes, the space
 * grows. With seven or more leaves at one node, the leaves stand in rows and
 * their edges share a line. Three or more ways between two nodes stand side by
 * side.
 */
export function createOrthogonalLayout<N = unknown, E = unknown>(
  options: OrthogonalLayoutOptions = {}
): SteppedLayout<N, E> {
  const { nodeGap = 40, edgeGap = 12 } = options
  gap(nodeGap, 'nodeGap')
  gap(edgeGap, 'edgeGap')
  const routing = resolveObstacleRouterOptions({
    ends: 'separate',
    clearance: Math.min(CLEARANCE, nodeGap / 4),
    laneSpacing: edgeGap
  })
  return steppedArrangement(
    { name: 'orthogonal', options, routes: true, groups: true },
    async function* (draft: Draft<N, E>, signal) {
      const levels = createLevels(draft, nodeGap)
      for (const level of levels)
        yield* placeLevel(level, nodeGap, (part) =>
          ratePart(part, routing, signal)
        )
      const measure = () => measureLevels(levels, draft, nodeGap)
      measure()
      if (turnLevels(levels, draft)) measure()
      if (!draft.wantsRoutes) return
      const route = () => routeLevels(levels, draft, routing, signal)
      let routes = await route()
      if (addRoom(levels, routes, routing, nodeGap)) {
        measure()
        routes = await route()
      }
      draft.links.forEach((link, index) =>
        draft.route(link, [...routes[index]!])
      )
    }
  )
}
