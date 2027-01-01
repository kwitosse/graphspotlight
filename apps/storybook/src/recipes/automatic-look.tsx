import type { RawEdge, RawNode } from '@graphspotlight/core'
import { Graph, GraphControls } from '@graphspotlight/react'
import { useMemo, useState } from 'react'

// The parts of an invented web shop. Each part only says what it is.
const parts: Readonly<Record<string, readonly string[]>> = {
  service: ['Shop', 'Orders', 'Payments', 'Search', 'Mail', 'Reviews'],
  database: ['Order data', 'Customers', 'Products'],
  queue: ['New orders', 'Sent mail'],
  partner: ['Bank', 'Parcel service', 'Card company']
}
const links = `Shop > Orders, Shop > Payments, Shop > Search, Shop > Reviews,
  Shop > Customers, Shop > Products, Shop > Mail, Orders > Order data,
  Orders > New orders, Orders > Parcel service, Payments > Bank,
  Payments > Card company, Search > Products, Mail > Sent mail,
  Reviews > Customers, New orders > Mail`

const nodes: readonly RawNode[] = Object.entries(parts).flatMap(
  ([type, names]) => names.map((name) => ({ id: name, label: name, type }))
)
const edges: readonly RawEdge[] = links.split(',').map((link) => {
  const [source, target] = link.split('>')
  return { source: source!.trim(), target: target!.trim() }
})

/** No style and no layout: types have colors, and the busiest part is larger. */
export function WebShop() {
  const [alarm, setAlarm] = useState(false)
  const [parts, setParts] = useState(0)
  const [isNarrow, setNarrow] = useState(false)
  const graph = useMemo(() => {
    const added = Array.from(
      { length: parts },
      (_, index) => `Helper ${index + 1}`
    )
    return {
      nodes: [
        ...nodes.map((node) =>
          alarm && node.id === 'Payments'
            ? { ...node, color: '#dc2626', size: 64 }
            : node
        ),
        ...added.map((id): RawNode => ({ id, label: id, type: 'service' }))
      ],
      edges: [
        ...edges.map((edge) =>
          alarm && edge.source === 'Payments'
            ? { ...edge, color: '#dc2626' }
            : edge
        ),
        ...added.map((id) => ({ source: 'Shop', target: id }))
      ]
    }
  }, [alarm, parts])
  return (
    <>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={alarm}
            onChange={(event) => setAlarm(event.target.checked)}
          />{' '}
          Payments are down
        </label>
        <label>
          <input
            type="checkbox"
            checked={isNarrow}
            onChange={(event) => setNarrow(event.target.checked)}
          />{' '}
          Narrow
        </label>
        <button type="button" onClick={() => setParts((count) => count + 1)}>
          Add a helper
        </button>
      </div>
      <div style={{ width: isNarrow ? 320 : '100%', height: 480 }}>
        <Graph
          graph={graph}
          ariaLabel="Parts of a web shop"
          style={{ width: '100%', height: '100%' }}
        >
          <GraphControls />
        </Graph>
      </div>
    </>
  )
}
