import type { GraphLayout } from '@graphspotlight/layouts'

import type {
  GraphEngineLayoutHandle,
  GraphEngineScopedLayoutOptions
} from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'
import type { EngineState } from './engine-state.js'

// The rendered fit needs room for this padding on both sides.
const FIT_PADDING = 24

// Kept after loading, because a repeated import() finishes a task later. A host
// that rebuilds its engine on every render would then restart without end.
let kernel: typeof import('./initial-layout-kernel.js') | undefined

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
  const layout: GraphLayout<NodeData, EdgeData> = {
    name: 'force',
    async run(input, context) {
      kernel ??= await import('./initial-layout-kernel.js')
      return kernel
        .createInitialForceLayout<NodeData, EdgeData>()
        .run(input, context)
    }
  }
  const job = engine.startLayout(layout, {
    ...options,
    fitToView:
      options.fitToView ??
      (fits && { padding: FIT_PADDING, extent: 'rendered', maxZoom: 1.25 })
  })
  const reveal = concealGraph(engine['state'])
  void job.finished.then(reveal, reveal)
  return job
}

/**
 * Hides the drawing while the layout loads, because every node still sits at
 * the origin. Elements the application added to the host stay visible.
 */
function concealGraph<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): () => void {
  const host = runtime.mountOwner?.container
  const drawing = Array.from(host?.children ?? []).filter(
    (child): child is HTMLElement =>
      child.tagName === 'CANVAS' || child.hasAttribute('data-graphora-renderer')
  )
  const owner = (runtime.concealment = {})
  for (const element of drawing) element.style.visibility = 'hidden'
  return () => {
    // A newer initial layout keeps the drawing hidden until it settles.
    if (runtime.concealment !== owner) return
    runtime.concealment = null
    for (const element of drawing) element.style.visibility = ''
  }
}
