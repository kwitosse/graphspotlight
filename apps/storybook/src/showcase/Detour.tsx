import { useMemo, useState } from 'react'
import { weightedShortestPath } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const towns = {
  Munich: [20, -94],
  Salzburg: [115, -85],
  Bregenz: [-75, -63],
  Zurich: [-165, -54],
  Innsbruck: [25, -40],
  Chur: [-80, -9],
  Bellinzona: [-125, 40],
  Bolzano: [40, 13],
  Villach: [150, -22],
  Udine: [155, 31],
  Venice: [105, 67],
  Verona: [20, 76],
  Milan: [-85, 90]
} as const
// Rough driving time in minutes.
const roads = [
  ['Munich', 'Bregenz', 120],
  ['Munich', 'Innsbruck', 115],
  ['Munich', 'Salzburg', 95],
  ['Bregenz', 'Zurich', 85],
  ['Bregenz', 'Innsbruck', 130],
  ['Bregenz', 'Chur', 60],
  ['Chur', 'Bellinzona', 80],
  ['Zurich', 'Bellinzona', 135],
  ['Bellinzona', 'Milan', 85],
  ['Innsbruck', 'Bolzano', 85],
  ['Bolzano', 'Verona', 95],
  ['Verona', 'Milan', 100],
  ['Salzburg', 'Villach', 110],
  ['Villach', 'Udine', 70],
  ['Udine', 'Venice', 85],
  ['Venice', 'Verona', 75]
] as const

const time = (minutes: number) =>
  Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ' h'

// Phones are tall, so the map is stretched there.
const stretch = window.innerWidth < 700 ? { x: 0.75, y: 1.7 } : { x: 1, y: 1 }

const graph = {
  nodes: Object.entries(towns).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x * stretch.x, y: y * stretch.y }
  })),
  edges: roads.map(([source, target, minutes]) => ({
    id: source + '-' + target,
    source,
    target,
    label: time(minutes),
    directed: false,
    data: { minutes }
  }))
}

export function AlpineRoute() {
  const look = useLook()
  const [closed, setClosed] = useState<readonly (string | number)[]>([])

  const route = useMemo(() => {
    const open = graph.edges.filter(({ id }) => !closed.includes(id))
    return weightedShortestPath(
      createGraphStore({ ...graph, edges: open }).snapshot(),
      'Munich',
      'Milan',
      { weight: ({ data }) => data!.minutes }
    )
  }, [closed])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'route',
          appearance: ({ id }: { id: string | number }) => {
            const end = id === 'Munich' || id === 'Milan'
            const onRoute = route?.nodeIds.includes(id)
            return {
              node: {
                ...look.tones[end ? 'teal' : onRoute ? 'blue' : 'gray'],
                radius: end ? 12 : 8
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'route',
          when: ({ id }: { id: string | number }) =>
            Boolean(route?.edgeIds.includes(id)),
          appearance: {
            edge: { stroke: look.tones.blue.stroke, strokeWidth: 6 }
          }
        },
        {
          id: 'closed',
          when: ({ id }: { id: string | number }) => closed.includes(id),
          appearance: {
            edge: {
              stroke: look.tones.red.stroke,
              strokeWidth: 3,
              strokeDash: [2, 3]
            },
            label: { fill: look.tones.red.stroke }
          }
        }
      ]
    }),
    [look, route, closed]
  )

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Roads across the Alps from Munich to Milan"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onEdgeClick={({ edgeId }) =>
          setClosed((ids) =>
            ids.includes(edgeId)
              ? ids.filter((id) => id !== edgeId)
              : [...ids, edgeId]
          )
        }
      />
      <p className="status" role="status">
        {route
          ? 'Munich to Milan in ' +
            time(route.totalWeight) +
            ' via ' +
            route.nodeIds.slice(1, -1).join(', ')
          : 'No open road leads to Milan. Click a red road to open it again.'}
      </p>
    </>
  )
}
