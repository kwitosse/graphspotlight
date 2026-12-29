import { useMemo, useState } from 'react'
import { connectNodes } from '@graphspotlight/analytics'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const villages: Record<string, readonly [x: number, y: number]> = {
  Ashby: [0, 0],
  Birch: [170, -60],
  Cove: [350, -20],
  Dale: [70, 130],
  Mill: [200, 90],
  Elm: [330, 140],
  Ford: [20, 270],
  Glen: [180, 230],
  Hill: [350, 280]
}
const roads = [
  'Ashby-Birch-9 Birch-Cove-10 Ashby-Dale-8 Birch-Mill-5 Cove-Mill-7',
  'Cove-Elm-9 Dale-Mill-6 Mill-Elm-5 Dale-Ford-8 Mill-Glen-7 Ford-Glen-9',
  'Glen-Hill-9 Elm-Hill-8 Elm-Glen-10'
]
  .join(' ')
  .split(' ')
  .map((road) => road.split('-'))
const graph = {
  nodes: Object.entries(villages).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x, y }
  })),
  edges: roads.map(([source, target, km]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: false,
    label: `${km} km`,
    data: { km: Number(km) }
  }))
}
const snapshot = createGraphStore<unknown, { km: number }>(graph).snapshot()

const list = new Intl.ListFormat('en')

export function ConnectVillages() {
  const look = useLook()
  const [chosen, setChosen] = useState<readonly GraphId[]>([
    'Ashby',
    'Cove',
    'Hill'
  ])
  const cable = useMemo(
    () => connectNodes(snapshot, chosen, { weight: ({ data }) => data!.km })!,
    [chosen]
  )
  const styleRules = useMemo(() => {
    const { gray, blue } = look.tones
    return {
      nodes: [
        {
          id: 'village',
          appearance: ({ id }: { id: GraphId }) => {
            const isChosen = chosen.includes(id)
            const isPassed = cable.nodeIds.includes(id)
            return {
              node: {
                radius: isChosen ? 17 : 12,
                fill: isChosen ? blue.stroke : gray.fill,
                stroke: isChosen || isPassed ? blue.stroke : gray.stroke,
                strokeWidth: isPassed ? 3 : 1.5
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'cable',
          appearance: ({ id }: { id: GraphId }) => ({
            edge: cable.edgeIds.includes(id)
              ? { stroke: blue.stroke, strokeWidth: 5 }
              : { stroke: gray.stroke, strokeWidth: 1.5 }
          })
        }
      ]
    }
  }, [look, chosen, cable])
  const between = cable.nodeIds.filter((id) => !chosen.includes(id))

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Villages and the roads between them"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onNodeClick={({ nodeId }) =>
          setChosen(
            chosen.includes(nodeId)
              ? chosen.filter((id) => id !== nodeId)
              : [...chosen, nodeId]
          )
        }
      />
      <p className="status" role="status">
        {chosen.length < 2
          ? 'Choose at least two villages.'
          : `${cable.totalWeight} km of cable connect ${chosen.length} villages` +
            (between.length > 0
              ? `, through ${list.format(between.map(String))}.`
              : '.')}
      </p>
    </>
  )
}
