import {
  Graph,
  GraphControls,
  type GraphControlLabels,
  type GraphItemListOptions,
  type GraphListGroup,
  type GraphTooltipItem
} from '@graphspotlight/react'

// An invented office floor.
const graph = {
  nodes: [
    { id: 'reception', label: 'Reception', position: { x: -160, y: 0 } },
    { id: 'kitchen', label: 'Kitchen', position: { x: 0, y: -70 } },
    { id: 'workshop', label: 'Workshop', position: { x: 0, y: 70 } },
    { id: 'archive', label: 'Archive', position: { x: 160, y: 70 } }
  ],
  edges: [
    { id: 'a', source: 'reception', target: 'kitchen', directed: false },
    { id: 'b', source: 'reception', target: 'workshop', directed: false },
    { id: 'c', source: 'workshop', target: 'archive', directed: false }
  ]
}
const areas = [
  { id: 'back', label: 'Back rooms', nodeIds: ['workshop', 'archive'] }
]

const labels: GraphControlLabels = {
  move: 'Move the selected rooms',
  moveHint: 'Click the new place, or use the arrow keys. Escape stops.',
  moved: ({ x, y }) => `Moved to ${x}, ${y} from the start`
}

// A screen reader reads the group after the name of a room.
const itemList: GraphItemListOptions = {
  groupDescription: ({ label, isClosed, nodeCount }: GraphListGroup) =>
    isClosed ? `${nodeCount} rooms` : `Part of ${label}`
}

const squareMetres: Record<string, number> = {
  reception: 24,
  kitchen: 12,
  workshop: 60,
  archive: 18
}
const size = (item: GraphTooltipItem) =>
  item.type === 'node:tooltip' ? `${squareMetres[item.nodeId]} m²` : null

export function FloorPlan() {
  return (
    <Graph
      graph={graph}
      groups={areas}
      itemList={itemList}
      defaultSelection={{ selectedNodeIds: ['kitchen'] }}
      tooltip={size}
      ariaLabel="Floor plan"
      style={{ width: '100%', height: 420 }}
    >
      <GraphControls showMove labels={labels} />
    </Graph>
  )
}
