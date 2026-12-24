import { useMemo, useState } from 'react'
import { createGraphStore } from '@graphspotlight/core'
import {
  darkSpatialTheme,
  lightSpatialTheme,
  type SpatialBinding
} from '@graphspotlight/spatial'
import { SpatialGraphView } from '@graphspotlight/spatial/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const floors: Record<
  string,
  { tone: Tone; rooms: Record<string, [number, number]> }
> = {
  'Ground floor': {
    tone: 'blue',
    rooms: {
      Entrance: [-75, 95],
      Emergency: [55, 80],
      Pharmacy: [-140, -70],
      'Lift 0': [0, 0],
      Cafeteria: [140, -60]
    }
  },
  'First floor': {
    tone: 'teal',
    rooms: {
      'X-ray': [-70, 85],
      Laboratory: [-120, -80],
      'Lift 1': [0, 0],
      Surgery: [140, 60],
      Recovery: [130, -70]
    }
  },
  'Second floor': {
    tone: 'amber',
    rooms: {
      Maternity: [-65, 90],
      "Children's ward": [-110, -80],
      'Lift 2': [0, 0],
      'Day room': [90, 90],
      'Main ward': [150, -40]
    }
  }
}
const ways =
  "Entrance>Emergency, Entrance>Pharmacy, Entrance>Lift 0, Emergency>Lift 0, Lift 0>Cafeteria, Lift 0>Lift 1, Lift 1>Lift 2, Lift 1>X-ray, Lift 1>Laboratory, Lift 1>Surgery, Surgery>Recovery, Recovery>Lift 1, Lift 2>Maternity, Lift 2>Children's ward, Lift 2>Main ward, Lift 2>Day room, Main ward>Day room"
const rooms = Object.entries(floors).flatMap(([floor, { rooms }]) =>
  Object.entries(rooms).map(([id, [x, y]]) => ({ id, floor, x, y }))
)
const building = createGraphStore({
  nodes: rooms.map(({ id, floor, x, y }) => ({
    id,
    label: id.startsWith('Lift') ? 'Lift' : id,
    position: { x, y },
    attributes: { floor }
  })),
  edges: ways.split(', ').map((way) => {
    const [source, target] = way.split('>')
    return { id: way, source, target, directed: false }
  })
})

// The floor sets the height of a room. Its place on the plan stays the same.
const binding: SpatialBinding = {
  kind: 'layers',
  layers: Object.keys(floors).map((id) => ({ id, label: id })),
  layerOf: (room) => String(room.attributes.floor),
  spacing: 120
}

export function BuildingFloors() {
  const look = useLook()
  const [floor, setFloor] = useState('all')
  const highlight = useMemo(
    () =>
      floor === 'all'
        ? null
        : rooms.filter((room) => room.floor === floor).map(({ id }) => id),
    [floor]
  )
  const theme = useMemo(
    () => ({
      ...(look.mode === 'dark' ? darkSpatialTheme : lightSpatialTheme),
      background: look.mode === 'dark' ? '#101924' : '#f6f8fc',
      font: '600 13px system-ui, sans-serif',
      axisX: 'transparent',
      axisY: 'transparent',
      axisZ: 'transparent'
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Floor"
          options={[
            { value: 'all', label: 'All' },
            { value: 'Ground floor', label: 'Ground' },
            { value: 'First floor', label: 'First' },
            { value: 'Second floor', label: 'Second' }
          ]}
          value={floor}
          onChange={setFloor}
        />
      </div>
      {/* The view writes its projection into the last 24 pixels. Hide them here. */}
      <div className="surface" style={{ overflow: 'hidden' }}>
        <SpatialGraphView
          key={look.mode}
          style={{ height: 'calc(100% + 24px)' }}
          label="Rooms of a hospital on three floors"
          graph={building}
          binding={binding}
          defaultCamera={{ yaw: -1.05, pitch: 0.42 }}
          theme={theme}
          nodeRadius={9}
          nodeColor={({ layerId }) => look.tones[floors[layerId!].tone].stroke}
          highlight={highlight}
          wheel="with-modifier"
          onRenderer={(view) => {
            // Step back a little so that the names at the side fit, too.
            const space = window.innerWidth > 700 ? 1.12 : 1.45
            if (view)
              view.setCamera({ distance: view.getCamera().distance * space })
          }}
        />
      </div>
    </>
  )
}
