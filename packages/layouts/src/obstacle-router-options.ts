import type { GraphId, Point } from '@graphspotlight/core'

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
  readonly clearance?: number
  readonly laneSpacing?: number
  readonly maxGridPoints?: number
  readonly maxVisited?: number
  readonly maxSegmentChecks?: number
}

export type ResolvedObstacleRouterOptions = Required<
  Omit<ObstacleRouterOptions, 'portSides' | 'fixedBends' | 'ends'>
> &
  Pick<ObstacleRouterOptions, 'portSides' | 'fixedBends' | 'ends'>

/**
 * Applies the router defaults and rejects invalid limits.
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
