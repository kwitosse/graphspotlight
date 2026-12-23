import { useMemo, useState } from 'react'
import { analyzeKCore } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const people = {
  Ada: [-150, -70],
  Ben: [-60, -130],
  Chi: [40, -110],
  Dev: [70, -10],
  Eli: [-20, 50],
  Fay: [-130, 30],
  Gus: [-270, -110],
  Hana: [-260, 80],
  Ivo: [190, -90],
  Jun: [200, 40],
  Kim: [300, -20],
  Lou: [60, 140]
} as const
const messages = [
  'Ada Ben, Ada Chi, Ada Dev, Ada Eli, Ada Fay, Ben Chi, Ben Dev, Ben Eli',
  'Chi Dev, Chi Eli, Dev Eli, Fay Eli, Fay Ben, Hana Fay, Hana Ada, Gus Ada',
  'Ivo Chi, Ivo Dev, Jun Dev, Jun Ivo, Kim Jun, Lou Eli'
]
const graph = {
  nodes: Object.entries(people).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x, y }
  })),
  edges: messages
    .join(', ')
    .split(', ')
    .map((pair) => {
      const [source, target] = pair.split(' ')
      return { id: pair, source, target, directed: false }
    })
}

const { nodes, maxCore } = analyzeKCore(createGraphStore(graph).snapshot(), {
  projection: 'undirected'
})
const coreOf = new Map(nodes.map(({ nodeId, core }) => [nodeId, core]))
const tones: Tone[] = ['gray', 'gray', 'blue', 'violet', 'amber']

export function InnerCircle() {
  const look = useLook()
  const [k, setK] = useState(1)
  const styleRules = useMemo(
    () => ({
      nodes: tones.map((tone, core) => ({
        id: 'core-' + core,
        when: (node: { id: string | number }) => coreOf.get(node.id) === core,
        appearance: {
          node: { ...look.tones[tone], radius: 16 + core * 3 }
        }
      }))
    }),
    [look]
  )
  const inside = graph.nodes.filter(({ id }) => coreOf.get(id)! >= k)
  const viewFilters = useMemo(
    () => [
      {
        id: 'core',
        kind: 'node-filter' as const,
        predicate: (node: { id: string | number }) => coreOf.get(node.id)! >= k
      }
    ],
    [k]
  )

  return (
    <>
      <div className="toolbar">
        <label>
          Minimum contacts within the group
          <input
            type="range"
            min={1}
            max={maxCore}
            value={k}
            onChange={(event) => setK(event.target.valueAsNumber)}
          />
          <output>{k}</output>
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Who messages whom"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        viewFilters={viewFilters}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {inside.length} of {graph.nodes.length} people stay:{' '}
        {inside.map(({ id }) => id).join(', ')}
      </p>
    </>
  )
}
