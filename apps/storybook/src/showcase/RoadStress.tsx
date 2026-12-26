import { useMemo } from 'react'
import { createStressLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

// Rounded road distances in kilometers. No city has a position.
const roads = {
  Hamburg: 'Bremen:125, Hanover:150, Berlin:290',
  Bremen: 'Hanover:125, Cologne:310',
  Berlin: 'Hanover:285, Leipzig:190, Dresden:195',
  Hanover: 'Cologne:290, Frankfurt:350, Leipzig:265',
  Cologne: 'Frankfurt:190',
  Leipzig: 'Dresden:115, Nuremberg:280, Frankfurt:390',
  Frankfurt: 'Stuttgart:205, Nuremberg:225',
  Stuttgart: 'Nuremberg:210, Munich:230',
  Nuremberg: 'Munich:170'
}
type Road = { km: number }
const edges = Object.entries(roads).flatMap(([source, list]) =>
  list.split(', ').map((entry) => {
    const [target, km] = entry.split(':')
    return {
      id: source + ' ' + target,
      source,
      target,
      label: km + ' km',
      directed: false,
      data: { km: Number(km) } as Road
    }
  })
)
const graph = {
  nodes: [
    ...new Set(edges.flatMap(({ source, target }) => [source, target]))
  ].map((id) => ({ id, label: id })),
  edges
}
const layout = createStressLayout<unknown, Road>({
  distance: 'km',
  linkDistance: 190
})
const rendererFactory = () =>
  new CanvasGraphRenderer<unknown, Road>({
    labels: { minZoom: 0, edgeMinZoom: 0.7 }
  })

export function RoadStress() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'city',
          appearance: {
            node: { ...look.tones.blue, radius: 13 },
            label: { fontSize: window.innerWidth < 700 ? 11 : 14 }
          }
        }
      ],
      edges: [
        {
          id: 'road',
          appearance: {
            edge: { strokeWidth: 2.5 },
            label: {
              fontSize: 11,
              fontWeight: '500',
              backgroundFill: look.theme.label.backgroundFill
            }
          }
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="German cities, placed by the length of the roads between them"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
      <p className="status" role="status">
        The layout knows only the distances. Which way is north is up to you.
      </p>
    </>
  )
}
