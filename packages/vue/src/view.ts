import { inject, type InjectionKey } from 'vue'
import type { GraphItemSelection } from '@graphspotlight/engine'
import type { GraphLayerRegistrar } from '@graphspotlight/engine/internal'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphExpose } from './graph.js'

/** What the package's own components need beyond the public view. */
export interface GraphHost {
  /** Null when a custom renderer does not support layers. */
  readonly layers: GraphLayerRegistrar | null
  onViewportChange(viewport: ViewportState): void
  /** Applies a selection, or only proposes it to an app that owns it. */
  onSelectionChange(selection: GraphItemSelection): void
  onError(error: unknown): void
}

/** By engine, so a view that the app passes on works like the inner one. */
export const graphHosts = new WeakMap<object, GraphHost>()

export const graphViewKey: InjectionKey<GraphExpose> = Symbol(
  'graphspotlight-view'
)

/**
 * The view of the surrounding `Graph`, for your own components in its slot. It
 * is the same handle that a template ref gives. Its `engine` is reactive and
 * null until the graph is mounted. Returns null outside `Graph`.
 *
 * @experimental
 */
export function useGraphView<N = unknown, E = unknown>(): GraphExpose<
  N,
  E
> | null {
  return inject(graphViewKey, null) as GraphExpose<N, E> | null
}
