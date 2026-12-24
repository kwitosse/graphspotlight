import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const rooms = {
  Router: [0, 0],
  Kitchen: [-170, -85],
  'Living room': [175, -80],
  Office: [165, 85],
  Hall: [-175, 80]
} as const
const start = {
  nodes: Object.entries(rooms).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x, y }
  })),
  edges: Object.keys(rooms)
    .slice(1)
    .map((room) => ({
      id: room,
      source: 'Router',
      target: room,
      directed: false
    }))
}
/** New devices have no position. The graph finds a free spot for them. */
const devices = [
  ['Freezer', 'Kitchen'],
  ['Lamp', 'Living room'],
  ['Printer', 'Office'],
  ['Vacuum', 'Hall'],
  ['TV', 'Living room'],
  ['Dishwasher', 'Kitchen'],
  ['Laptop', 'Office'],
  ['Heating', 'Hall']
]

export function GrowGraph() {
  const look = useLook()
  const [count, setCount] = useState(3)
  const graph = useMemo(() => {
    const added = devices.slice(0, count)
    return {
      nodes: [
        ...start.nodes,
        ...added.map(([device]) => ({ id: device, label: device }))
      ],
      edges: [
        ...start.edges,
        ...added.map(([device, room]) => ({
          id: device,
          source: room,
          target: device,
          directed: false
        }))
      ]
    }
  }, [count])
  const newest = devices[count - 1]
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'room',
          when: (node: { id: string | number }) => node.id in rooms,
          appearance: {
            node: {
              ...look.tones.blue,
              shape: 'rounded-rect' as const,
              radius: 17
            }
          }
        },
        {
          id: 'device',
          when: (node: { id: string | number }) => !(node.id in rooms),
          appearance: { node: { ...look.tones.gray, radius: 12 } }
        },
        {
          id: 'newest',
          when: (node: { id: string | number }) => node.id === newest[0],
          appearance: { node: look.tones.amber }
        }
      ]
    }),
    [look, newest]
  )

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          data-primary
          disabled={count === devices.length}
          onClick={() => setCount(count + 1)}
        >
          Add a device
        </button>
      </div>
      <Graph
        className="surface"
        ariaLabel="Devices in a home network"
        graph={graph}
        // Known nodes keep their place, new ones settle next to a neighbor.
        graphUpdatePolicy="preserve"
        fitToViewOnLayout={{ padding: 48, extent: 'rendered' }}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {newest[0]} joined {newest[1]}. Nothing else moved.
      </p>
    </>
  )
}
