import type { GraphId } from '@graphspotlight/core'
import {
  RoutingWorkLimit,
  type RoutingBox,
  type RoutingBudget,
  type RoutingEnds
} from './routing-grid.js'
import type { LayoutEdgeRoute } from './types.js'

export interface RoutedEdge extends RoutingEnds {
  readonly id: GraphId
  readonly key: string
  readonly sourceSide: number | undefined
  readonly targetSide: number | undefined
}

/** One edge that needs a route, and what became of it. */
export interface RouteJob {
  readonly edge: RoutedEdge
  readonly source: RoutingBox
  readonly target: RoutingBox
  /** All edges between the same two nodes, in a fixed order. */
  readonly siblings: readonly string[]
  readonly length: number
  status: 'routed' | 'reused' | 'no-path' | 'work-limit'
  route: LayoutEdgeRoute | undefined
}

/** Runs one step for an edge, which misses out when the work limit is reached. */
export async function attemptRoute(
  job: RouteJob,
  budget: RoutingBudget,
  work: () => void | Promise<void>
): Promise<void> {
  try {
    if (
      budget.checks >= budget.maxChecks ||
      budget.visited >= budget.maxVisited
    )
      throw new RoutingWorkLimit()
    await work()
  } catch (error) {
    if (!(error instanceof RoutingWorkLimit)) throw error
    job.status = 'work-limit'
  }
}
