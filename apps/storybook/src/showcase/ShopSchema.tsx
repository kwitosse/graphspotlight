import { useMemo, useState } from 'react'
import {
  createHierarchicalLayout,
  createOrthogonalLayout
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

const areas: Record<string, { tone: Tone; tables: string[] }> = {
  Customers: {
    tone: 'blue',
    tables: ['customers', 'addresses', 'countries', 'logins', 'reviews']
  },
  Orders: {
    tone: 'violet',
    tables: ['orders', 'order_lines', 'payments', 'discounts', 'refunds']
  },
  Catalog: {
    tone: 'teal',
    tables: ['products', 'variants', 'brands', 'categories', 'photos']
  },
  Shipping: {
    tone: 'amber',
    tables: ['parcels', 'carriers', 'warehouses', 'stock', 'suppliers']
  }
}
/** Each table and the tables it points to. */
const references: Record<string, string[]> = {
  addresses: ['customers', 'countries'],
  logins: ['customers'],
  reviews: ['customers', 'products'],
  orders: ['customers', 'addresses', 'discounts'],
  order_lines: ['orders', 'variants'],
  payments: ['orders'],
  refunds: ['payments', 'order_lines'],
  products: ['brands', 'categories'],
  variants: ['products'],
  photos: ['variants'],
  parcels: ['orders', 'carriers', 'warehouses'],
  warehouses: ['countries'],
  stock: ['warehouses', 'variants', 'suppliers']
}
const graph = {
  nodes: Object.values(areas).flatMap(({ tone, tables }) =>
    tables.map((name) => card(name, { tone }))
  ),
  edges: Object.entries(references).flatMap(([source, targets]) =>
    targets.map((target) => ({ id: `${source} to ${target}`, source, target }))
  )
}
const groups = Object.entries(areas).map(([label, { tables }]) => ({
  id: label,
  label,
  nodeIds: tables
}))
const layouts = {
  free: createOrthogonalLayout({ nodeGap: 36 }),
  layers: createHierarchicalLayout({ edgeRouting: 'orthogonal' })
}
const words = {
  free: 'Linked tables stand side by side, in any direction.',
  layers: 'Every table stands above the tables it points to.'
}
const rendererFactory = cardRenderer<{ tone: Tone }>()

export function ShopSchema() {
  const look = useLook()
  const [layout, setLayout] = useState<keyof typeof layouts>('free')
  const [grouped, setGrouped] = useState(false)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'area',
          appearance: ({ data }: { data?: { tone: Tone } }) =>
            cardStyle(look.tones[data!.tone])
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Layout"
          options={[
            { value: 'free', label: 'Any direction' },
            { value: 'layers', label: 'In layers' }
          ]}
          value={layout}
          onChange={setLayout}
        />
        <label>
          <input
            type="checkbox"
            checked={grouped}
            onChange={(event) => setGrouped(event.target.checked)}
          />
          Group by area
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Tables of a shop database"
        graph={graph}
        groups={grouped ? groups : []}
        layout={layouts[layout]}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {words[layout]}
      </p>
    </>
  )
}
