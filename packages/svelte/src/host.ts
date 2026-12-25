import { getContext, setContext } from 'svelte'
import type { GraphEngine, GraphItemSelection } from '@graphspotlight/engine'
import type { GraphLayerRegistrar } from '@graphspotlight/engine/internal'
import type { ViewportState } from '@graphspotlight/renderer'

/** What the package's own components need beyond the engine. */
export interface GraphHost {
  readonly layers: GraphLayerRegistrar | null
  onViewportChange(viewport: ViewportState): void
  /** Applies a selection, or only proposes it to an app that owns it. */
  onSelectionChange(selection: GraphItemSelection): void
  onError(error: unknown): void
}

export const graphHosts = new WeakMap<GraphEngine, GraphHost>()

/**
 * `current` is reactive. It is null until the graph is mounted.
 *
 * @experimental
 */
export interface GraphEngineContext {
  readonly current: GraphEngine | null
}

const key = Symbol('graphspotlight-engine')

export function setGraphEngine(context: GraphEngineContext): void {
  setContext(key, context)
}

/**
 * The engine of the surrounding `Graph`, for your own components inside it.
 * Call it while the component initializes. Outside `Graph`, `current` is null.
 *
 * @experimental
 */
export function getGraphEngine(): GraphEngineContext {
  return getContext<GraphEngineContext | undefined>(key) ?? { current: null }
}
