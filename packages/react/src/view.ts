import * as React from 'react'
import type { MinimapLayerRegistrar } from '@graphspotlight/layer-minimap'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphRef } from './index.js'

/** What the package's own components need beyond the public view. */
export interface GraphViewInternals {
  /** Null when a custom renderer does not support layers. */
  readonly layers: MinimapLayerRegistrar | null
  onViewportChange(viewport: ViewportState): void
}

export const graphViewInternals = new WeakMap<object, GraphViewInternals>()

export const GraphViewContext = React.createContext<GraphRef | null>(null)

/**
 * The view of the surrounding `Graph`, for your own controls inside it. Null
 * until the graph is mounted. It changes when the graph gets a new engine.
 */
export function useGraphView<
  NodeData = unknown,
  EdgeData = unknown
>(): GraphRef<NodeData, EdgeData> | null {
  return React.useContext(GraphViewContext) as GraphRef<
    NodeData,
    EdgeData
  > | null
}
