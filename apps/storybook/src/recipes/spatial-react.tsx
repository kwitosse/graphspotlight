import { useMemo, useRef, useState } from 'react'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import {
  attributeCoordinates,
  type SpatialBinding,
  type SpatialRenderer
} from '@graphspotlight/spatial'
import { SpatialGraphView } from '@graphspotlight/spatial/react'

export function InspectSpatialSelection() {
  const store = useMemo(
    () =>
      createGraphStore({
        nodes: [
          {
            id: 'gateway',
            label: 'Gateway',
            attributes: { x: -90, y: 0, z: 40 }
          },
          {
            id: 'archive',
            label: 'Archive',
            attributes: { x: 90, y: 0, z: -40 }
          }
        ],
        edges: [{ id: 'replicates', source: 'gateway', target: 'archive' }]
      }),
    []
  )
  const binding = useMemo<SpatialBinding>(
    () => ({
      kind: 'xyz',
      units: 'm',
      coordinates: attributeCoordinates('x', 'y', 'z')
    }),
    []
  )
  const renderer = useRef<SpatialRenderer | null>(null)
  const [selection, setSelection] = useState<GraphId | null>(null)
  const [readback, setReadback] = useState('No item read')
  return (
    <>
      <div className="catalog-controls">
        <button type="button" onClick={() => setSelection('gateway')}>
          Select Gateway
        </button>
        <button
          type="button"
          onClick={() =>
            setReadback(renderer.current?.getSelection()?.label ?? 'None')
          }
        >
          Read renderer selection
        </button>
        <button
          type="button"
          onClick={() => {
            setSelection(null)
            setReadback('No item read')
          }}
        >
          Reset selection
        </button>
      </div>
      <SpatialGraphView
        graph={store}
        binding={binding}
        label="Spatial replication route"
        className="catalog-preview catalog-canvas"
        selectedId={selection}
        highlight={selection === null ? null : [selection]}
        onSelectionChange={(node) => setSelection(node?.id ?? null)}
        onRenderer={(instance) => {
          renderer.current = instance
        }}
      />
      <p role="status" className="result">
        {readback}
      </p>
    </>
  )
}
