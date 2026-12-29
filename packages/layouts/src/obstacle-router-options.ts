import type { GraphId, Point } from '@graphspotlight/core'
import type { SharedLines } from './shared-lines.js'

export type ObstaclePortSide = 'top' | 'right' | 'bottom' | 'left'

export interface ObstaclePortSides {
  readonly source?: ObstaclePortSide
  readonly target?: ObstaclePortSide
}

export interface ObstacleRouterOptions {
  /** Resolve application-owned constraints once per edge at the start of each run. */
  readonly portSides?: (edgeId: GraphId) => ObstaclePortSides | undefined
  /**
   * Bends that a person or the application has set for an edge, from source to
   * target. The edge keeps exactly these, and other edges keep a distance from
   * them. An empty list is a straight line. Read once per edge at the start of
   * each run.
   */
  readonly fixedBends?: (edgeId: GraphId) => readonly Point[] | undefined
  /**
   * `shared` lets edges of one node use the same line near it. `separate` gives
   * each edge its own line and its own place on the side of the node. Sides from
   * `portSides` keep their middle. Default: `shared`.
   */
  readonly ends?: 'shared' | 'separate'
  /**
   * Leads edges along one line where they start or end at the same node:
   * `'source'`, `'target'`, `'both'`, or lists of edges. Each edge still has a
   * part of its own. Of parallel edges, only the first one joins the line.
   */
  readonly sharedLines?: SharedLines
  /**
   * `orthogonal` draws right angles. `curved` draws straight lines where nothing
   * is in the way, and soft curves around nodes. `octilinear` replaces corners
   * by lines at 45 degrees where there is room. Default: `orthogonal`.
   */
  readonly lines?: 'orthogonal' | 'curved' | 'octilinear'
  readonly clearance?: number
  readonly laneSpacing?: number
  readonly maxGridPoints?: number
  readonly maxVisited?: number
  readonly maxSegmentChecks?: number
}

export type ResolvedObstacleRouterOptions = Required<
  Omit<ObstacleRouterOptions, OptionalRouterOption>
> &
  Pick<ObstacleRouterOptions, OptionalRouterOption>

type OptionalRouterOption =
  'portSides' | 'fixedBends' | 'ends' | 'sharedLines' | 'lines'

/**
 * Applies the router defaults and rejects invalid limits. The router itself
 * checks `lines` and `sharedLines`, because this code is in the first download.
 *
 * @internal
 */
export function resolveObstacleRouterOptions(
  options: ObstacleRouterOptions = {}
): ResolvedObstacleRouterOptions {
  const resolved: ResolvedObstacleRouterOptions = Object.freeze({
    ...options,
    clearance: options.clearance ?? 8,
    laneSpacing: options.laneSpacing ?? 12,
    maxGridPoints: options.maxGridPoints ?? 40000,
    maxVisited: options.maxVisited ?? 100000,
    maxSegmentChecks: options.maxSegmentChecks ?? 2000000
  })
  for (const field of ['clearance', 'laneSpacing'] as const) {
    if (!Number.isFinite(resolved[field]) || resolved[field] < 0)
      throw new RangeError(`${field} must be nonnegative and finite.`)
  }
  for (const field of [
    'maxGridPoints',
    'maxVisited',
    'maxSegmentChecks'
  ] as const) {
    if (!Number.isSafeInteger(resolved[field]) || resolved[field] < 1)
      throw new RangeError(`${field} must be a positive safe integer.`)
  }
  if (![undefined, 'shared', 'separate'].includes(resolved.ends))
    throw new TypeError('ends must be shared or separate.')
  return resolved
}
