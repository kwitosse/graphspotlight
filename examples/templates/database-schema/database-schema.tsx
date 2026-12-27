'use client'

import { useMemo, useRef, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphPanel,
  GraphRow,
  type GraphRef,
  type GraphRowPath
} from '@graphspotlight/react'
import './database-schema.css'

export interface Column {
  name: string
  type: string
  primaryKey?: boolean
  nullable?: boolean
  /** The column that this foreign key points to. */
  references?: { table: string; column: string }
}

export interface Table {
  /** Must be unique. */
  name: string
  columns: readonly Column[]
}

export interface DatabaseSchemaProps {
  /** Your data. Keep the array stable, for example with `useMemo`. */
  tables: readonly Table[]
  theme?: 'light' | 'dark'
  onSelect?: (table: Table | undefined) => void
}

// Change the colors of the lines here. The CSS file has the look of the tables.
const LOOK = {
  light: {
    background: '#f7f9fd',
    text: '#101932',
    line: '#8d9ab3',
    active: '#324fe5'
  },
  dark: {
    background: '#0d1426',
    text: '#f1f5fb',
    line: '#6f81a5',
    active: '#9bb2ff'
  }
}
/** Every table stands to the right of the tables it points to. */
const layout = createHierarchicalLayout<Table, Reference>({
  direction: 'RL',
  edgeRouting: 'orthogonal',
  rankSpacing: 88,
  nodeSpacing: 36
})
const fit = { padding: 32, extent: 'rendered', maxZoom: 1 } as const

/** A foreign key. */
interface Reference {
  from: string
  to: string
}

export function DatabaseSchema({
  tables,
  theme = 'light',
  onSelect
}: DatabaseSchemaProps) {
  const view = useRef<GraphRef<Table, Reference>>(null)
  const [selected, setSelected] = useState<string>()
  const [path, setPath] = useState<GraphRowPath | null>(null)
  const [search, setSearch] = useState('')

  const graph = useMemo(() => toGraph(tables), [tables])
  const look = useMemo(() => createLook(theme), [theme])
  const linkedTo = (name?: string) =>
    graph.edges.filter(({ source, target }) =>
      [source, target].includes(name ?? '')
    )
  const linked = linkedTo(selected)

  const select = (name: string | undefined) => {
    setSelected(name)
    onSelect?.(tables.find((table) => table.name === name))
  }
  const find = (name: string) => {
    setSearch(name)
    if (!tables.some((table) => table.name === name)) return
    select(name)
    setSearch('')
    view.current?.centerOnNode(name, { durationMs: 300 })
  }
  /** Phones start at the table with the most references, in readable size. */
  const start = () => {
    if (!window.matchMedia('(max-width: 640px)').matches) return
    const [main] = [...tables].sort(
      (a, b) => linkedTo(b.name).length - linkedTo(a.name).length
    )
    if (main) view.current?.centerOnNode(main.name, { zoom: 1 })
  }

  return (
    <div className="database-schema" data-theme={theme}>
      <Graph
        ref={view}
        className="database-schema-graph"
        ariaLabel="Database schema"
        graph={graph}
        layout={layout}
        fitToViewOnLayout={fit}
        onViewportChange={(_, source) => source === 'layout' && start()}
        renderNode={({ data }) => <TableCard table={data!} />}
        {...look}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds }) =>
          select(selectedNodeIds[0]?.toString())
        }
        onSelectedRowChange={(_row, path) => setPath(path)}
        highlight={{
          highlightedNodeIds: selected
            ? [
                selected,
                ...linked.flatMap((edge) => [edge.source, edge.target])
              ]
            : [],
          highlightedEdgeIds: linked.map(({ id }) => id)
        }}
      >
        <GraphPanel position="top-left">
          <input
            type="search"
            list="database-schema-tables"
            aria-label="Find a table"
            placeholder="Find a table"
            value={search}
            onChange={(event) => find(event.target.value)}
          />
          <datalist id="database-schema-tables">
            {tables.map(({ name }) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </GraphPanel>
        <GraphControls position="bottom-right" />
      </Graph>
      <p className="database-schema-text" aria-live="polite">
        {path
          ? describePath(path)
          : selected
            ? describe(
                selected,
                linked.map(({ data }) => data)
              )
            : 'Select a table or a column to see its references.'}
      </p>
    </div>
  )
}

function TableCard({ table: { name, columns } }: { table: Table }) {
  return (
    <div className="database-schema-table">
      <strong>{name}</strong>
      {columns.map((column) => (
        <GraphRow key={column.name} id={column.name}>
          <span className="database-schema-key">
            {column.primaryKey && <abbr title="Primary key">PK</abbr>}
            {column.references && <abbr title="Foreign key">FK</abbr>}
          </span>
          <span className="database-schema-name">{column.name}</span>
          <code>
            {column.type}
            {column.nullable && '?'}
          </code>
        </GraphRow>
      ))}
    </div>
  )
}

/** References to unknown tables or columns are left out. */
function toGraph(tables: readonly Table[]) {
  const known = new Set(
    tables.flatMap(({ name, columns }) =>
      columns.map((column) => JSON.stringify([name, column.name]))
    )
  )
  return {
    nodes: tables.map((table) => ({
      id: table.name,
      label: `${table.name}, ${table.columns.length} columns`,
      data: table
    })),
    edges: tables.flatMap(({ name: from, columns }) =>
      columns.flatMap(({ name, references }) =>
        references &&
        known.has(JSON.stringify([references.table, references.column]))
          ? {
              id: `${from}.${name}`,
              source: from,
              target: references.table,
              directed: true,
              data: { from, to: references.table },
              // The line runs from row to row.
              attributes: { sourceRow: name, targetRow: references.column }
            }
          : []
      )
    )
  }
}

const and = new Intl.ListFormat('en-GB')

/** Such as "orders points to customers. payments and reviews point to it." */
function describe(table: string, linked: readonly Reference[]) {
  const out = new Set(
    linked
      .filter(({ from }) => from === table)
      .map(({ to }) => (to === table ? 'itself' : to))
  )
  const into = new Set(linked.map(({ from }) => from))
  into.delete(table)
  if (!linked.length) return `${table} has no references.`
  const text = out.size ? `${table} points to ${and.format(out)}. ` : ''
  if (!into.size) return text
  const verb = into.size === 1 ? 'points' : 'point'
  return `${text}${and.format(into)} ${verb} to ${text ? 'it' : table}.`
}

/** Such as "customers.id is linked with orders.customer_id." */
function describePath({ rows }: GraphRowPath) {
  const [column, ...others] = rows.map((row) => `${row.nodeId}.${row.rowId}`)
  return others.length
    ? `${column} is linked with ${and.format(others)}.`
    : `${column} has no references.`
}

function createLook(mode: 'light' | 'dark') {
  const { background, text, line, active } = LOOK[mode]
  return {
    theme: {
      backgroundColor: background,
      node: { stroke: active },
      // The zoom buttons use this color.
      label: { fill: text },
      edge: { stroke: line, strokeWidth: 1.5, cornerRadius: 8 }
    } as const,
    interactionStyles: {
      selection: { node: { stroke: active } },
      focus: { node: { stroke: active } },
      highlight: { edge: { stroke: active, strokeWidth: 2 } },
      dimmed: { node: { opacity: 0.55 }, edge: { opacity: 0.45 } }
    }
  }
}
