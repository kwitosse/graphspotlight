import { useRef, useState } from 'react'
import { createGraphStore } from '@graphspotlight/core'
import {
  attributeCoordinates,
  type SpatialBinding,
  type SpatialCamera,
  type SpatialRenderer
} from '@graphspotlight/spatial'
import { SpatialGraphView } from '@graphspotlight/spatial/react'

const store = createGraphStore({
  nodes: [{ id: 'api', attributes: { x: 0, y: 0, z: 0 } }]
})
const binding: SpatialBinding = {
  kind: 'xyz',
  units: 'm',
  coordinates: attributeCoordinates('x', 'y', 'z')
}

export function InspectSpatialCamera() {
  const renderer = useRef<SpatialRenderer | null>(null)
  const [controlled, setControlled] = useState<SpatialCamera>()
  const [last, setLast] = useState<SpatialCamera>()
  function steer() {
    const current = renderer.current?.getCamera()
    if (current) setControlled({ ...current, yaw: 1.25 })
  }
  return (
    <>
      <div className="catalog-controls">
        <button type="button" onClick={steer}>
          Set controlled yaw to 1.25
        </button>
        <button
          type="button"
          onClick={() => setLast(renderer.current?.getCamera())}
        >
          Read camera
        </button>
      </div>
      <SpatialGraphView
        graph={store}
        binding={binding}
        label="Camera-controlled spatial service"
        className="catalog-preview catalog-canvas"
        style={{ height: 300 }}
        defaultCamera={{ yaw: 0.5 }}
        camera={controlled}
        onCameraChange={(next) => {
          setLast(next)
          if (controlled) setControlled(next)
        }}
        theme={{ background: '#edf5f2' }}
        nodeRadius={14}
        nodeColor={() => '#137a67'}
        wheel="with-modifier"
        onRenderer={(instance) => {
          renderer.current = instance
        }}
      />
      <pre role="status" tabIndex={0}>
        {last ? JSON.stringify(last, null, 2) : 'Read the initial camera.'}
      </pre>
    </>
  )
}
