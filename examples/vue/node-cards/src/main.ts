import { createApp, defineComponent, h, shallowRef } from 'vue'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphRow,
  type GraphNodeContent,
  type GraphRowPath,
  type GraphRowTarget
} from '@graphspotlight/vue'
import '../../../shared/node-cards.css'

interface Table {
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
const graph = {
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
const layout = createHierarchicalLayout<Table>({
  direction: 'LR',
  edgeRouting: 'orthogonal',
  rankSpacing: 90
})
const inWords = (path: GraphRowPath | null) =>
  path
    ? path.rows.map(({ nodeId, rowId }) => `${nodeId}.${rowId}`).join(', ')
    : 'None'

const App = defineComponent({
  setup() {
    const closed = shallowRef<ReadonlySet<string>>(new Set())
    const selectedRow = shallowRef<GraphRowTarget | null>(null)
    const path = shallowRef<GraphRowPath | null>(null)
    const toggle = (name: string) => {
      const next = new Set(closed.value)
      if (!next.delete(name)) next.add(name)
      closed.value = next
    }

    /** One node. In a template, this is `<template #node="{ id, data }">`. */
    const card = ({ id, data, selected }: GraphNodeContent<Table>) => {
      const name = String(id)
      const isOpen = !closed.value.has(name)
      return h('div', { class: ['table', { selected }] }, [
        h('header', [
          name,
          h(
            'button',
            {
              type: 'button',
              'aria-expanded': isOpen,
              'aria-label': `Columns of ${name}`,
              onClick: () => toggle(name)
            },
            isOpen ? '−' : '+'
          )
        ]),
        // The lines of a closed table end at its border.
        isOpen
          ? data?.columns.map((column) =>
              h(
                GraphRow,
                {
                  key: column,
                  id: column,
                  selectable: linked.has(`${name}.${column}`),
                  class: 'column'
                },
                () => column
              )
            )
          : null
      ])
    }

    return () => [
      h('h1', 'Your own components as nodes in Vue'),
      h('div', { class: 'graph' }, [
        h(
          Graph,
          {
            ariaLabel: 'Tables',
            graph,
            layout,
            selectedRow: selectedRow.value,
            'onUpdate:selectedRow': (row: GraphRowTarget | null) => {
              selectedRow.value = row
            },
            onSelectedRowChange: (_row, next) => {
              path.value = next
            }
          },
          { node: card }
        )
      ]),
      h('output', { 'aria-label': 'Column path' }, inWords(path.value))
    ]
  }
})

createApp(App).mount('#app')
