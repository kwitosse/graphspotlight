import { inject, InjectionToken, signal, type Signal } from '@angular/core'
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

export const GRAPH_ENGINE = new InjectionToken<Signal<GraphEngine | null>>(
  'graphspotlight-engine'
)

/**
 * The engine of the surrounding `graphspotlight-graph`, for your own
 * components inside it. Call it in a field or constructor. The signal is null
 * until the graph is mounted, and outside a graph.
 *
 * @experimental
 */
export function injectGraphEngine(): Signal<GraphEngine | null> {
  return (
    inject(GRAPH_ENGINE, { optional: true }) ??
    signal<GraphEngine | null>(null).asReadonly()
  )
}
