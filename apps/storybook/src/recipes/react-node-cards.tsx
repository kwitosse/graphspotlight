import {
  Graph,
  GraphControls,
  type GraphNodeContent,
  type GraphNodeRender,
  type GraphRef
} from '@graphspotlight/react'
import { ForceLayout, HierarchicalLayout } from '@graphspotlight/layouts'
import { useRef, useState } from 'react'

interface Service {
  readonly owner: string
  readonly state: 'healthy' | 'failing'
}

const service = (id: string, label: string, data: Service) => ({
  id,
  label,
  data
})
const graph = {
  nodes: [
    service('web', 'Web shop', { owner: 'Storefront', state: 'healthy' }),
    service('api', 'Gateway', { owner: 'Platform', state: 'healthy' }),
    service('orders', 'Orders', { owner: 'Checkout', state: 'failing' }),
    service('payment', 'Payment', { owner: 'Checkout', state: 'healthy' }),
    service('stock', 'Stock', { owner: 'Warehouse', state: 'healthy' }),
    service('shipping', 'Shipping', { owner: 'Warehouse', state: 'healthy' })
  ],
  edges: [
    { source: 'web', target: 'api' },
    { source: 'api', target: 'orders' },
    { source: 'api', target: 'stock' },
    { source: 'orders', target: 'payment' },
    { source: 'orders', target: 'shipping' }
  ]
}
const groups = [
  { id: 'back', label: 'Back office', nodeIds: ['payment', 'shipping'] }
]

// Keep layouts outside the component: a new object runs the layout again.
const layouts = {
  Layers: new HierarchicalLayout({ direction: 'TB' }),
  Network: new ForceLayout()
}

/** An ordinary component. It can use state, context and your own styles. */
function ServiceCard({
  node: { label, data, selected, hovered },
  watched,
  onWatch
}: {
  node: GraphNodeContent<Service>
  watched: boolean
  onWatch: () => void
}) {
  return (
    <div
      style={{
        width: 170,
        padding: 12,
        borderRadius: 10,
        border: `1px solid ${data?.state === 'failing' ? '#dc2626' : hovered ? '#6366f1' : '#cbd5e1'}`,
        background: selected ? '#eef2ff' : '#ffffff',
        color: '#0f172a',
        font: '13px system-ui, sans-serif'
      }}
    >
      <strong>{label}</strong>
      <div>{data?.owner}</div>
      <button type="button" aria-pressed={watched} onClick={onWatch}>
        {watched ? 'Watching' : 'Watch'}
      </button>
    </div>
  )
}

export function ServiceCards() {
  const view = useRef<GraphRef<Service>>(null)
  const [layout, setLayout] = useState<keyof typeof layouts>('Layers')
  const [watched, setWatched] = useState<readonly string[]>([])
  const [message, setMessage] = useState('Click a card.')

  const renderNode: GraphNodeRender<Service> = (node) => {
    const id = String(node.id)
    const isWatched = watched.includes(id)
    return (
      <ServiceCard
        node={node}
        watched={isWatched}
        onWatch={() =>
          setWatched(
            isWatched ? watched.filter((item) => item !== id) : [...watched, id]
          )
        }
      />
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBlock: 12 }}>
        {(Object.keys(layouts) as (keyof typeof layouts)[]).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === layout}
            onClick={() => setLayout(name)}
          >
            {name}
          </button>
        ))}
        <button
          type="button"
          // Opens the closed group first when the service is inside.
          onClick={() =>
            view.current?.centerOnNode('shipping', { reveal: true })
          }
        >
          Find Shipping
        </button>
      </div>
      <Graph
        ref={view}
        ariaLabel="Services as cards"
        graph={graph}
        renderNode={renderNode}
        layout={layouts[layout]}
        // Cards glide to their new places.
        layoutOptions={{ animate: true }}
        groups={groups}
        // A click on the box closes the group, a click on its node opens it.
        collapseOnClick
        onNodeClick={({ nodeId }) => setMessage(`Clicked ${nodeId}.`)}
        style={{ height: 460 }}
      >
        <GraphControls />
      </Graph>
      <p role="status">{message}</p>
    </div>
  )
}
