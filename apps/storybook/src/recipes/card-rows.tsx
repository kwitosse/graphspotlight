import {
  Graph,
  GraphRow,
  type GraphRowPath,
  type GraphRowProps,
  type GraphRowTarget
} from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { useState } from 'react'

interface Table {
  readonly fields: readonly string[]
}

const table = (id: string, ...fields: string[]) => ({
  id,
  label: id,
  data: { fields }
})
/** An edge names the rows that it connects in its attributes. */
const link = (from: string, to: string) => {
  const [source, sourceRow] = from.split('.')
  const [target, targetRow] = to.split('.')
  return {
    id: `${from} → ${to}`,
    source,
    target,
    attributes: { sourceRow, targetRow }
  }
}
const graph = {
  nodes: [
    table('raw_orders', 'id', 'customer', 'net', 'tax', 'note'),
    table('raw_customers', 'id', 'name', 'country'),
    table('orders', 'order_id', 'customer_id', 'total'),
    table('customers', 'customer_id', 'country'),
    table('revenue', 'country', 'total')
  ],
  edges: [
    link('raw_orders.id', 'orders.order_id'),
    link('raw_orders.customer', 'orders.customer_id'),
    link('raw_orders.net', 'orders.total'),
    link('raw_orders.tax', 'orders.total'),
    link('raw_customers.id', 'customers.customer_id'),
    link('raw_customers.country', 'customers.country'),
    link('customers.country', 'revenue.country'),
    link('orders.total', 'revenue.total')
  ]
}
// Keep the layout outside the component: a new object runs it again.
const layout = createHierarchicalLayout<Table>({
  direction: 'LR',
  edgeRouting: 'orthogonal',
  rankSpacing: 90
})
const theme = { edge: { cornerRadius: 8 } }

const css = `
.table { width: 170px; border: 1px solid #cbd5e1; border-radius: 8px;
  overflow: hidden; background: #fff; color: #0f172a; font: 13px system-ui }
.table header { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px;
  background: #f1f5f9; font-weight: 600 }
.table .field { padding: 5px 10px }
.table .field[role=button] { cursor: pointer }
.table .field[role=button]:hover, .table .field[data-on-path] { background: #e0e7ff }
.table .field[data-selected] { font-weight: 700 }
`

const linked = new Set(
  graph.edges.flatMap(({ source, target, attributes }) => [
    `${source}.${attributes.sourceRow}`,
    `${target}.${attributes.targetRow}`
  ])
)

/** Takes everything that a `div` takes. */
const Field = ({ children, ...props }: GraphRowProps) => (
  <GraphRow className="field" {...props}>
    {children}
  </GraphRow>
)

export function ColumnLineage() {
  const [closed, setClosed] = useState<readonly string[]>([])
  const [row, setRow] = useState<GraphRowTarget | null>(null)
  const [path, setPath] = useState<GraphRowPath | null>(null)
  return (
    <div>
      <style>{css}</style>
      <Graph
        ariaLabel="Columns and where they come from"
        graph={graph}
        layout={layout}
        theme={theme}
        renderNode={({ id, data }) => {
          const name = String(id)
          const isClosed = closed.includes(name)
          return (
            <div className="table">
              <header>
                {name}
                {/* The lines of a closed table end at its border. */}
                <button
                  type="button"
                  aria-expanded={!isClosed}
                  aria-label={`Columns of ${name}`}
                  onClick={() =>
                    setClosed(
                      isClosed
                        ? closed.filter((item) => item !== name)
                        : [...closed, name]
                    )
                  }
                >
                  {isClosed ? '+' : '−'}
                </button>
              </header>
              {!isClosed &&
                data?.fields.map((field) => (
                  // A column without lines has no path to show.
                  <Field
                    key={field}
                    id={field}
                    selectable={linked.has(`${name}.${field}`)}
                  >
                    {field}
                  </Field>
                ))}
            </div>
          )
        }}
        selectedRow={row}
        onSelectedRowChange={(next, nextPath) => {
          setRow(next)
          setPath(nextPath)
        }}
        style={{ height: 460 }}
      />
      <p role="status">
        {path
          ? `${path.rows
              .map(({ nodeId, rowId }) => `${nodeId}.${rowId}`)
              .join(
                ', '
              )}. Tables: ${path.nodeIds.length}. Lines: ${path.edgeIds.length}.`
          : 'Click a column.'}
      </p>
    </div>
  )
}
