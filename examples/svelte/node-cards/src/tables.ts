import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphRow,
  type GraphNodeContent,
  type GraphProps,
  type GraphRowPath,
  type GraphRowProps
} from '@graphspotlight/svelte'

export { Graph, GraphRow }

export interface Table {
  readonly columns: readonly string[]
}

const table = (id: string, ...columns: string[]) => ({
  id,
  label: id,
  data: { columns }
})
/** An edge names the rows that it connects in its attributes. */
const link = (from: string, to: string) => {
  const [source, sourceRow] = from.split('.')
  const [target, targetRow] = to.split('.')
  return {
    id: `${from} to ${to}`,
    source,
    target,
    attributes: { sourceRow, targetRow }
  }
}
export const graph = {
  nodes: [
    table('raw_orders', 'id', 'customer', 'net', 'tax'),
    table('raw_customers', 'id', 'country'),
    table('orders', 'customer_id', 'total'),
    table('customers', 'customer_id', 'country'),
    table('revenue', 'country', 'total')
  ],
  edges: [
    link('raw_orders.customer', 'orders.customer_id'),
    link('raw_orders.net', 'orders.total'),
    link('raw_orders.tax', 'orders.total'),
    link('raw_customers.id', 'customers.customer_id'),
    link('raw_customers.country', 'customers.country'),
    link('customers.country', 'revenue.country'),
    link('orders.total', 'revenue.total')
  ]
}
/** A column without lines has no path to show. */
const linked = new Set(
  graph.edges.flatMap(({ source, target, attributes }) => [
    `${source}.${attributes.sourceRow}`,
    `${target}.${attributes.targetRow}`
  ])
)
// Keep the layout outside the component. A new object runs it again.
export const layout = createHierarchicalLayout<Table>({
  direction: 'LR',
  edgeRouting: 'orthogonal',
  rankSpacing: 90
})
export const inWords = (path: GraphRowPath | null) =>
  path
    ? path.rows.map(({ nodeId, rowId }) => `${nodeId}.${rowId}`).join(', ')
    : 'None'

/** What the `node` snippet receives. */
export type TableNode = GraphNodeContent<Table>
/** The content of a row, to pass it on from a component of your own. */
export type ColumnContent = GraphRowProps['children']
/** The `node` snippet itself, to pass it on from a component of your own. */
export type TableSnippet = NonNullable<GraphProps['node']>
export type SelectedRow = GraphProps['selectedRow']

export const columnRow = (
  table: string,
  id: string
): Omit<GraphRowProps, 'children'> => ({
  id,
  class: 'column',
  selectable: linked.has(`${table}.${id}`)
})

/** Keeps the selected column and its path in the state of the app. */
export const followRow = (
  keep: (row: SelectedRow, path: string) => void
): Pick<GraphProps, 'onselectedRowChange'> => ({
  onselectedRowChange: (row, path) => keep(row, inWords(path))
})
