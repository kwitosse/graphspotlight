// Runs in the browser: a graph with everything around it that an app usually
// offers, so that a test can do the whole work with keys.
import React from 'react'
import { createRoot } from 'react-dom/client'

import {
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphDetails,
  GraphFilter,
  GraphSearch,
  type GraphFilterFacet,
  type GraphRef
} from '@graphspotlight/react'

interface Service {
  readonly team: string
}

declare global {
  interface Window {
    keyboardGraph: {
      readonly zoom: number
      readonly positions: Record<string, { x: number; y: number }>
    }
  }
}

const node = (
  id: string,
  label: string,
  team: string,
  x: number,
  y: number
) => ({
  id,
  label,
  data: { team },
  position: { x, y }
})
const edge = (source: string, target: string) => ({
  id: `${source}-${target}`,
  source,
  target,
  directed: true
})
const graph = {
  nodes: [
    node('web', 'Web shop', 'Shop', -200, 0),
    node('orders', 'Orders', 'Shop', 0, -80),
    node('search', 'Search', 'Shop', 0, 80),
    node('ledger', 'Ledger', 'Finance', 200, -80),
    node('payments', 'Payments', 'Finance', 200, 20)
  ],
  edges: [
    edge('web', 'orders'),
    edge('web', 'search'),
    edge('orders', 'ledger'),
    edge('orders', 'payments')
  ]
}
const groups = [
  { id: 'finance', label: 'Finance', nodeIds: ['ledger', 'payments'] }
]
const facets: GraphFilterFacet<Service>[] = [
  { label: 'Team', nodeValue: (item) => item.data?.team }
]

function App() {
  const ref = React.useRef<GraphRef<Service>>(null)
  const [selected, setSelected] = React.useState('')
  const [note, setNote] = React.useState('')
  React.useEffect(() => {
    Object.defineProperty(window, 'keyboardGraph', {
      get: () => ({
        zoom: ref.current!.getViewport()!.zoom,
        positions: Object.fromEntries(
          ref
            .current!.getEngine()!
            .viewSnapshot()
            .nodes.map((item) => [item.id, item.position])
        )
      })
    })
  }, [])
  return (
    <>
      <button>Before</button>
      <Graph
        ref={ref}
        graph={graph}
        layout={null}
        groups={groups}
        ariaLabel="Services"
        style={{ width: 900, height: 560 }}
        onSelectionChange={({ selectedNodeIds, selectedEdgeIds }) =>
          setSelected([...selectedNodeIds, ...selectedEdgeIds].join(', '))
        }
      >
        <GraphSearch />
        <GraphFilter facets={facets} />
        <GraphDetails />
        <GraphControls showMove />
        <GraphContextMenu
          items={(target) => [
            target.type === 'node' && {
              label: 'Copy name',
              onSelect: () => setNote(`Copied ${target.node.label}`)
            },
            {
              label: 'Export as SVG',
              onSelect: () =>
                setNote(
                  `Exported ${ref.current!.exportSvg({ scope: 'graph' })!.svg.length > 1000 ? 'the graph' : 'nothing'}`
                )
            }
          ]}
        />
      </Graph>
      <button>After</button>
      <output aria-label="Selected">{selected}</output>
      <output aria-label="Note">{note}</output>
    </>
  )
}

createRoot(document.querySelector('#root')!).render(<App />)
