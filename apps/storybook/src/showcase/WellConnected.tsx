import { useMemo, useState } from 'react'
import {
  analyzeClustering,
  eigenvectorCentrality
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { createColorStyleScale } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook } from './look'

const friends = [
  // A choir where nearly everyone knows everyone.
  'Ada-Ben Ada-Cleo Ada-Dan Ada-Eve Ben-Cleo Ben-Dan Ben-Eve Cleo-Dan Dan-Eve',
  // Olga knows many people who do not know each other.
  'Olga-Pia Olga-Quin Olga-Rosa Olga-Sam Olga-Tom Olga-Uma Olga-Dan',
  'Fay-Gus Fay-Hal Gus-Hal Hal-Pia Ivo-Ada Ivo-Ben'
]
  .join(' ')
  .split(' ')
const graph = {
  nodes: [...new Set(friends.flatMap((pair) => pair.split('-')))].map((id) => ({
    id,
    label: id
  })),
  edges: friends.map((id) => {
    const [source, target] = id.split('-')
    return { id, source, target, directed: false }
  })
}
const layout = createForceLayout({
  linkDistance: 90,
  chargeStrength: -420,
  collisionRadius: 38
})

const snapshot = createGraphStore(graph).snapshot()
const values = {
  circle: new Map(
    analyzeClustering(snapshot, { projection: 'undirected' }).nodes.map(
      ({ nodeId, coefficient }) => [nodeId, coefficient]
    )
  ),
  important: new Map(
    eigenvectorCentrality(snapshot).scores.map(({ nodeId, score }) => [
      nodeId,
      score
    ])
  )
}
type Question = keyof typeof values

export function WellConnected() {
  const look = useLook()
  const [question, setQuestion] = useState<Question>('important')
  const [picked, setPicked] = useState<GraphId>('Olga')
  const styleRules = useMemo(() => {
    const { gray, violet } = look.tones
    const colors = createColorStyleScale({
      domain: [0, Math.max(...values[question].values())],
      range: [gray.fill, violet.stroke],
      missing: gray.fill
    })
    return {
      nodes: [
        {
          id: 'answer',
          appearance: ({ id }: { id: GraphId }) => ({
            node: {
              radius: id === picked ? 19 : 14,
              fill: colors.map(values[question].get(id)),
              stroke: violet.stroke,
              strokeWidth: id === picked ? 4 : 1.5
            }
          })
        }
      ]
    }
  }, [look, question, picked])
  const count = graph.edges.filter(
    ({ source, target }) => source === picked || target === picked
  ).length
  const rank =
    1 +
    [...values.important.values()].filter(
      (score) => score > values.important.get(picked)!
    ).length

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Color shows"
          value={question}
          onChange={setQuestion}
          options={[
            { value: 'important', label: 'Important friends' },
            { value: 'circle', label: 'Friends know each other' }
          ]}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Friendships"
        graph={graph}
        layout={layout}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setPicked(nodeId)}
      />
      <p className="status" role="status">
        {picked} has {count} {count === 1 ? 'friend' : 'friends'}.{' '}
        {question === 'important'
          ? 'Rank ' +
            rank +
            ' of ' +
            graph.nodes.length +
            ' by important friends'
          : Math.round(values.circle.get(picked)! * 100) +
            ' % of their pairs know each other'}
      </p>
    </>
  )
}
