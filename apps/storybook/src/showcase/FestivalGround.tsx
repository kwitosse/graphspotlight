import { useCallback, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  createGraphAnnotationLayer,
  createGraphAnnotations,
  type GraphAnnotationsDocument
} from '@graphspotlight/renderer'
import { useLook } from './look'

const place = (id: string, x: number, y: number) => ({
  id,
  label: id,
  position: { x, y }
})
/** The stands of a festival and the cables between them. */
const graph = {
  nodes: [
    place('Generator', -300, -60),
    place('Stage', 40, -120),
    place('Bar', 280, -60),
    place('First aid', 260, 130),
    place('Tickets', -290, 140)
  ],
  edges: [
    { id: 'music', source: 'Generator', target: 'Stage' },
    { id: 'drinks', source: 'Stage', target: 'Bar' },
    { id: 'light', source: 'Bar', target: 'First aid' }
  ]
}
/** 10 graph units are one meter. */
const meters = (length: number) => `${Math.round(length / 10)} m`

const drawings: GraphAnnotationsDocument = {
  version: 1,
  annotations: [
    {
      id: 'cable',
      text: '',
      anchor: { type: 'node', id: 'Generator' },
      shape: { type: 'distance', to: { type: 'node', id: 'Tickets' } },
      color: '#1d4ed8'
    },
    {
      id: 'help',
      text: '',
      anchor: { type: 'node', id: 'Stage' },
      shape: { type: 'distance', to: { type: 'node', id: 'First aid' } },
      color: '#1d4ed8'
    },
    {
      id: 'mud',
      text: 'Mud after rain',
      anchor: { type: 'world', position: { x: 20, y: 150 } },
      shape: { type: 'ellipse', size: { width: 190, height: 90 } },
      color: '#b45309'
    },
    {
      id: 'loud',
      text: 'Too loud for tents',
      anchor: { type: 'node', id: 'Stage' },
      // Points count from the stage, so the area moves along with it.
      shape: {
        type: 'polygon',
        points: [
          { x: -110, y: -60 },
          { x: 110, y: -60 },
          { x: 70, y: 70 },
          { x: -70, y: 70 }
        ]
      },
      color: '#dc2626'
    },
    {
      id: 'path',
      text: 'Way in',
      anchor: { type: 'world', position: { x: -290, y: 190 } },
      shape: {
        type: 'freehand',
        points: [
          { x: 0, y: 10 },
          { x: 60, y: 45 },
          { x: 150, y: 20 },
          { x: 240, y: 45 },
          { x: 340, y: 50 },
          { x: 440, y: 10 },
          { x: 500, y: -20 }
        ]
      },
      color: '#15803d'
    }
  ]
}

export function FestivalGround() {
  const look = useLook()
  const [registry] = useState(() => createGraphAnnotations(drawings))

  const start = useCallback(
    (ready: GraphRef) => {
      const engine = ready.getEngine()!
      ready.getRenderer()!.addLayer(
        createGraphAnnotationLayer({
          id: 'drawings',
          registry,
          sourceContext: () => ({
            source: engine.snapshot(),
            view: engine.viewSnapshot()
          }),
          formatDistance: ({ length }) => meters(length),
          makeRoom: true
        })
      )
      ready.fitToView({ extent: 'rendered', padding: 24, maxZoom: 1.3 })
    },
    [registry]
  )

  return (
    <Graph
      className="surface"
      ariaLabel="Stands of a festival with cables, areas and distances"
      graph={graph}
      layout={null}
      theme={look.theme}
      interactionStyles={look.interactionStyles}
      onReady={start}
    />
  )
}
