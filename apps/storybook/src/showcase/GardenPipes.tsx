import { useEffect, useMemo, useRef, useState } from 'react'
import { createObstacleRouter } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphRef,
  type GraphStyleRules
} from '@graphspotlight/react'
import { useLook, type Tone } from './look'

interface Place {
  tone: Tone
  radius: number
  shape?: 'square'
}
// A phone shows the garden from top to bottom.
const upright = window.innerWidth < 600
const place = (id: string, x: number, y: number, data: Place) => ({
  id,
  label: id,
  position: upright ? { x: y * 0.75, y: x * 0.66 } : { x, y },
  data
})
const tap: Place = { tone: 'blue', radius: 24 }
const bed: Place = { tone: 'amber', radius: 24, shape: 'square' }
const graph = {
  nodes: [
    place('Water tap', -380, 0, tap),
    place('Roses', 60, -200, bed),
    place('Tomatoes', 380, -100, bed),
    place('Herbs', 380, 90, bed),
    place('Strawberries', 60, 200, bed),
    // Nothing connects to these three, so they are only in the way.
    place('Pond', -30, 0, { tone: 'teal', radius: 52 }),
    place('Oak tree', 210, -10, { tone: 'gray', radius: 34 }),
    place('Shed', -210, -110, { tone: 'gray', radius: 34, shape: 'square' })
  ],
  edges: ['Roses', 'Tomatoes', 'Herbs', 'Strawberries'].map((target) => ({
    id: 'Pipe to ' + target,
    source: 'Water tap',
    target,
    directed: true
  }))
}
const layoutOptions = {
  // Leave room for the names below the places.
  measureNodes: { padding: upright ? 26 : 34 },
  output: { edgeRoutes: 'required' as const }
}

export function GardenPipes() {
  const look = useLook()
  const view = useRef<GraphRef<Place>>(null)
  const [separate, setSeparate] = useState(true)
  const router = useMemo(
    () =>
      createObstacleRouter({
        clearance: 4,
        ends: separate ? 'separate' : 'shared'
      }),
    [separate]
  )
  useEffect(() => () => router.dispose(), [router])

  const styleRules = useMemo(
    (): GraphStyleRules<Place> => ({
      nodes: [
        {
          id: 'place',
          appearance: ({ data }) => ({
            node: {
              ...look.tones[data!.tone],
              radius: data!.radius,
              shape: data!.shape
            }
          })
        }
      ],
      edges: [
        {
          id: 'pipe',
          appearance: {
            edge: { stroke: look.tones.blue.stroke, strokeWidth: 4 }
          }
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={separate}
            onChange={(event) => setSeparate(event.target.checked)}
          />{' '}
          Give each pipe its own line
        </label>
      </div>
      <Graph
        // Changing colors drops the routes, so start again in the other mode.
        key={look.mode + String(separate)}
        ref={view}
        className="surface"
        ariaLabel="Water pipes in a garden"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={router}
        layoutOptions={layoutOptions}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onReady={(graph) =>
          graph.fitToView({ padding: 40, extent: 'rendered' })
        }
        onNodeDragEnd={() => void view.current?.runLayout(layoutOptions)}
      />
    </>
  )
}
