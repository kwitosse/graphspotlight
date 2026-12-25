import { useMemo, useRef, useState } from 'react'
import { Graph, GraphMinimap, type GraphRef } from '@graphspotlight/react'

const services = [
  { id: 'web', label: 'Web shop', position: { x: 0, y: 0 } },
  { id: 'orders', label: 'Order management', position: { x: 130, y: 0 } },
  { id: 'payments', label: 'Online payments', position: { x: 200, y: 0 } },
  { id: 'stock', label: 'Stock', position: { x: 330, y: 150 } },
  { id: 'mail', label: 'Mail', position: { x: 460, y: 150 } }
]
const calls = [
  { source: 'web', target: 'orders', directed: false },
  { source: 'orders', target: 'payments', directed: false },
  { source: 'payments', target: 'stock', directed: false },
  { source: 'stock', target: 'mail', directed: false }
]

/** New services have no position. Each one is connected to Stock. */
const numbered = (name: string, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${name}-${index + 1}`,
    label: `${name} ${index + 1}`
  }))

export function GrowingShop() {
  const view = useRef<GraphRef>(null)
  const [inside, setInside] = useState(0)
  const [outside, setOutside] = useState(0)
  const [everyLabel, setEveryLabel] = useState(false)

  const { graph, groups } = useMemo(() => {
    const members = numbered('Shop', inside)
    const added = [...members, ...numbered('Other', outside)]
    return {
      graph: {
        nodes: [...services, ...added],
        edges: [
          ...calls,
          ...added.map(({ id }) => ({
            source: 'stock',
            target: id,
            directed: false
          }))
        ]
      },
      groups: [
        {
          id: 'shop',
          label: 'Shop',
          nodeIds: [
            'orders',
            'payments',
            'stock',
            ...members.map(({ id }) => id)
          ]
        }
      ]
    }
  }, [inside, outside])

  return (
    <>
      <div className="catalog-controls">
        <button
          type="button"
          data-primary
          onClick={() => setInside(inside + 1)}
        >
          Add to the shop
        </button>
        <button type="button" onClick={() => setOutside(outside + 1)}>
          Add another service
        </button>
        <button type="button" onClick={() => view.current?.fitToView()}>
          Show all services
        </button>
        <label>
          <input
            type="checkbox"
            checked={everyLabel}
            onChange={(event) => setEveryLabel(event.target.checked)}
          />{' '}
          Show every label
        </label>
      </div>
      <Graph
        ref={view}
        graph={graph}
        groups={groups}
        graphUpdatePolicy="preserve"
        layout={null}
        defaultViewport={{ center: { x: 240, y: 110 }, zoom: 1 }}
        labels={everyLabel ? { mode: 'all' } : undefined}
        ariaLabel="Growing shop"
        style={{ width: '100%', height: 420 }}
      >
        <GraphMinimap label="Service overview" />
      </Graph>
      <p role="status">{graph.nodes.length} services</p>
    </>
  )
}
