import { useMemo, useState } from 'react'
import { traverseNeighborhood } from '@graphspotlight/analytics'
import { createGraphStore, type RawNode } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const friends = {
  Maya: 'Leo Nora Sam Ines',
  Leo: 'Otto Pia',
  Nora: 'Pia Ravi',
  Sam: 'Tess Hugo',
  Ines: 'Hugo Vera',
  Otto: 'Finn',
  Pia: 'Gwen',
  Ravi: 'Gwen Zack',
  Tess: 'Zack Yara',
  Hugo: 'Jo',
  Vera: 'Jo Kira'
}
const edges = Object.entries(friends).flatMap(([source, others]) =>
  others.split(' ').map((target) => ({
    id: source + ' and ' + target,
    source,
    target,
    directed: false
  }))
)
const people = [
  ...new Set(edges.flatMap(({ source, target }) => [source, target]))
]
const snapshot = createGraphStore({
  nodes: people.map((id) => ({ id })),
  edges
}).snapshot()

// Phones are tall and screens are wide, so the rings are stretched to fit.
const stretch = window.innerWidth < 700 ? [72, 86] : [92, 50]

/** Counts the steps to everyone and gives each branch its own slice. */
function arrangeAround(center: string) {
  const { visits } = traverseNeighborhood(snapshot, center, {
    direction: 'both',
    maxDepth: 10
  })
  const branch = (id: string | number) =>
    visits.filter(({ parentNodeId }) => parentNodeId === id)
  const nodes: RawNode<{ steps: number }>[] = []
  const size = (id: string | number): number =>
    Math.max(
      1,
      branch(id).reduce((sum, { nodeId }) => sum + size(nodeId), 0)
    )
  const place = (id: string | number, steps: number, from: number) => {
    const angle = ((from + size(id) / 2) / size(center)) * 2 * Math.PI
    nodes.push({
      id,
      label: String(id),
      data: { steps },
      position: {
        x: Math.sin(angle) * steps * stretch[0],
        y: -Math.cos(angle) * steps * stretch[1]
      }
    })
    for (const { nodeId } of branch(id)) {
      place(nodeId, steps + 1, from)
      from += size(nodeId)
    }
  }
  place(center, 0, 0)
  return { nodes, edges }
}

const rings: { tone: Tone; label: string }[] = [
  { tone: 'amber', label: 'You' },
  { tone: 'blue', label: 'Friends' },
  { tone: 'violet', label: 'Friends of friends' },
  { tone: 'gray', label: 'Further away' }
]
const ringOf = (steps: number) => rings[Math.min(steps, 3)]

export function FriendRings() {
  const look = useLook()
  const [center, setCenter] = useState('Maya')
  const graph = useMemo(() => arrangeAround(center), [center])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'steps',
          appearance: ({ data }: { data?: { steps: number } }) => ({
            node: {
              ...look.tones[ringOf(data!.steps).tone],
              radius: data!.steps ? 11 : 15
            }
          })
        }
      ],
      edges: [
        {
          id: 'own-friends',
          when: (edge: { source: string | number; target: string | number }) =>
            edge.source === center || edge.target === center,
          appearance: {
            edge: { stroke: look.tones.blue.stroke, strokeWidth: 3 }
          }
        }
      ]
    }),
    [look, center]
  )
  const count = (depth: number) =>
    graph.nodes.filter(({ data }) => data?.steps === depth).length

  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {rings.map(({ tone, label }) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Friends arranged around one person"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setCenter(String(nodeId))}
      />
      <p className="status" role="status">
        {center} has {count(1)} {count(1) === 1 ? 'friend' : 'friends'} and{' '}
        {count(2)} friends of friends. The furthest person is{' '}
        {Math.max(...graph.nodes.map(({ data }) => data!.steps))} steps away.
      </p>
    </>
  )
}
