import { useState } from 'react'
import type { GraphSnapDragPolicy } from '@graphspotlight/interactions'
import { Graph } from '@graphspotlight/react'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/renderer'

const rooms = [
  ['Kitchen', -150, -70, 120, 60],
  ['Dining room', 20, -70, 120, 60],
  ['Hall', -150, 80, 120, 40],
  ['Study', 60, 100, 80, 80],
  ['Garden', 230, 20, 100, 100]
] as const

const plan = {
  nodes: rooms.map(([id, x, y, width, height]) => ({
    id,
    label: id,
    position: { x, y },
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height } }
  })),
  edges: [
    { source: 'Kitchen', target: 'Dining room' },
    { source: 'Hall', target: 'Kitchen' },
    { source: 'Hall', target: 'Study' },
    { source: 'Dining room', target: 'Garden' }
  ]
}

export function RoomPlan() {
  const [guides, setGuides] = useState(true)
  const [spacing, setSpacing] = useState(true)
  const [gridSize, setGridSize] = useState(0)
  const [near, setNear] = useState(8)
  const snapDrag: GraphSnapDragPolicy = {
    guides,
    spacing,
    // Different steps for the two directions: { x: 40, y: 20 }
    grid: gridSize > 0 && gridSize,
    tolerancePx: near,
    color: '#0f766e'
  }
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={guides}
          onChange={(event) => setGuides(event.target.checked)}
        />{' '}
        Line up edges and centers
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={spacing}
          onChange={(event) => setSpacing(event.target.checked)}
        />{' '}
        Keep equal gaps
      </label>{' '}
      <label>
        Grid{' '}
        <select
          value={gridSize}
          onChange={(event) => setGridSize(Number(event.target.value))}
        >
          <option value="0">none</option>
          <option value="20">20</option>
          <option value="50">50</option>
        </select>
      </label>{' '}
      <label>
        Pull from{' '}
        <select
          value={near}
          onChange={(event) => setNear(Number(event.target.value))}
        >
          <option value="4">4 pixels</option>
          <option value="8">8 pixels</option>
          <option value="16">16 pixels</option>
        </select>
      </label>
      <Graph
        graph={plan}
        interactive={{ snapDrag }}
        theme={{
          backgroundColor: '#ffffff',
          node: { shape: 'rounded-rect', fill: '#ccfbf1', stroke: '#0f766e' },
          label: { fill: '#134e4a' }
        }}
        ariaLabel="Rooms"
        style={{ width: '100%', height: 400 }}
      />
    </>
  )
}
