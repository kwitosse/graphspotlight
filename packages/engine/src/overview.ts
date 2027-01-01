import type { OverviewGroupsOptions } from '@graphspotlight/analytics'

import { assertActive } from './engine-lifecycle-events.js'
import type { EngineState } from './engine-state.js'

/** How the overview of a large graph is made. */
export type GraphOverviewOptions<NodeData = unknown> =
  OverviewGroupsOptions<NodeData>

/** From here on, a picture of every node is a ball of wool. */
const TOO_MANY_NODES = 2000
/** The smallest graph in which `createOverviewGroups` makes groups. */
const MANY_ENOUGH = 200
/** On the first group, to tell it from the groups of the app. */
export const OVERVIEW_MARK = 'graphora:overview'

// Kept after loading, because a repeated import() finishes a task later.
let kernel: typeof import('./overview-kernel.js') | undefined

export function readOverview<NodeData>(
  overview: boolean | GraphOverviewOptions<NodeData> | undefined
): boolean | GraphOverviewOptions<NodeData> | undefined {
  if (
    overview !== undefined &&
    typeof overview !== 'boolean' &&
    (typeof overview !== 'object' || overview === null)
  )
    throw new TypeError('overview must be a boolean or an object.')
  return overview
}

/** Whether the groups in place are those of the overview. */
export const showsOverview = <NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>
): boolean =>
  state.engine.getViewConfiguration().grouping?.groups[0]?.attributes?.[
    OVERVIEW_MARK
  ] === true

/**
 * Shows the overview when this graph needs one. Returns false when the groups
 * stay as they are.
 */
export async function openOverview<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  signal?: AbortSignal
): Promise<boolean> {
  const { overview, engine, pins } = state
  const isShown = showsOverview(state)
  if (isShown && !state.overviewIsOld) return state.overviewIsLate?.() ?? false
  const { grouping, projection } = engine.getViewConfiguration()
  const isAsked = overview !== undefined
  if (
    overview === false ||
    engine.viewSnapshot().nodes.length <=
      (isAsked ? MANY_ENOUGH : TOO_MANY_NODES) ||
    // The app or a person has arranged this graph already.
    (grouping && !isShown) ||
    projection ||
    (!isAsked && pins.ids.length > 0)
  ) {
    dropOldOverview(state)
    return false
  }
  try {
    kernel ??= await import('./overview-kernel.js')
  } catch {
    // Without the code, for example offline, every node is drawn.
    return false
  }
  return kernel.showOverview(state, signal)
}

/** After this, a graph that is too small for an overview shows its nodes. */
export function dropOldOverview<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>
): void {
  if (!state.overviewIsOld) return
  state.stopOverview?.()
  state.pickGroups?.(null)
}

export function setOverview<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  next: boolean | GraphOverviewOptions<NodeData> | undefined
): void {
  assertActive(state)
  const before = state.overview
  state.overview = readOverview(next)
  // Options written inline are new with every render. They count next time.
  if ((before === false) === (next === false) && (before || !next)) return
  if (next === false) {
    if (showsOverview(state)) state.pickGroups?.(null)
  } else if (!showsOverview(state))
    openOverview(state).catch((error: unknown) => {
      if (!state.destroyed) throw error
    })
}
