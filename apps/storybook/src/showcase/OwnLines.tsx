import { useMemo } from 'react'
import { createObstacleRouter } from '@graphspotlight/layouts'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { useLook } from './look'

const place = (id: string, x: number, y: number) => ({
  id,
  label: id,
  position: { x, y }
})
const deliveries = {
  Bakery: ['Café', 'School', 'Hotel'],
  Dairy: ['Café', 'Hotel', 'Market'],
  Farm: ['School', 'Hotel', 'Market']
}
const graph = {
  nodes: [
    place('Bakery', 0, 54),
    place('Dairy', 0, 162),
    place('Farm', 0, 270),
    place('Café', 300, 0),
    place('School', 300, 108),
    place('Hotel', 300, 216),
    place('Market', 300, 324)
  ],
  edges: Object.entries(deliveries).flatMap(([source, targets]) =>
    targets.map((target) => ({
      id: source + ' to ' + target,
      source,
      target,
      directed: true
    }))
  )
}
const layoutOptions = {
  measureNodes: { padding: 6 },
  output: { edgeRoutes: 'required' as const }
}
const variants = [
  { ends: 'shared', title: 'Shared lines' },
  { ends: 'separate', title: 'A line for each edge' }
] as const

function Deliveries({ ends, title }: (typeof variants)[number]) {
  const look = useLook()
  const router = useMemo(
    () => createObstacleRouter({ clearance: 6, laneSpacing: 10, ends }),
    [ends]
  )
  const styleRules = useMemo(
    (): GraphStyleRules => ({
      nodes: [
        {
          id: 'place',
          appearance: ({ id }) => {
            const tone = look.tones[id in deliveries ? 'amber' : 'blue']
            return {
              node: {
                ...tone,
                shape: 'rounded-rect',
                fitLabel: { minWidth: 88, minHeight: 56 }
              },
              label: { backgroundFill: tone.fill }
            }
          }
        }
      ],
      edges: [{ id: 'delivery', appearance: { edge: { strokeWidth: 2 } } }]
    }),
    [look]
  )
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <Graph
        // Changing colors drops the routes, so start again in the other mode.
        key={look.mode}
        className="surface"
        ariaLabel={'Deliveries, ' + title.toLowerCase()}
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={router}
        layoutOptions={layoutOptions}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        onReady={(graph) =>
          graph.fitToView({ padding: 30, extent: 'rendered' })
        }
      />
    </section>
  )
}

export function OwnLines() {
  return (
    <div className="pair">
      {variants.map((variant) => (
        <Deliveries key={variant.ends} {...variant} />
      ))}
    </div>
  )
}
