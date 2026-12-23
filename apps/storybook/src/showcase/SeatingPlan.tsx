import { useMemo, useState } from 'react'
import { createGraphStore, snapshotToRawGraph } from '@graphspotlight/core'
import { copySubgraph, planPasteSubgraph } from '@graphspotlight/editing'
import { Graph, type RawGraph } from '@graphspotlight/react'
import type { Point } from '@graphspotlight/core'
import { Choice } from '../Example'
import { useLook } from './look'

/** A ready-made table: one node for the table and one for each chair. */
function tableWithChairs(chairs: Point[]) {
  const store = createGraphStore({
    nodes: [
      { id: 'table', position: { x: 0, y: 0 } },
      ...chairs.map((position, i) => ({ id: 'chair-' + i, position }))
    ],
    edges: chairs.map((_, i) => ({
      id: 'seat-' + i,
      source: 'table',
      target: 'chair-' + i,
      directed: false
    }))
  })
  const copy = copySubgraph(
    store,
    store.getNodes().map(({ id }) => id)
  )
  if (!copy.ok) throw new Error(copy.message)
  return copy.clipboard
}
const circle = (count: number, radius: number) =>
  Array.from({ length: count }, (_, i) => ({
    x: Math.round(Math.cos((i / count) * 2 * Math.PI) * radius),
    y: Math.round(Math.sin((i / count) * 2 * Math.PI) * radius)
  }))
const templates = {
  2: tableWithChairs(circle(2, 48)),
  4: tableWithChairs(circle(4, 50)),
  8: tableWithChairs(circle(8, 58))
}
type Seats = keyof typeof templates

function placeTable(room: RawGraph, seats: Seats, offset: Point): RawGraph {
  const store = createGraphStore(room)
  const { operations } = planPasteSubgraph(store, templates[seats], { offset })
  store.applyBatch(operations)
  return snapshotToRawGraph(store.snapshot())
}
// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const start = [
  { seats: 8, x: -230, y: -80 },
  { seats: 8, x: -230, y: 90 },
  { seats: 4, x: -60, y: 90 },
  { seats: 4, x: 85, y: 90 },
  { seats: 2, x: 235, y: 90 }
] as const
const firstRoom = start.reduce<RawGraph>(
  (room, { seats, x, y }) =>
    placeTable(room, seats, tall ? { x: y, y: x } : { x, y }),
  { nodes: [] }
)

export function SeatingPlan() {
  const look = useLook()
  const [seats, setSeats] = useState<Seats>(8)
  const [room, setRoom] = useState(firstRoom)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'table',
          when: ({ id }: { id: string | number }) =>
            String(id).startsWith('table'),
          appearance: { node: { ...look.tones.amber, radius: 27 } }
        },
        {
          id: 'chair',
          when: ({ id }: { id: string | number }) =>
            String(id).startsWith('chair'),
          appearance: { node: { ...look.tones.blue, radius: 9 } }
        }
      ]
    }),
    [look]
  )
  const chairs = room.nodes.filter(({ id }) => String(id).startsWith('chair'))

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Next table"
          options={[
            { value: 2, label: '2 seats' },
            { value: 4, label: '4 seats' },
            { value: 8, label: '8 seats' }
          ]}
          value={seats}
          onChange={setSeats}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Seating plan"
        graph={room}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onCanvasClick={({ worldPoint }) =>
          setRoom(placeTable(room, seats, worldPoint))
        }
      />
      <p className="status" role="status">
        Room for {chairs.length} guests at {room.nodes.length - chairs.length}{' '}
        tables.
      </p>
    </>
  )
}
