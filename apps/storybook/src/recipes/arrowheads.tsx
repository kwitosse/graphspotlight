import { useState } from 'react'
import {
  Graph,
  GraphControls,
  type GraphStyleRules
} from '@graphspotlight/react'

const none = { shape: 'none' } as const
const one = { shape: 'crow-one' } as const
/** Corners as distances behind the tip and beside it, in lengths of `size`. */
const swallowtail = [
  [0, 0],
  [1, 0.4],
  [0.7, 0],
  [1, -0.4]
] as const
const square = [
  [0, 0.5],
  [1, 0.5],
  [1, -0.5],
  [0, -0.5]
] as const

/** What stands at both ends of a line. */
const relations = {
  // How many rows of a table belong to one row of another.
  'one to many': {
    startMarker: one,
    endMarker: { shape: 'crow-zero-or-many' }
  },
  'one to at least one': {
    startMarker: one,
    endMarker: { shape: 'crow-one-or-many' }
  },
  'one to at most one': {
    startMarker: one,
    endMarker: { shape: 'crow-zero-or-one' }
  },
  // The relations of a UML class diagram.
  inherits: {
    startMarker: none,
    endMarker: { shape: 'triangle', hollow: true }
  },
  owns: { startMarker: { shape: 'diamond', size: 14 }, endMarker: none },
  groups: {
    startMarker: { shape: 'diamond', size: 14, hollow: true },
    endMarker: none
  },
  uses: {
    startMarker: none,
    endMarker: { shape: 'open-arrow' },
    strokeDash: [6, 5]
  },
  // Shapes from a few corners.
  reports: { startMarker: none, endMarker: { points: swallowtail, size: 16 } },
  logs: {
    startMarker: none,
    endMarker: { points: swallowtail, size: 18, hollow: true }
  },
  // The usual arrowhead at both ends.
  'exchanges with': { arrow: { both: true } },
  stores: { startMarker: none, endMarker: { points: square, size: 9 } },
  controls: {
    startMarker: { points: square, size: 10, hollow: true },
    endMarker: none
  }
} as const
type Relation = keyof typeof relations
type Row = readonly [from: string, to: string, name: string, kind: Relation]

const diagrams = {
  'Data model': [
    ['Customer', 'Order', 'places', 'one to many'],
    ['Order', 'Order item', 'contains', 'one to at least one'],
    ['Product', 'Order item', 'is in', 'one to many'],
    ['Order', 'Invoice', 'has', 'one to at most one']
  ],
  Classes: [
    ['Van', 'Vehicle', 'is a', 'inherits'],
    ['Vehicle', 'Engine', 'owns', 'owns'],
    ['Fleet', 'Vehicle', 'groups', 'groups'],
    ['Van', 'Load', 'uses', 'uses']
  ],
  'Own shapes': [
    ['Sensor', 'Gateway', 'reports', 'reports'],
    ['Gateway', 'Archive', 'stores', 'stores'],
    ['Pump', 'Archive', 'logs', 'logs'],
    ['Gateway', 'Display', 'controls', 'controls'],
    ['Display', 'Archive', 'exchanges', 'exchanges with']
  ]
} satisfies Record<string, readonly Row[]>
const places = [
  { x: 0, y: 0 },
  { x: 260, y: 0 },
  { x: 520, y: 0 },
  { x: 520, y: 150 },
  { x: 260, y: 150 }
]

function toGraph(rows: readonly Row[]) {
  const names = [...new Set(rows.flatMap(([from, to]) => [from, to]))]
  return {
    nodes: names.map((id, index) => ({
      id,
      label: id,
      position: places[index]
    })),
    edges: rows.map(([source, target, label, relation]) => ({
      id: `${source} ${label} ${target}`,
      source,
      target,
      label,
      data: { relation }
    }))
  }
}

const styleRules: GraphStyleRules<unknown, { relation: Relation }> = {
  nodes: [
    {
      id: 'box',
      when: () => true,
      appearance: {
        node: {
          shape: 'rounded-rect',
          fitLabel: true,
          fill: '#e0e7ff',
          stroke: '#3f63f2',
          strokeWidth: 1.5
        },
        label: { placement: 'inside', fill: '#1a2233' }
      }
    }
  ],
  edges: [
    {
      id: 'relation',
      when: () => true,
      appearance: ({ data }) => ({
        edge: { stroke: '#475569', ...relations[data!.relation] }
      })
    }
  ]
}

/** Crow's feet, UML relations and shapes of your own at the ends of edges. */
export function Arrowheads() {
  const [name, setName] = useState<keyof typeof diagrams>('Data model')
  const [graph, setGraph] = useState(() => toGraph(diagrams[name]))
  return (
    <>
      <label>
        Diagram{' '}
        <select
          value={name}
          onChange={({ target }) => {
            const next = target.value as keyof typeof diagrams
            setName(next)
            setGraph(toGraph(diagrams[next]))
          }}
        >
          {Object.keys(diagrams).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
      <Graph<unknown, { relation: Relation }>
        key={name}
        graph={graph}
        styleRules={styleRules}
        ariaLabel={name}
        style={{ width: '100%', height: 420 }}
      >
        <GraphControls />
      </Graph>
    </>
  )
}
