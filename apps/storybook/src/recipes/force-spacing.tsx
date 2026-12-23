import {
  createForceLayout,
  type ForceLayoutSpacing
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const services = ['Orders', 'Catalog', 'Accounts', 'Search', 'Payments']
const graph = {
  nodes: ['Gateway', ...services].map((label) => ({ id: label, label })),
  edges: services.map((target) => ({
    id: `Gateway-${target}`,
    source: 'Gateway',
    target
  }))
}

// Keep layouts outside the component, so that a render does not replace them.
const layouts = {
  compact: createForceLayout(),
  labels: createForceLayout({ spacing: 'labels' })
}

export function SpacedServices({
  spacing,
  onArranged
}: {
  readonly spacing: ForceLayoutSpacing
  readonly onArranged: (closest: number) => void
}) {
  return (
    <Graph
      graph={graph}
      layout={layouts[spacing]}
      fitToViewOnLayout={{ padding: 24, extent: 'rendered', maxZoom: 1 }}
      ariaLabel="Services around a gateway"
      style={{ width: '100%', height: 360 }}
      onReady={(view) => {
        const engine = view.getEngine()!
        engine.onLifecycle('layout:completed', () => {
          const points = engine
            .snapshot()
            .nodes.flatMap(({ position }) => position ?? [])
          onArranged(
            Math.min(
              ...points.flatMap((a, index) =>
                points
                  .slice(index + 1)
                  .map((b) => Math.hypot(a.x - b.x, a.y - b.y))
              )
            )
          )
        })
      }}
    />
  )
}
