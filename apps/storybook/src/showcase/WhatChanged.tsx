import { useMemo, useState } from 'react'
import { compareGraphSnapshots, createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const places = {
  Mia: [0, 0],
  Tom: [-210, 100],
  Eva: [-50, 100],
  Raj: [90, 100],
  Iris: [230, 100],
  Lena: [-250, 200],
  Paul: [-170, 200],
  Nina: [-90, 200],
  Kai: [0, 200],
  Zoe: [80, 200],
  Omar: [190, 200],
  Leo: [270, 200]
} as const
type Person = keyof typeof places

// Who reports to whom, before and after the change.
const before = {
  Mia: 'Tom Eva Raj',
  Tom: 'Lena Paul',
  Eva: 'Nina Omar',
  Raj: 'Kai Zoe'
}
const after = {
  Mia: 'Tom Eva Iris',
  Tom: 'Lena Paul',
  Eva: 'Nina Kai Zoe',
  Iris: 'Omar Leo'
}

// Phones are narrow, so the chart is squeezed and stretched there.
const tall = window.innerWidth < 700
function teamGraph(team: Record<string, string>) {
  const edges = Object.entries(team).flatMap(([source, reports]) =>
    reports.split(' ').map((target) => {
      // One stable ID per person, so that a new manager counts as a change.
      return { id: 'manager of ' + target, source, target }
    })
  )
  const people = ['Mia', ...edges.map(({ target }) => target)] as Person[]
  const nodes = people.map((id) => {
    const [x, y] = places[id]
    const position = tall ? { x: x * 0.6, y: y * 1.7 } : { x, y }
    return { id, label: id, position }
  })
  return { nodes, edges }
}
const old = teamGraph(before)
const now = teamGraph(after)

const changes = compareGraphSnapshots(
  createGraphStore(old).snapshot(),
  createGraphStore(now).snapshot()
)
const { added, removed } = changes.nodeIds
const moved = changes.edgeIds.changed.map((id) =>
  String(id).replace('manager of ', '')
)

// Both versions in one drawing: old links stay visible next to new ones.
const both = {
  nodes: [...now.nodes, ...old.nodes.filter(({ id }) => removed.includes(id))],
  edges: [
    ...now.edges,
    ...old.edges
      .filter(
        ({ id }) =>
          changes.edgeIds.changed.includes(id) ||
          changes.edgeIds.removed.includes(id)
      )
      .map((edge) => ({ ...edge, id: 'former ' + edge.id }))
  ]
}
const views = { before: old, both, after: now }

export function TeamChanges() {
  const look = useLook()
  const [view, setView] = useState<keyof typeof views>('both')

  const styleRules = useMemo(() => {
    const toneOf = (id: string | number): Tone =>
      view !== 'both'
        ? 'blue'
        : added.includes(id)
          ? 'teal'
          : removed.includes(id)
            ? 'red'
            : moved.includes(String(id))
              ? 'amber'
              : 'gray'
    return {
      nodes: [
        {
          id: 'change',
          appearance: ({ id }: { id: string | number }) => ({
            node: { ...look.tones[toneOf(id)], radius: tall ? 11 : 15 }
          })
        }
      ],
      edges: [
        {
          id: 'change',
          appearance: (edge: {
            id: string | number
            target: string | number
          }) => {
            const former = String(edge.id).startsWith('former')
            const tone = former ? 'red' : toneOf(edge.target)
            return {
              edge: {
                stroke: look.tones[tone].stroke,
                strokeWidth: tone === 'gray' ? 1.5 : 2.5,
                strokeDash: former ? [5, 6] : [],
                arrow: { end: false }
              }
            }
          }
        }
      ]
    }
  }, [look, view])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Show"
          options={[
            { value: 'before', label: 'Before' },
            { value: 'both', label: 'Changes' },
            { value: 'after', label: 'After' }
          ]}
          value={view}
          onChange={setView}
        />
        {view === 'both' && (
          <ul className="legend end">
            {(
              [
                ['teal', 'Joined'],
                ['amber', 'New manager'],
                ['red', 'Left']
              ] as const
            ).map(([tone, label]) => (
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
        )}
      </div>
      <Graph
        className="surface"
        ariaLabel="Team chart"
        graph={views[view]}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {view === 'both'
          ? added.join(' and ') +
            ' joined, ' +
            removed.join(' and ') +
            ' left, and ' +
            moved.join(', ') +
            ' have a new manager'
          : views[view].nodes.length +
            ' people ' +
            (view === 'before' ? 'before' : 'after') +
            ' the change'}
      </p>
    </>
  )
}
