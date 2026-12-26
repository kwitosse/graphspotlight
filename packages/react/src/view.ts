import * as React from 'react'
import type { GraphEngine } from '@graphspotlight/engine'
import type { MinimapLayerRegistrar } from '@graphspotlight/layer-minimap'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphRef } from './index.js'

/** What the package's own components need beyond the public view. */
export interface GraphViewInternals {
  /** Null when a custom renderer does not support layers. */
  readonly layers: MinimapLayerRegistrar | null
  onViewportChange(viewport: ViewportState): void
  reportMissingLayers(feature: string): void
  onError(error: unknown): void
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

/** Without `onError`, the message goes to the console and the graph stays. */
export function reportMissingLayers(
  feature: string,
  onError: ((error: unknown) => void) | undefined
): void {
  const error = new Error(
    `${feature} needs the Canvas renderer. This renderer has no layers.`
  )
  if (onError) onError(error)
  else console.warn(error.message)
}

/**
 * React runs the effects of children first when it shows a hidden `Activity`
 * again. They then still hold the engine that `Graph` destroyed on hiding.
 */
export function isEngineDestroyed<N, E>(engine: GraphEngine<N, E>): boolean {
  try {
    engine.getViewport()
    return false
  } catch {
    return true
  }
}
