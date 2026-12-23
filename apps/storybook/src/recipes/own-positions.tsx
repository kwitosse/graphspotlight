import { Graph } from '@graphspotlight/react'

export type FirstView = 'automatic' | 'always' | 'never'

// Saved positions can be anywhere, here far from the origin.
const graph = {
  nodes: [
    { id: 'Gateway', x: 4000, y: 2600 },
    { id: 'Orders', x: 4150, y: 2520 },
    { id: 'Catalog', x: 4150, y: 2680 },
    { id: 'Database', x: 4300, y: 2600 }
  ].map(({ id, ...position }) => ({ id, label: id, position })),
  edges: [
    ['Gateway', 'Orders'],
    ['Gateway', 'Catalog'],
    ['Orders', 'Database'],
    ['Catalog', 'Database']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!
  }))
}

export function SavedServices({
  firstView,
  onShown
}: {
  readonly firstView: FirstView
  readonly onShown: (visible: number) => void
}) {
  return (
    <Graph
      key={firstView}
      graph={graph}
      // Keep the saved positions, also if a node has none.
      layout={null}
      // undefined: only move the camera if no node would be visible.
      fitToViewOnLayout={
        firstView === 'automatic'
          ? undefined
          : firstView === 'always' && { padding: 24, extent: 'rendered' }
      }
      ariaLabel="Saved services"
      style={{ width: '100%', height: 360 }}
      onReady={(view) => {
        const engine = view.getEngine()!
        const { center, zoom, width, height } = engine.getViewport()
        onShown(
          engine
            .snapshot()
            .nodes.filter(
              ({ position }) =>
                position &&
                Math.abs(position.x - center.x) * zoom < width / 2 &&
                Math.abs(position.y - center.y) * zoom < height / 2
            ).length
        )
      }}
    />
  )
}
