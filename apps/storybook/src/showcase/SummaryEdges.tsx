import { useMemo, useState } from 'react'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import {
  createCollapsedGraph,
  type CollapseEdgeGroup
} from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

const countries: Record<string, { at: [number, number]; cities: string }> = {
  Netherlands: { at: [-70, -200], cities: 'Amsterdam, Rotterdam' },
  Germany: {
    at: [90, -130],
    cities: 'Berlin, Hamburg, Frankfurt, Stuttgart, Munich'
  },
  France: { at: [-190, 20], cities: 'Paris, Marseille, Lyon, Strasbourg' },
  Switzerland: { at: [20, 50], cities: 'Zurich, Basel, Geneva' },
  Austria: { at: [235, 10], cities: 'Vienna, Salzburg, Innsbruck' },
  Italy: { at: [110, 190], cities: 'Milan, Venice, Rome' }
}
const directTrains =
  'Berlin–Paris, Frankfurt–Paris, Stuttgart–Paris, Munich–Paris, Frankfurt–Marseille, Berlin–Amsterdam, Frankfurt–Amsterdam, Paris–Amsterdam, Paris–Rotterdam, Paris–Zurich, Paris–Basel, Paris–Geneva, Paris–Milan, Hamburg–Zurich, Berlin–Basel, Frankfurt–Zurich, Munich–Zurich, Hamburg–Vienna, Berlin–Vienna, Frankfurt–Vienna, Munich–Vienna, Munich–Salzburg, Munich–Innsbruck, Zurich–Vienna, Zurich–Innsbruck, Zurich–Milan, Geneva–Milan, Vienna–Venice, Vienna–Rome, Munich–Venice, Munich–Rome'
    .split(', ')
    .map((train) => train.split('–'))

const cities = Object.entries(countries).flatMap(([country, { cities, at }]) =>
  cities.split(', ').map((city) => ({
    id: city,
    label: city,
    data: { country },
    position: { x: at[0], y: at[1] }
  }))
)
const network = createGraphStore({
  nodes: cities,
  edges: directTrains.map(([source, target]) => ({
    id: source + ' to ' + target,
    source,
    target,
    directed: false
  }))
})

// One node per country, one edge per pair of countries. The links behind each
// summary edge go into its data, so that a click can list them.
const behind = new Map<GraphId, string[]>()
const summaryId = ({ source, target }: CollapseEdgeGroup) =>
  source + ' and ' + target
const summary = createCollapsedGraph(network.snapshot(), {
  state: { collapsedGroupIds: Object.keys(countries) },
  getGroupId: (city) => city.data?.country,
  groupNodeId: (country) => country.id,
  groupNodeLabel: (country) => String(country.id),
  groupEdgeId: (group) => {
    behind.set(
      summaryId(group),
      group.edges.map(({ id }) => String(id))
    )
    return summaryId(group)
  },
  groupEdgeLabel: (group) => String(group.edges.length)
})

// Keep the numbers on the edges when the graph is small.
const rendererFactory = () =>
  new CanvasGraphRenderer({ labels: { edgeMinZoom: 0 } })

export function TrainsBehindEdges() {
  const look = useLook()
  const [selected, setSelected] = useState<GraphId>('Germany and France')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'country',
          appearance: { node: { ...look.tones.blue, radius: 30 } }
        }
      ],
      edges: [
        {
          id: 'trains',
          appearance: ({ id }: { id: GraphId }) => {
            const color = look.tones[id === selected ? 'amber' : 'gray']
            return {
              edge: {
                stroke: color.stroke,
                strokeWidth: 2 + (behind.get(id)?.length ?? 1) * 1.6
              },
              label: { backgroundFill: color.fill, backgroundPadding: 4 }
            }
          }
        }
      ]
    }),
    [look, selected]
  )
  const trains = behind.get(selected) ?? []

  return (
    <div className="split">
      <Graph
        className="surface"
        ariaLabel="Direct trains between countries"
        graph={summary}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        interactive={{ drag: false, hover: false, selection: false }}
        fitToViewOnLayout={{ padding: 36, extent: 'rendered' }}
        onEdgeClick={({ edgeId }) => setSelected(edgeId)}
      />
      <aside>
        <h2>{String(selected)}</h2>
        <p className="muted" role="status">
          {trains.length} direct {trains.length === 1 ? 'train' : 'trains'}
        </p>
        <ul className="plain">
          {trains.map((train) => (
            <li key={train}>{train}</li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
