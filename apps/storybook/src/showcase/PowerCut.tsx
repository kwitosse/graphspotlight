import { useCallback, useState } from 'react'
import { captureSavedView, restoreSavedView } from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  createGraphAnnotationLayer,
  createGraphAnnotations,
  type GraphAnnotationsDocument
} from '@graphspotlight/renderer'
import { useLook } from './look'

const part = (id: string, x: number, y: number) => ({
  id,
  label: id,
  position: { x, y }
})
/** What hangs on which fuse in a flat. */
const graph = {
  nodes: [
    part('Fuse box', 0, -170),
    part('Fuse 1', -230, -70),
    part('Fuse 2', 0, -70),
    part('Fuse 3', 230, -70),
    part('Bedroom lamp', -290, 60),
    part('Heater', -170, 60),
    part('TV', -50, 60),
    part('Router', 50, 60),
    part('Fridge', 150, 60),
    part('Kettle', 230, 60),
    part('Toaster', 310, 60)
  ],
  edges: [
    'Fuse box>Fuse 1',
    'Fuse box>Fuse 2',
    'Fuse box>Fuse 3',
    'Fuse 1>Bedroom lamp',
    'Fuse 1>Heater',
    'Fuse 2>TV',
    'Fuse 2>Router',
    'Fuse 3>Fridge',
    'Fuse 3>Kettle',
    'Fuse 3>Toaster'
  ].map((id) => {
    const [source, target] = id.split('>') as [string, string]
    return { id, source, target }
  })
}
const notes: GraphAnnotationsDocument = {
  version: 1,
  annotations: [
    {
      id: 'dark',
      text: 'Kitchen: everything went dark',
      anchor: { type: 'world', position: { x: 230, y: 65 } },
      shape: { type: 'box', size: { width: 270, height: 100 } },
      color: '#b45309'
    },
    {
      id: 'cause',
      text: 'Switched on at 7:10',
      anchor: { type: 'world', position: { x: 165, y: 175 } },
      shape: { type: 'arrow', to: { type: 'node', id: 'Kettle' } },
      color: '#dc2626'
    },
    {
      id: 'todo',
      text: 'Tripped twice. Call Ana.',
      anchor: { type: 'node', id: 'Fuse 3' },
      screenOffset: { x: 90, y: -44 },
      color: '#1d4ed8'
    }
  ]
}

export function PowerCut() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [saved, setSaved] = useState<string>()
  const [status, setStatus] = useState('')
  const [registry] = useState(() => createGraphAnnotations(notes))

  const start = useCallback(
    (ready: GraphRef) => {
      const engine = ready.getEngine()!
      ready.getRenderer()!.addLayer(
        createGraphAnnotationLayer({
          id: 'notes',
          registry,
          sourceContext: () => ({
            source: engine.snapshot(),
            view: engine.viewSnapshot()
          }),
          makeRoom: true
        })
      )
      ready.fitToView({ extent: 'rendered', padding: 32, maxZoom: 1.3 })
      setView(ready)
    },
    [registry]
  )

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          data-primary
          disabled={!view}
          onClick={() => {
            const next = captureSavedView(view!.getEngine()!, {
              annotations: registry
            })
            // Plain JSON: put it in a file, a link or your database.
            setSaved(JSON.stringify(next))
            setStatus('Saved the view with its notes.')
          }}
        >
          Save view
        </button>
        <button
          type="button"
          onClick={() => {
            registry.replace([])
            setStatus('Removed all notes.')
          }}
        >
          Remove notes
        </button>
        <button
          type="button"
          disabled={!saved}
          onClick={() => {
            restoreSavedView(view!.getEngine()!, saved!, {
              annotations: registry
            })
            setStatus('Everything is back.')
          }}
        >
          Open saved view
        </button>
      </div>
      <Graph
        className="surface"
        ariaLabel="Fuses of a flat and what they power"
        graph={graph}
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        onReady={start}
      />
      <p className="status" role="status">
        {status || 'One box, one arrow and one note.'}
      </p>
    </>
  )
}
