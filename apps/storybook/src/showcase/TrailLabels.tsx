import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook } from './look'

// A phone shows the map upright and only the hours.
const upright = window.innerWidth < 600
const hut = (id: string, x: number, y: number) => ({
  id,
  label: id,
  position: upright ? { x: y * 0.7, y: x * 0.62 } : { x, y }
})
const graph = {
  nodes: [
    hut('Village', -330, 150),
    hut('Eagle Hut', -300, -110),
    hut('Blue Lake', -90, 20),
    hut('Summit', 40, -170),
    hut('Pine Lodge', 120, 160),
    hut('Glacier Hut', 260, -60),
    hut('Station', 380, 130)
  ],
  edges: [
    ['Village', 'Eagle Hut', 'Forest path 2 h'],
    ['Village', 'Blue Lake', 'River walk 3 h'],
    ['Eagle Hut', 'Blue Lake', 'Meadow trail 2 h'],
    ['Eagle Hut', 'Summit', 'North ridge 5 h'],
    ['Blue Lake', 'Summit', 'Steep climb 3 h'],
    ['Blue Lake', 'Pine Lodge', 'Mill trail 2 h'],
    ['Summit', 'Glacier Hut', 'Ice route 4 h'],
    ['Blue Lake', 'Glacier Hut', 'Goat track 5 h'],
    ['Glacier Hut', 'Pine Lodge', 'Rope bridge 3 h'],
    ['Pine Lodge', 'Station', 'Cart road 2 h'],
    ['Glacier Hut', 'Station', 'Old railway 3 h']
  ].map(([source, target, label]) => ({
    id: label,
    source,
    target,
    label: upright ? label.slice(-3) : label,
    directed: false
  }))
}

// Keep the labels on small screens, where the whole graph is zoomed out.
const rendererFactory = () =>
  new CanvasGraphRenderer({
    labels: { mode: 'automatic', minZoom: 0.3, edgeMinZoom: 0.3 }
  })

export function TrailLabels() {
  const look = useLook()
  const [rotation, setRotation] = useState<'along-edge' | 'none'>('along-edge')
  const styleRules = useMemo(
    () => ({
      nodes: [
        { id: 'hut', appearance: { node: { ...look.tones.amber, radius: 18 } } }
      ],
      edges: [
        {
          id: 'trail',
          appearance: {
            edge: {
              stroke: look.tones.teal.stroke,
              strokeWidth: 3,
              strokeDash: [9, 6]
            },
            label: {
              rotation,
              fontSize: 13,
              fontWeight: '500',
              backgroundPadding: 3
            }
          }
        }
      ]
    }),
    [look, rotation]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Trail names"
          options={[
            { value: 'along-edge', label: 'Along the trail' },
            { value: 'none', label: 'Level' }
          ]}
          value={rotation}
          onChange={setRotation}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Hiking trails between mountain huts"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
    </>
  )
}
