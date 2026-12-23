import { Graph } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/renderer'

export type Placement = 'automatic' | 'layout' | 'none'

const services = ['Gateway', 'Orders', 'Catalog', 'Payments', 'Database']

// No node has a position. Cards carry their width and height.
const graph = {
  nodes: services.map((label) => ({
    id: label,
    label,
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 110, height: 44 } }
  })),
  edges: [
    ['Gateway', 'Orders'],
    ['Gateway', 'Catalog'],
    ['Orders', 'Payments'],
    ['Orders', 'Database'],
    ['Catalog', 'Database']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}
// Keep these outside the component. New objects rebuild the view.
const layout = createHierarchicalLayout()
const theme = { label: { fill: '#152440' }, node: { fill: '#dbe5ff' } }
const fit = { padding: 24, extent: 'rendered', maxZoom: 1.25 } as const

export function PlacedGraph({
  placement,
  onPlaced
}: {
  readonly placement: Placement
  readonly onPlaced: (places: number) => void
}) {
  return (
    <Graph
      key={placement}
      graph={graph}
      // undefined: arrange once. null: leave placement to the application.
      layout={
        placement === 'layout'
          ? layout
          : placement === 'none'
            ? null
            : undefined
      }
      layoutOptions={{ measureNodes: { padding: 12 } }}
      fitToViewOnLayout={fit}
      theme={theme}
      ariaLabel="Service dependencies"
      style={{ width: '100%', height: 360 }}
      onReady={(view) => {
        const engine = view.getEngine()!
        const report = () =>
          onPlaced(
            new Set(
              engine
                .snapshot()
                .nodes.map(({ position }) => JSON.stringify(position))
            ).size
          )
        report()
        engine.onAny(report)
      }}
    />
  )
}
