import { useMemo, useRef } from 'react'
import { createIncrementalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

/** Warehouses have a real place. Their shops do not need one. */
const warehouses: Record<string, { at: [number, number]; shops: string }> = {
  Hamburg: { at: [-90, -190], shops: 'Altona, Kiel, Lübeck, Bremen' },
  Berlin: { at: [400, -70], shops: 'Mitte, Potsdam, Leipzig, Dresden' },
  Cologne: { at: [-420, 50], shops: 'Bonn, Essen, Aachen, Dortmund' },
  Munich: {
    at: [90, 190],
    shops: 'Augsburg, Ulm, Passau, Salzburg'
  }
}
const names = Object.keys(warehouses)
const graph = {
  nodes: names.flatMap((name) => [
    {
      id: name,
      label: name,
      position: { x: warehouses[name].at[0], y: warehouses[name].at[1] }
    },
    ...warehouses[name].shops
      .split(', ')
      .map((shop) => ({ id: shop, label: shop }))
  ]),
  edges: [
    ...names.flatMap((name) =>
      warehouses[name].shops.split(', ').map((shop) => ({
        id: shop,
        source: name,
        target: shop,
        directed: false
      }))
    ),
    { id: 'north', source: 'Hamburg', target: 'Berlin', directed: false },
    { id: 'west', source: 'Hamburg', target: 'Cologne', directed: false },
    { id: 'south', source: 'Cologne', target: 'Munich', directed: false },
    { id: 'east', source: 'Berlin', target: 'Munich', directed: false }
  ]
}
/** Everything may move except the warehouses. */
const layout = createIncrementalLayout({
  movableNodeKeys: graph.nodes.map(({ id }) => id),
  fixedNodeKeys: names,
  linkDistance: 125,
  collisionRadius: 48,
  stabilityStrength: 0,
  iterations: 200
})
const narrow = window.matchMedia('(max-width: 40rem)').matches
// Keep the names visible when the whole graph is zoomed out.
const rendererFactory = () =>
  new CanvasGraphRenderer({ labels: { minZoom: 0 } })
const fitToView = { padding: 32, extent: 'rendered' } as const

export function DeliveryAreas() {
  const look = useLook()
  const graphRef = useRef<GraphRef>(null)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'shop',
          when: (node: { id: string | number }) => !(node.id in warehouses),
          appearance: {
            node: { ...look.tones.gray, radius: 17 },
            label: { visible: !narrow }
          }
        },
        {
          id: 'warehouse',
          when: (node: { id: string | number }) => node.id in warehouses,
          appearance: {
            node: {
              ...look.tones.violet,
              shape: 'rounded-rect' as const,
              radius: 26
            },
            label: { fontSize: 16 }
          }
        }
      ],
      edges: [
        {
          id: 'between-warehouses',
          when: (edge: { target: string | number }) =>
            edge.target in warehouses,
          appearance: { edge: { strokeDash: [2, 6], opacity: 0.6 } }
        }
      ]
    }),
    [look]
  )

  async function arrangeShops() {
    const engine = graphRef.current?.getEngine()
    if (!engine) return
    const result = await layout.run(engine.viewSnapshot())
    engine.animateLayoutResult(result, { durationMs: 500 })
  }

  return (
    <Graph
      // Start afresh when the page switches between light and dark.
      key={look.mode}
      ref={graphRef}
      className="surface"
      rendererFactory={rendererFactory}
      ariaLabel="Warehouses and the shops they supply"
      graph={graph}
      graphUpdatePolicy="preserve"
      layout={layout}
      fitToViewOnLayout={fitToView}
      theme={look.theme}
      interactionStyles={look.interactionStyles}
      styleRules={styleRules}
      onNodeDragEnd={() => void arrangeShops()}
    />
  )
}
