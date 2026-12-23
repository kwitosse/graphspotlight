import { useId, useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import { inspectServiceCores } from './recipes/k-core'
import source from './recipes/k-core?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'k-core',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const marks = [
  { shape: 'diamond', fill: '#e2e8f0' },
  { shape: 'circle', fill: '#fbbf24' },
  { shape: 'square', fill: '#5eead4' }
] as const

export const CompareLayers = {
  name: 'Find the k-core of a network',
  render: function CompareLayers() {
    const { analysis, selectCore } = useMemo(inspectServiceCores, [])
    const [k, setK] = useState(0)
    const layerId = useId()
    const view = useMemo(() => {
      const { graph, members } = selectCore(k)
      return {
        members,
        graph: {
          ...graph,
          nodes: graph.nodes.map((node, i) => ({
            ...node,
            label: node.id + ' · ' + members[i].core,
            attributes: {
              [GRAPHORA_STYLE_ATTRIBUTE]: marks[members[i].core]
            }
          }))
        }
      }
    }, [k, selectCore])
    return (
      <Chrome>
        <h1>Find the k-core of a network</h1>
        <p>
          A k-core is what remains after repeatedly removing every service with
          fewer than k neighbors. Raise k to see only the most tightly connected
          services. The direction of a connection does not matter.
        </p>
        <div className="catalog-controls">
          <label htmlFor={layerId}>Minimum core number</label>
          <select
            id={layerId}
            value={k}
            onChange={(event) => setK(Number(event.currentTarget.value))}
          >
            {Array.from({ length: analysis.maxCore + 1 }, (_, core) => (
              <option key={core} value={core}>
                {core}
              </option>
            ))}
          </select>
        </div>
        <Graph
          graph={view.graph}
          interactive={false}
          defaultViewport={{ zoom: 0.78 }}
          theme={{ node: { stroke: '#334155' }, label: { fontSize: 14 } }}
          ariaLabel="Service graph by minimum core number"
          style={{
            height: 166,
            maxWidth: '100%',
            borderRadius: 8,
            overflow: 'hidden'
          }}
        />
        <p role="status">
          {view.members.length} services in the {k}-core.
        </p>
        <ul aria-label="Visible services and core numbers">
          {view.members.map(({ nodeId, core }) => (
            <li key={nodeId}>
              {nodeId} · core {core}
            </li>
          ))}
        </ul>
        <Source source={source} />
      </Chrome>
    )
  }
}
