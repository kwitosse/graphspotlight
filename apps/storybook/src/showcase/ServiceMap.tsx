import { useMemo, useState } from 'react'
import { Graph, type GraphId } from '@graphspotlight/react'
import type { CanvasNodeVisual } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

// Every service: name, kind, icon and place on the map.
const services = [
  ['Website', 'front', 'screen', -420, -60],
  ['Mobile app', 'front', 'phone', -420, 60],
  ['Gateway', 'shop', 'branch', -210, 0],
  ['Accounts', 'shop', 'person', 0, -135],
  ['Catalog', 'shop', 'list', 0, -45],
  ['Cart', 'shop', 'cart', 0, 45],
  ['Checkout', 'shop', 'check', 0, 135],
  ['User data', 'data', 'disk', 210, -180],
  ['Email', 'shop', 'mail', 210, -90],
  ['Products', 'data', 'disk', 210, 0],
  ['Payments', 'shop', 'card', 210, 90],
  ['Orders', 'data', 'disk', 210, 180],
  ['Backup', 'partner', 'shield', 420, -180],
  ['Mail service', 'partner', 'cloud', 420, -90],
  ['Bank', 'partner', 'bank', 420, 25],
  ['Fraud check', 'partner', 'search', 420, 110],
  ['Parcel service', 'partner', 'truck', 420, 195]
] as const
const calls = `Website > Gateway, Mobile app > Gateway, Gateway > Accounts,
  Gateway > Catalog, Gateway > Cart, Gateway > Checkout, Accounts > User data,
  Accounts > Email, User data > Backup, Email > Mail service,
  Catalog > Products, Cart > Products, Checkout > Payments, Checkout > Orders,
  Payments > Bank, Payments > Fraud check, Orders > Parcel service`
const kinds: Record<string, [string, Tone]> = {
  front: ['What customers see', 'violet'],
  shop: ['Our services', 'blue'],
  data: ['Databases', 'teal'],
  partner: ['Partners', 'amber']
}

const edges = calls.split(',').map((call) => {
  const [source, target] = call.trim().split(' > ')
  return { id: call.trim(), source: source!, target: target! }
})
// A narrow screen shows the same map from top to bottom.
const createMap = (narrow: boolean) => ({
  nodes: services.map(([label, kind, icon, x, y]) => ({
    id: label,
    label,
    data: { kind, icon },
    position: narrow ? { x: y, y: x * 0.6 } : { x, y }
  })),
  edges
})

/** All services that stop working when this one does. */
function dependentsOf(id: GraphId): GraphId[] {
  const found = new Set([id])
  for (const service of found)
    for (const { source, target } of edges)
      if (target === service) found.add(source)
  return [...found]
}

