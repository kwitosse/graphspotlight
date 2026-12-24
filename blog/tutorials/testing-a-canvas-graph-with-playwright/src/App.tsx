import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphStyleRules,
  type GraphViewFilter
} from '@graphspotlight/react'
import { toGraph, type Service, type ServiceData } from './graph'
import { exposeNodePoints } from './test-access'
import './style.css'

const layout = createHierarchicalLayout({ direction: 'LR', nodeSpacing: 130 })
const fit = { padding: 40, extent: 'rendered', maxZoom: 1.5 } as const
const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'down',
      appearance: ({ data }) =>
        data?.status === 'down' ? { node: { fill: '#c81e1e' } } : null
    }
  ]
}

function App() {
  const [data, setData] = useState<ServiceData>()
  const [failed, setFailed] = useState(false)
  const [loads, setLoads] = useState(0)
  const [team, setTeam] = useState('')
  const [selectedId, setSelectedId] = useState<unknown>()

  useEffect(() => {
    const request = new AbortController()
    fetch('/api/services.json', { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<ServiceData>
      })
      .then((next) => {
        setData(next)
        setFailed(false)
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true)
      })
    return () => request.abort()
  }, [loads])

  const graph = useMemo(() => data && toGraph(data), [data])
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () => [
      {
        id: 'team',
        kind: 'node-filter',
        predicate: (node) => !team || node.data?.team === team
      }
    ],
    [team]
  )
  const teams = new Set(data?.services.map((service) => service.team))
  const selected = data?.services.find(({ id }) => id === selectedId)

  return (
    <main>
      <h1>Service map</h1>
      <label>
        Team{' '}
        <select value={team} onChange={(event) => setTeam(event.target.value)}>
          <option value="">All teams</option>
          {[...teams].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>{' '}
      <button onClick={() => setLoads(loads + 1)}>Refresh</button>
      {failed && <p role="alert">The services could not be loaded.</p>}
      {graph?.nodes.length === 0 && <p>No services yet.</p>}
      {graph && graph.nodes.length > 0 && (
        <Graph
          className="graph"
          graph={graph}
          graphUpdatePolicy="preserve"
          layout={layout}
          fitToViewOnLayout={fit}
          styleRules={styleRules}
          viewFilters={viewFilters}
          ariaLabel="Services and their calls"
          onReady={import.meta.env.DEV ? exposeNodePoints : undefined}
          onSelectionChange={({ selectedNodeIds }) =>
            setSelectedId(selectedNodeIds.at(-1))
          }
        />
      )}
      <section aria-label="Details">
        {selected
          ? `${selected.name}: team ${selected.team}, status ${selected.status}`
          : 'Select a service.'}
      </section>
    </main>
  )
}

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
