import { useMemo, useState } from 'react'
import type { GraphItemOrder } from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphItemListOptions } from '@graphspotlight/react'

// The data comes from a database, in no order that helps a listener.
const graph = {
  nodes: [
    { id: 'tests', label: 'Run tests' },
    { id: 'release', label: 'Release' },
    { id: 'build', label: 'Build' },
    { id: 'commit', label: 'Commit' }
  ],
  edges: [
    { source: 'tests', target: 'release', directed: true },
    { source: 'build', target: 'release', directed: true },
    { source: 'commit', target: 'tests', directed: true },
    { source: 'commit', target: 'build', directed: true }
  ]
}

const layout = createHierarchicalLayout({ direction: 'LR' })

export function PictureOrder() {
  const [order, setOrder] = useState<Extract<GraphItemOrder, string>>('columns')
  const itemList = useMemo<GraphItemListOptions>(() => ({ order }), [order])
  return (
    <>
      <label>
        Screen readers hear{' '}
        <select
          value={order}
          onChange={(event) => setOrder(event.target.value as typeof order)}
        >
          <option value="columns">the picture, from left to right</option>
          <option value="data">the order of the data</option>
        </select>
      </label>
      <Graph
        graph={graph}
        layout={layout}
        itemList={itemList}
        ariaLabel="Release steps"
        style={{ width: '100%', height: 260 }}
      />
    </>
  )
}
