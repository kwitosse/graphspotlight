import { useCallback, useMemo, useRef, useState } from 'react'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer,
  type EdgeBundlingController
} from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

// A phone shows the map from top to bottom.
const upright = window.innerWidth < 600
const regions: [Tone, number, number, string][] = [
  ['blue', -420, -150, 'New York,Chicago,Toronto,Miami,Denver,Seattle,Boston'],
  ['amber', -365, 170, 'Lima,Bogota,Santiago,Quito,Rio,La Paz,Caracas'],
  ['violet', 85, -170, 'London,Paris,Berlin,Rome,Madrid,Vienna,Oslo'],
  ['red', 140, 150, 'Cairo,Lagos,Nairobi,Accra,Dakar,Tunis,Luanda'],
  ['teal', 450, -110, 'Tokyo,Seoul,Delhi,Bangkok,Dubai,Hanoi,Manila']
]
// Lines join when they start and end in the same squares of this size.
const cellSize = upright ? 118 : 236
const cities = regions.map(([tone, x, y, names]) =>
  names.split(',').map((id, index, all) => {
    // The first city sits in the middle of its region.
    const angle = (index / (all.length - 1)) * 2 * Math.PI
    const spread = index ? 82 : 0
    const left = x + Math.cos(angle) * spread
    const top = y + Math.sin(angle) * spread
    return {
      id,
      label: id,
      position: upright ? { x: top, y: left } : { x: left, y: top },
      data: { tone }
    }
  })
)
// Every city flies to two cities in each neighboring region.
const flights = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
  [2, 4],
  [3, 4]
].flatMap(([from, to]) =>
  cities[from].flatMap(({ id }, index) =>
    [index, index + 3].map((other) => {
      const target = cities[to][other % cities[to].length].id
      return { id: id + ' to ' + target, source: id, target, directed: false }
    })
  )
)
const graph = { nodes: cities.flat(), edges: flights }

export function FlightBundles() {
  const look = useLook()
  const renderer = useRef<EdgeBundlingController>()
  const [bundled, setBundled] = useState(true)
  const rendererFactory = useCallback(
    () =>
      (renderer.current = createEdgeBundlingRenderer(
        new CanvasGraphRenderer<{ tone: Tone }>(),
        { enabled: true, cellSize, minLength: 40 }
      )),
    []
  )
  const styleRules = useMemo(
    (): GraphStyleRules<{ tone: Tone }> => ({
      nodes: [
        {
          id: 'city',
          appearance: ({ data }) => ({
            node: { ...look.tones[data!.tone], radius: 9 }
          })
        }
      ],
      edges: [
        {
          id: 'flight',
          appearance: { edge: { strokeWidth: 1.2, opacity: 0.55 } }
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
            checked={bundled}
            onChange={({ target }) => {
              setBundled(target.checked)
              renderer.current?.setEdgeBundling({
                enabled: target.checked,
                cellSize,
                minLength: 40
              })
            }}
          />
          Bundle the flights
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Flights between five continents"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
