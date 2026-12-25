import { useState } from 'react'
import type { GraphViewFilter } from '@graphspotlight/engine'
import { createTreeLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphGroupBackground,
  type GraphNodeClickEvent
} from '@graphspotlight/react'

// Each edge points from a part to what it belongs to, so the tree reads the
// edges against their direction.
const parts = [
  { id: 'bike', partOf: null },
  { id: 'frame', partOf: 'bike' },
  { id: 'wheels', partOf: 'bike' },
  { id: 'fork', partOf: 'frame' },
  { id: 'saddle', partOf: 'frame' },
  { id: 'rim', partOf: 'wheels' },
  { id: 'spokes', partOf: 'wheels' }
]
const graph = {
  nodes: parts.map(({ id }) => ({ id, label: id })),
  edges: parts.flatMap(({ id, partOf }) =>
    partOf ? { id, source: id, target: partOf } : []
  )
}
const layout = createTreeLayout({ traversal: 'incoming', nodeGap: 70 })
const withoutSaddle: readonly GraphViewFilter[] = [
  {
    id: 'no-saddle',
    kind: 'node-filter',
    predicate: ({ id }) => id !== 'saddle'
  }
]

export function BillOfMaterials() {
  const [closed, setClosed] = useState<readonly (string | number)[]>([])
  const [filtered, setFiltered] = useState(false)
  const [fixed, setFixed] = useState(false)
  return (
    <>
      <Graph
        graph={graph}
        layout={layout}
        viewFilters={filtered ? withoutSaddle : undefined}
        collapsible="incoming"
        collapsedNodeIds={closed}
        onCollapsedNodesChange={setClosed}
        rearrangeOnCollapse={!fixed}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered', maxZoom: 1.25 }}
        ariaLabel="Bill of materials"
        style={{ width: '100%', height: 360 }}
      />
      <button
        type="button"
        onClick={() => setClosed(closed.length ? [] : ['frame', 'wheels'])}
      >
        {closed.length ? 'Open everything' : 'Show main parts only'}
      </button>
      <label>
        <input
          type="checkbox"
          checked={filtered}
          onChange={(event) => setFiltered(event.target.checked)}
        />
        Hide the saddle
      </label>
      <label>
        <input
          type="checkbox"
          checked={fixed}
          onChange={(event) => setFixed(event.target.checked)}
        />
        Keep the other parts in place
      </label>
      <output aria-label="Closed parts">{closed.join(', ') || 'None'}</output>
    </>
  )
}

const groupBackground: GraphGroupBackground = {
  padding: 32,
  nestedPadding: 20,
  fill: 'rgba(13, 148, 136, 0.12)',
  stroke: '#0d9488'
}

/** Opens a closed group with a click on it, without the built-in buttons. */
export function StoreFloors() {
  const [closed, setClosed] = useState<readonly string[]>(['upstairs'])
  const open = ({ groupId }: GraphNodeClickEvent) =>
    setClosed(closed.filter((id) => id !== groupId))
  return (
    <Graph
      graph={{
        nodes: ['entrance', 'checkout', 'office', 'storage'].map((id, i) => ({
          id,
          label: id,
          position: { x: (i % 2) * 140, y: i < 2 ? 120 : 0 }
        })),
        edges: [{ id: 'stairs', source: 'entrance', target: 'office' }]
      }}
      groups={[
        { id: 'upstairs', label: 'Upstairs', nodeIds: ['office', 'storage'] },
        { id: 'shop', label: 'Shop', nodeIds: ['entrance', 'checkout'] }
      ]}
      collapsedGroupIds={closed}
      collapseControls={false}
      groupBackground={groupBackground}
      onNodeClick={open}
      ariaLabel="Store floors"
      style={{ width: '100%', height: 360 }}
    />
  )
}
