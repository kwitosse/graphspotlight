import { useMemo, useState } from 'react'
import {
  createHierarchicalLayout,
  type HierarchicalLayoutDirection
} from '@graphspotlight/layouts'
import { Graph, GraphControls } from '@graphspotlight/react'

const steps = [
  { id: 'request', label: 'Request' },
  { id: 'offer', label: 'Offer' },
  { id: 'draft', label: 'Draft' },
  { id: 'approval', label: 'Approval' },
  { id: 'contract', label: 'Contract' },
  { id: 'build', label: 'Build' },
  { id: 'test', label: 'Test' },
  { id: 'invoice', label: 'Invoice' },
  { id: 'archive', label: 'Archive' }
]
const graph = {
  nodes: steps,
  edges: [
    ['request', 'offer'],
    ['offer', 'draft'],
    ['draft', 'approval'],
    ['offer', 'contract'],
    ['approval', 'contract'],
    ['approval', 'build'],
    ['build', 'test'],
    ['test', 'invoice'],
    ['contract', 'archive'],
    ['invoice', 'archive']
  ].map(([source, target]) => ({
    source: source!,
    target: target!,
    directed: true
  }))
}
// The work goes back and forth between the teams. Request and Archive belong
// to nobody.
const groups = [
  { id: 'sales', label: 'Sales', nodeIds: ['offer', 'approval', 'invoice'] },
  { id: 'legal', label: 'Legal', nodeIds: ['contract'] },
  { id: 'product', label: 'Product', nodeIds: ['draft'] },
  {
    id: 'workshop',
    label: 'Workshop',
    parentId: 'product',
    nodeIds: ['build', 'test']
  }
]

export function TeamProcess() {
  const [direction, setDirection] = useState<HierarchicalLayoutDirection>('LR')
  const layout = useMemo(
    () => createHierarchicalLayout({ direction }),
    [direction]
  )
  return (
    <>
      <button
        type="button"
        onClick={() => setDirection(direction === 'LR' ? 'TB' : 'LR')}
      >
        {direction === 'LR' ? 'Read from top to bottom' : 'Read left to right'}
      </button>
      <Graph
        graph={graph}
        groups={groups}
        layout={layout}
        fitToViewOnLayout={{ padding: 70, extent: 'rendered' }}
        ariaLabel="Process with teams"
        style={{ width: '100%', height: 720 }}
      >
        <GraphControls position="top-left" />
      </Graph>
    </>
  )
}
