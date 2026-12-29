import { useState } from 'react'
import {
  Graph,
  GraphControls,
  GraphEdgeContent,
  GraphEdgeLine,
  type GraphEdgeLineItem,
  type GraphEdgeLineProps
} from '@graphspotlight/react'

interface Track {
  readonly kind: 'railway' | 'ferry' | 'road'
  readonly minutes: number
}

// Invented connections between invented towns.
const towns = [
  { id: 'Altsee', x: 0, y: 0 },
  { id: 'Birkow', x: 260, y: -90 },
  { id: 'Corvin', x: 260, y: 90 },
  { id: 'Dorna', x: 540, y: 0 },
  { id: 'Eskil', x: 780, y: -100 },
  { id: 'Fjelva', x: 780, y: 100 }
]
const ways: [string, string, Track['kind'], number][] = [
  ['Altsee', 'Birkow', 'railway', 42],
  ['Altsee', 'Corvin', 'ferry', 75],
  ['Birkow', 'Dorna', 'railway', 38],
  ['Corvin', 'Dorna', 'road', 55],
  ['Dorna', 'Eskil', 'ferry', 90],
  ['Dorna', 'Fjelva', 'railway', 31]
]
// A phone shows the map from top to bottom.
const isNarrow = window.innerWidth < 600
const graph = {
  nodes: towns.map(({ id, x, y }) => ({
    id,
    label: id,
    position: isNarrow ? { x: y * 2.2, y: x } : { x, y }
  })),
  edges: ways.map(([source, target, kind, minutes]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    data: { kind, minutes }
  }))
}

/** Rails with sleepers, along the course that the graph found. */
function Railway({ path, selected }: GraphEdgeLineItem<Track>) {
  const color = selected ? '#b91c1c' : '#334155'
  return (
    <g fill="none">
      <path d={path} stroke={color} strokeWidth={7} />
      <path d={path} stroke="#f8fafc" strokeWidth={4} strokeDasharray="10 10" />
    </g>
  )
}

/** A wave from one town to the other, with a course of its own. */
function Ferry({
  sourcePoint,
  targetPoint,
  middlePoint,
  selected
}: GraphEdgeLineItem<Track>) {
  const [dx, dy] = [
    targetPoint.x - sourcePoint.x,
    targetPoint.y - sourcePoint.y
  ]
  const length = Math.hypot(dx, dy)
  const waves = Math.max(1, Math.round(length / 24))
  const wave = `q ${length / waves / 4} -7 ${length / waves / 2} 0 t ${length / waves / 2} 0 `
  return (
    <path
      d={`M ${-length / 2} 0 ${wave.repeat(waves)}`}
      transform={`translate(${middlePoint.x} ${middlePoint.y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
      fill="none"
      stroke={selected ? '#b91c1c' : '#0284c7'}
      strokeWidth={3}
    />
  )
}

const drawings = { railway: Railway, ferry: Ferry }
const line: GraphEdgeLineProps<unknown, Track>['children'] = (edge) => {
  const Drawing = drawings[edge.data!.kind as keyof typeof drawings]
  return <Drawing {...edge} />
}

/** Own lines as SVG, with ordinary HTML on them. The graph draws the roads. */
export function Journeys({
  view
}: Pick<GraphEdgeLineProps<unknown, Track>, 'view'>) {
  const [trip, setTrip] = useState('Choose a connection')
  return (
    <>
      <Graph<unknown, Track>
        graph={graph}
        ariaLabel="Connections between towns"
        style={{ width: '100%', height: 420 }}
      >
        <GraphEdgeLine<unknown, Track>
          view={view}
          when={(edge) => edge.data?.kind !== 'road'}
          minZoom={0.2}
        >
          {line}
        </GraphEdgeLine>
        <GraphEdgeContent<unknown, Track> fixedSize>
          {({ id, data }) => (
            <button
              type="button"
              aria-label={`Take ${id}`}
              onClick={() => setTrip(`${id}: ${data!.minutes} minutes`)}
            >
              {data!.minutes} min
            </button>
          )}
        </GraphEdgeContent>
        <GraphControls />
      </Graph>
      <output aria-label="Trip">{trip}</output>
    </>
  )
}
