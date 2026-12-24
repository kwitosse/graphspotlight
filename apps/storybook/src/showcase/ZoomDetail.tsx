import { useMemo, useRef, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

/** Longitude, latitude and million passengers a year. */
const airports: [
  code: string,
  city: string,
  lon: number,
  lat: number,
  millions: number
][] = [
  ['LHR', 'London', -0.5, 51.5, 84],
  ['CDG', 'Paris', 2.5, 49, 70],
  ['AMS', 'Amsterdam', 4.8, 52.3, 67],
  ['FRA', 'Frankfurt', 8.6, 50, 62],
  ['MUC', 'Munich', 11.8, 48.4, 42],
  ['ZRH', 'Zurich', 8.5, 47.5, 31],
  ['MAD', 'Madrid', -3.6, 40.5, 66],
  ['BCN', 'Barcelona', 2.1, 41.3, 55],
  ['LIS', 'Lisbon', -9.1, 38.8, 35],
  ['FCO', 'Rome', 12.2, 41.8, 49],
  ['ATH', 'Athens', 23.9, 37.9, 32],
  ['VIE', 'Vienna', 16.6, 48.1, 32],
  ['WAW', 'Warsaw', 21, 52.2, 21],
  ['CPH', 'Copenhagen', 12.7, 55.6, 30],
  ['ARN', 'Stockholm', 17.9, 59.7, 23],
  ['OSL', 'Oslo', 11.1, 60.2, 26],
  ['DUB', 'Dublin', -6.3, 53.4, 34]
]
const routes =
  'DUB-LHR LHR-AMS LHR-CDG LHR-FRA AMS-FRA CDG-FRA FRA-MUC FRA-ZRH ZRH-MUC MUC-VIE ' +
  'VIE-WAW AMS-CPH CPH-OSL CPH-ARN CPH-WAW CDG-MAD CDG-BCN MAD-LIS MAD-BCN ZRH-FCO ' +
  'MUC-FCO FCO-ATH VIE-ATH CDG-ZRH BCN-FCO'
const graphWith = (label: (airport: (typeof airports)[number]) => string) => ({
  nodes: airports.map((airport) => ({
    id: airport[0],
    label: label(airport),
    position: { x: airport[2] * 34, y: airport[3] * -46 },
    data: { millions: airport[4] }
  })),
  edges: routes.split(' ').map((route) => {
    const [source, target] = route.split('-')
    return { id: route, source, target, directed: false }
  })
})
// The same airports with short and with full labels.
const overview = graphWith(([code]) => code)
const detail = graphWith(
  ([code, city, , , millions]) =>
    `${city} (${code})\n${millions} million passengers`
)

// Keep the labels on small screens, where the whole graph is zoomed out.
const rendererFactory = () =>
  new CanvasGraphRenderer<{ millions: number }>({
    labels: { mode: 'automatic', minZoom: 0.2 }
  })

export function ZoomDetail() {
  const look = useLook()
  const view = useRef<GraphRef<{ millions: number }>>(null)
  const [zoom, setZoom] = useState(1)
  const close = zoom >= 1.6

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'size',
          appearance: ({ data }: { data?: { millions: number } }) => ({
            node: {
              ...look.tones.violet,
              radius: 5 + Math.sqrt(data!.millions) * 1.9
            }
          })
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <label>
          Zoom
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.1}
            value={zoom}
            onChange={(event) =>
              view.current?.centerOnNode('FRA', {
                zoom: event.target.valueAsNumber
              })
            }
          />
        </label>
      </div>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="Flights between European airports"
        graph={close ? detail : overview}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
        onViewportChange={(viewport) => setZoom(viewport.zoom)}
      />
      <p className="status" role="status">
        {close
          ? 'Close up: city, code and passengers.'
          : 'From far away: airport codes only.'}
      </p>
    </>
  )
}