const paths: Record<string, string> = {
  screen: 'M-8-6H8V4H-8ZM-3 8H3M0 4V8',
  phone: 'M-5-9H5V9H-5ZM-1 6H1',
  branch: 'M-8 0H-2L4-6H8M-2 0L4 6H8M-2 0H8',
  person: 'M-3.5-4a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M-7 8C-7 0 7 0 7 8Z',
  list: 'M-6-8H6V8H-6ZM-3-4H3M-3 0H3M-3 4H1',
  cart: 'M-9-7H-6L-3 3H5L8-4H-5M-2 7h.1M4 7h.1',
  check: 'M-8 0L-3 6L8-6',
  search: 'M-7-1a6 6 0 1 0 12 0a6 6 0 1 0-12 0M3 4L8 9',
  card: 'M-9-6H9V6H-9ZM-9-2H9M-5 3H-1',
  disk: 'M-7-6a7 3 0 1 0 14 0a7 3 0 1 0-14 0V6a7 3 0 0 0 14 0V-6M-7 0a7 3 0 0 0 14 0',
  bank: 'M-8-3L0-8L8-3ZM-5 0V5M0 0V5M5 0V5M-8 8H8',
  shield: 'M0-9L7-6V0C7 5 3 8 0 9C-3 8-7 5-7 0V-6Z',
  truck: 'M-9-6H2V5H-9ZM2-2H6L9 1V5H2M-5 7h.1M5 7h.1',
  cloud: 'M-5 6A4 4 0 0 1-5-2A5 5 0 0 1 4-4A5 5 0 0 1 5 6Z',
  mail: 'M-8-6H8V6H-8ZM-8-6L0 1L8-6'
}
type Service = { kind: string; icon: string }
const iconNode: CanvasNodeVisual<Service> = {
  bounds: ({ radius: r }) => ({ minX: -r, minY: -r, maxX: r, maxY: r }),
  hitTest: ({ x, y }, { node }) => Math.hypot(x, y) <= node.radius,
  draw(context, { node, snapshot }) {
    context.beginPath()
    context.arc(0, 0, node.radius - 2, 0, Math.PI * 2)
    context.fillStyle = node.style.fill
    context.fill()
    context.strokeStyle = node.style.stroke
    context.lineWidth = node.style.strokeWidth / snapshot.viewport.zoom
    context.stroke()
    context.lineWidth = 1.8
    context.lineJoin = context.lineCap = 'round'
    context.stroke(new Path2D(paths[node.data!.icon]))
  }
}
const visuals = { node: () => iconNode }

export function ServiceMap() {
  const look = useLook()
  const [narrow] = useState(() => matchMedia('(max-width: 42rem)').matches)
  const [selected, setSelected] = useState<GraphId>('')
  const [query, setQuery] = useState('')
  const graph = useMemo(() => createMap(narrow), [narrow])
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(kinds).map(([kind, [, tone]]) => ({
        id: kind,
        when: (node: { data?: { kind: string } }) => node.data?.kind === kind,
        appearance: {
          node: { ...look.tones[tone], radius: 26 },
          label: { fontSize: narrow ? 11 : 14 }
        }
      }))
    }),
    [look, narrow]
  )
  const selection = useMemo(
    () => ({ selectedNodeIds: selected ? [selected] : [] }),
    [selected]
  )
  const highlight = useMemo(() => {
    const nodes = selected ? dependentsOf(selected) : []
    return {
      highlightedNodeIds: nodes,
      highlightedEdgeIds: edges
        .filter(({ target }) => nodes.includes(target))
        .map(({ id }) => id)
    }
  }, [selected])
  const wanted = query.trim().toLowerCase()
  const matches = services
    .map(([name]) => name)
    .filter((name) => wanted && name.toLowerCase().includes(wanted))
  const affected = highlight.highlightedNodeIds.slice(1)

  return (
    <section
      className="example-stage"
      aria-label="Service dependency playground"
    >
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault()
          if (matches[0]) setSelected(matches[0])
        }}
      >
        <input
          type="search"
          aria-label="Find a service"
          placeholder="Find a service, such as Payments"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {matches.slice(0, 3).map((name) => (
          <button key={name} type="button" onClick={() => setSelected(name)}>
            {name}
          </button>
        ))}
        <ul className="legend end">
          {Object.values(kinds).map(([label, tone]) => (
            <li key={label}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {label}
            </li>
          ))}
        </ul>
      </form>
      <Graph
        className="surface"
        ariaLabel="Interactive service graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        visuals={visuals}
        highlight={highlight}
        selection={selection}
        onSelectionChange={({ selectedNodeIds }) =>
          setSelected(selectedNodeIds[0] ?? '')
        }
        fitToViewOnLayout={{ padding: narrow ? 14 : 28, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {!selected && wanted && !matches.length ? (
          'No matching services'
        ) : !selected ? (
          'Click a service to see what stops working without it.'
        ) : (
          <>
            <strong>{selected} selected</strong>{' '}
            {affected.length
              ? 'Without it, these stop too: ' + affected.join(', ') + '.'
              : 'Nothing else depends on it.'}
          </>
        )}
      </p>
    </section>
  )
}
