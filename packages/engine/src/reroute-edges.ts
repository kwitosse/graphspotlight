import type { GraphNode } from '@graphspotlight/core'
import type {
  LayoutGeometrySnapshot,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import { resolveObstacleRouterOptions } from '@graphspotlight/layouts/runtime'

import { assertActive } from './engine-lifecycle-events.js'
import type { EngineState } from './engine-state.js'
import type { GraphLayoutArtifacts } from './layout-artifacts.js'
import type { GraphViewSnapshot } from './view.js'

/** The picture for which a layout made its routes. */
export interface RoutedPicture {
  readonly nodes: readonly GraphNode[]
  readonly geometry: LayoutGeometrySnapshot | null
}

/** The routes for each arrangement since the last layout, so for undo too. */
export interface RerouteHistory {
  /** Knows the pictures before this one. */
  before: RerouteHistory | null
  /** Undefined when nobody has routed the edges for these places. */
  find(
    view: Pick<GraphViewSnapshot<unknown, unknown>, 'nodes'>
  ): GraphLayoutArtifacts | undefined
}

// Kept after loading, so that later moves need not wait for it.
let kernel: typeof import('./reroute-edges-kernel.js') | undefined

const loadKernel = async () =>
  (kernel ??= await import('./reroute-edges-kernel.js'))

/** Loads the code that keeps bends. A failure shows at the first move. */
export const loadRerouting = () => loadKernel().catch(() => {})

/** Turns `rerouteOnDrag` on or off. Rejects invalid router options. */
export function setRerouteOnDrag<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: boolean | ObstacleRouterOptions
): void {
  assertActive(runtime)
  if (typeof options !== 'boolean' && (!options || typeof options !== 'object'))
    throw new TypeError('rerouteOnDrag must be boolean or router options.')
  runtime.rerouteOnDrag = options
    ? resolveObstacleRouterOptions(options === true ? {} : options)
    : null
  // Ready for the first drag, whose edges would lose their bends otherwise.
  if (options) void loadRerouting()
  if (options && runtime.layoutArtifacts.edgeRoutes !== null)
    runtime.keepsUnmovedRoutes = true
}

/** Routes the edges again after a person has moved nodes. */
export async function rerouteMovedEdges<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): Promise<void> {
  if (
    runtime.rerouteOnDrag === null ||
    runtime.layoutArtifacts.edgeRoutes === null ||
    runtime.simulation !== null
  )
    return
  const { holdRoutes, rerouteMovedEdges } = kernel ?? (await loadKernel())
  if (runtime.destroyed) return
  holdRoutes(runtime)
  await rerouteMovedEdges(runtime)
}
