import { useMemo, useState } from 'react'
import {
  createAnalysisStyles,
  createDegreeMetrics,
  estimateBetweenness,
  optimizeModularity
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

// Who spent time together outside the lessons. Wayne Zachary, 1977.
const friends: Record<number, string> = {
  1: '2 3 4 5 6 7 8 9 11 12 13 14 18 20 22 32',
  2: '3 4 8 14 18 20 22 31',
  3: '4 8 9 10 14 28 29 33',
  4: '8 13 14',
  5: '7 11',
  6: '7 11 17',
  7: '17',
  9: '31 33 34',
  10: '34',
  14: '34',
  15: '33 34',
  16: '33 34',
  19: '33 34',
  20: '34',
  21: '33 34',
  23: '33 34',
  24: '26 28 30 33 34',
  25: '26 28 32',
  26: '32',
  27: '30 34',
  28: '34',
  29: '32 34',
  30: '33 34',
  31: '33 34',
  32: '33 34',
  33: '34'
}
const graph = {
  // The first nodes get their label first. The study only numbered the others.
  nodes: [
    { id: 1, label: 'Instructor' },
    { id: 34, label: 'President' },
    ...Array.from({ length: 32 }, (_, index) => ({
      id: index + 2,
      label: String(index + 2)
    }))
  ],
  edges: Object.entries(friends).flatMap(([source, others]) =>
    others.split(' ').map((target) => ({
      id: source + '-' + target,
      source: Number(source),
      target: Number(target),
      directed: false
    }))
  )
}
const nameOf = (id: string | number) =>
  graph.nodes.find((node) => node.id === id)!.label
const layout = createForceLayout({
  linkDistance: 70,
  chargeStrength: -420,
  collisionRadius: 30
})

const snapshot = createGraphStore(graph).snapshot()
const { communities } = optimizeModularity(snapshot, {
  projection: 'undirected'
})
const sizes = {
  routes: estimateBetweenness(snapshot).scores.map(
    ({ nodeId, betweenness }) => [nodeId, betweenness] as const
  ),
  friends: createDegreeMetrics(snapshot).map(
    ({ nodeId, outDegree }) => [nodeId, outDegree] as const
  )
}
type Measure = keyof typeof sizes

export function KarateClub() {
  const look = useLook()
  const [measure, setMeasure] = useState<Measure>('routes')
  const { styleRules, legend } = useMemo(
    () =>
      createAnalysisStyles({
        groups: communities,
        sizes: sizes[measure],
        radius: [6, 26],
        colorScheme: look.mode
      }),
    [measure, look]
  )
  const [first, second] = [...sizes[measure]].sort((a, b) => b[1] - a[1])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Size shows"
          value={measure}
          onChange={setMeasure}
          options={[
            { value: 'routes', label: 'Go-betweens' },
            { value: 'friends', label: 'Friends' }
          ]}
        />
        <ul className="legend">
          {legend.map(({ color, nodeIds }, index) => (
            <li key={color}>
              <i style={{ background: color, borderColor: color }} />
              Group {index + 1} ({nodeIds.length})
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Friendships in a karate club"
        graph={graph}
        layout={layout}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false }}
        highlightNeighbors
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {measure === 'routes'
          ? 'Most shortest routes run through: '
          : 'Most friends: '}
        {nameOf(first![0])} and {nameOf(second![0])}
      </p>
    </>
  )
}
