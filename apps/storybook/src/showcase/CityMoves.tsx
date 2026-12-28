import { useMemo, useState } from 'react'
import { createFlowVisuals } from '@graphspotlight/engine'
import { createChordLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const tones: Record<string, Tone> = {
  Berlin: 'blue',
  Hamburg: 'teal',
  Cologne: 'violet',
  Munich: 'amber',
  Leipzig: 'red'
}
const cities = Object.keys(tones)
/** People who move from the city in the row to the one in the column. */
const people = [
  [0, 420, 260, 310, 640],
  [380, 0, 190, 170, 90],
  [410, 160, 0, 220, 70],
  [520, 140, 180, 0, 110],
  [330, 60, 50, 80, 0]
]
const graph = {
  nodes: cities.map((id) => ({ id, label: id, data: { tone: tones[id] } })),
  edges: cities.flatMap((source, row) =>
    cities.flatMap((target, column) =>
      people[row][column] > 0
        ? [
            {
              id: `${source} to ${target}`,
              source,
              target,
              data: { people: people[row][column] }
            }
          ]
        : []
    )
  )
}
const layout = createChordLayout({ value: 'people' })
const visuals = createFlowVisuals({ layout, opacity: 0.55 })

export function CityMoves() {
  const look = useLook()
  const [active, setActive] = useState<string | null>(null)
  const theme = useMemo(
    () => ({
      ...look.theme,
      label: { ...look.theme.label, placement: 'outside' as const }
    }),
    [look]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'city',
          appearance: ({ data }: { data?: { tone: Tone } }) => ({
            node: { fill: look.tones[data!.tone].stroke, strokeWidth: 0 }
          })
        }
      ]
    }),
    [look]
  )
  const row = cities.indexOf(active ?? '')
  const move = graph.edges.find(({ id }) => id === active)
  const sum = (values: number[]) => values.reduce((all, one) => all + one, 0)
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="People who move between five cities"
        graph={graph}
        layout={layout}
        visuals={visuals}
        theme={theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout
        onHoverChange={(target) =>
          setActive(
            target &&
              String(target.type === 'node' ? target.nodeId : target.edgeId)
          )
        }
      />
      <p className="status" role="status">
        {move
          ? `${move.id}: ${move.data.people} people`
          : row >= 0
            ? `${active}: ${sum(people[row])} leave, ${sum(people.map((from) => from[row]))} arrive`
            : 'More people move from Berlin to Leipzig than back.'}
      </p>
    </>
  )
}
