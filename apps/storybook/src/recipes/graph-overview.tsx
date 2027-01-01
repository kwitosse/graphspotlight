import {
  Graph,
  GraphControls,
  GraphSearch,
  type GraphOverviewOptions
} from '@graphspotlight/react'
import { useState } from 'react'

interface Parcel {
  region: string
}

// An invented parcel network: depots with their shops, in five regions.
const regions = ['North', 'East', 'South', 'West', 'Islands']
const graph = {
  nodes: Array.from({ length: 2400 }, (_, id) => ({
    id,
    label: id % 60 === 0 ? `Depot ${id / 60 + 1}` : 'Shop',
    data: { region: regions[Math.floor(id / 480)]! }
  })),
  edges: Array.from({ length: 2400 }, (_, id) => ({
    source: id,
    target: id % 60 === 0 ? (id + 60) % 2400 : id - (id % 60)
  }))
}
const byRegion: GraphOverviewOptions<Parcel> = {
  groupBy: [(node) => node.data?.region]
}
const choices = {
  'Groups of linked nodes': undefined,
  'Groups by region': byRegion,
  'Every node': false
}
type Choice = keyof typeof choices

/** Nothing but nodes and edges is needed. The choice shows the other settings. */
export function ParcelNetwork() {
  const [choice, setChoice] = useState<Choice>('Groups of linked nodes')
  const [dark, setDark] = useState(false)
  return (
    <>
      <div className="catalog-controls">
        <label>
          Show{' '}
          <select
            value={choice}
            onChange={(event) => setChoice(event.target.value as Choice)}
          >
            {Object.keys(choices).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={dark}
            onChange={(event) => setDark(event.target.checked)}
          />{' '}
          Dark page
        </label>
      </div>
      {/* The graph has no theme. It reads the color behind it. */}
      <div style={{ height: 560, background: dark ? '#18181b' : '#ffffff' }}>
        <Graph
          // New groups by another field are for a new graph.
          key={choice}
          graph={graph}
          overview={choices[choice]}
          ariaLabel="A parcel network"
          style={{ width: '100%', height: '100%' }}
        >
          <GraphSearch openGroups />
          <GraphControls />
        </Graph>
      </div>
    </>
  )
}
