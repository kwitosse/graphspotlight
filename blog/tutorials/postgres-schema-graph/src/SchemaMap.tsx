import { useMemo, useRef, useState, type FormEvent } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphRef,
  type GraphStyleRules
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME
} from '@graphspotlight/renderer'
import { graph, tables, type ForeignKey, type Table } from './schema'
import { TableDetails } from './TableDetails'

const layout = createHierarchicalLayout<Table, ForeignKey>({
  direction: 'LR',
  rankSpacing: 250,
  nodeSpacing: 40
})
const createRenderer = () =>
  new CanvasGraphRenderer<Table, ForeignKey>({
    labels: { minZoom: 0.1, nodeGap: 2, collisionPadding: 0 }
  })
const fit = { padding: 48 }
const colors = ['#2563eb', '#be185d', '#0f766e', '#4d7c0f', '#c2410c']
const schemas = [...new Set(tables.map((table) => table.schema))]
const colorOf = (schema = '') => colors[schemas.indexOf(schema) % colors.length]

function stylesFor(selected?: string): GraphStyleRules<Table, ForeignKey> {
  const near = new Set([selected])
  for (const { source, target } of graph.edges)
    if (source === selected || target === selected) near.add(source).add(target)
  return {
    nodes: [
      {
        id: 'schema',
        appearance: ({ id, data }) => {
          const visible = !selected || near.has(String(id))
          return {
            node: {
              fill: colorOf(data?.schema),
              radius: 8,
              opacity: visible ? 1 : 0.2
            },
            label: { visible }
          }
        }
      }
    ],
    edges: [
      {
        id: 'direction',
        when: () => selected !== undefined,
        appearance: ({ source, target }) => {
          if (source === selected)
            return { edge: { stroke: '#2f7de1', strokeWidth: 3 } }
          if (target === selected)
            return { edge: { stroke: '#d9730d', strokeWidth: 3 } }
          return { edge: { opacity: 0.08 }, label: { visible: false } }
        }
      }
    ]
  }
}

type SchemaMapProps = { dark: boolean; start?: string }

export function SchemaMap({ dark, start }: SchemaMapProps) {
  const view = useRef<GraphRef<Table, ForeignKey>>(null)
  const [selected, setSelected] = useState(start)
  const [message, setMessage] = useState('')
  const styleRules = useMemo(() => stylesFor(selected), [selected])

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = String(new FormData(event.currentTarget).get('table')).trim()
    const found =
      tables.find(({ id, name }) => id === text || name === text) ??
      tables.find(({ id }) => id.toLowerCase().includes(text.toLowerCase()))
    setMessage(found ? '' : `No table matches "${text}".`)
    if (!found) return
    setSelected(found.id)
    view.current?.fitToView(fit)
  }

  return (
    <div className="schema-map">
      <form onSubmit={search}>
        <input name="table" list="tables" aria-label="Table name" required />
        <datalist id="tables">
          {tables.map(({ id }) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <button>Find table</button>
        <button type="button" onClick={() => view.current?.fitToView(fit)}>
          Show all
        </button>
        <span role="status">{message}</span>
      </form>
      <ul className="legend">
        {schemas.map((schema) => (
          <li key={schema} style={{ borderColor: colorOf(schema) }}>
            {schema}
          </li>
        ))}
      </ul>
      <Graph
        ref={view}
        className="graph"
        graph={graph}
        layout={layout}
        fitToViewOnLayout={fit}
        styleRules={styleRules}
        rendererFactory={createRenderer}
        theme={dark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME}
        tooltip
        ariaLabel="Tables and foreign keys"
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds }) =>
          setSelected(selectedNodeIds[0]?.toString())
        }
      />
      <TableDetails id={selected} onSelect={setSelected} />
    </div>
  )
}
