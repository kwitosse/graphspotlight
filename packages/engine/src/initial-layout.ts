import { createForceLayout } from '@graphspotlight/layouts'

import type {
  GraphEngineLayoutHandle,
  GraphEngineScopedLayoutOptions
} from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'

// Spacing leaves room for default node bodies and their labels.
const INITIAL_LAYOUT_OPTIONS = {
  chargeStrength: -320,
  collisionRadius: 34,
  linkDistance: 90
} as const

// The rendered fit needs room for this padding on both sides.
const FIT_PADDING = 24

/**
 * Starts a deterministic force layout when nothing has placed the nodes yet.
 * Without positions, every node is drawn at the origin and the graph looks
 * like a single node.
 *
 * Returns `undefined` when any node has a position, when the graph has fewer
 * than two nodes, or when a layout or simulation is already running. The
 * result is framed unless `fitToView` is set or the host is too small. The
 * framework bindings use this when the application supplies no layout.
 *
 * With `rearrange`, it also starts when some nodes are already placed, for
 * example after a filter revealed more of them. Placed nodes are its starting
 * point and can move.
 */
export function startInitialLayout<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  {
    rearrange = false,
    ...options
  }: GraphEngineScopedLayoutOptions & { readonly rearrange?: boolean } = {}
): GraphEngineLayoutHandle | undefined {
  const { nodes } = engine.snapshot()
  if (
    nodes.length < 2 ||
    (!rearrange && nodes.some((node) => node.position !== null))
  )
    return undefined
  const { activeLayouts, simulation } = engine.getDiagnostics().runtime
  if (activeLayouts > 0 || simulation !== null) return undefined
  const { width, height } = engine.getViewport()
  const fits = Math.min(width, height) > 2 * FIT_PADDING
  return engine.startLayout(
    createForceLayout<NodeData, EdgeData>(INITIAL_LAYOUT_OPTIONS),
    {
      ...options,
      fitToView:
        options.fitToView ??
        (fits && { padding: FIT_PADDING, extent: 'rendered', maxZoom: 1.25 })
    }
  )
}
