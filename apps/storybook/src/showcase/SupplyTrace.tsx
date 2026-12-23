import { useMemo, useState } from 'react'
import { traverseNeighborhood } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

const places = {
  'Hill farm': [0, 0],
  'River farm': [0, 1],
  'Berry farm': [0, 2],
  Dairy: [1, 0],
  Creamery: [1, 1],
  'Juice press': [1, 2],
  Milk: [2, -0.4],
  Yogurt: [2, 0.4],
  'Ice cream': [2, 1.3],
  Smoothie: [2, 2.2],
  School: [3, -0.4],
  Market: [3, 0.6],
  Airport: [3, 1.8]
} as const
const deliveries = {
  'Hill farm': 'Dairy',
  'River farm': 'Dairy,Creamery',
  'Berry farm': 'Creamery,Juice press',
  Dairy: 'Milk,Yogurt',
  Creamery: 'Ice cream',
  'Juice press': 'Smoothie',
  Milk: 'School',
  Yogurt: 'School,Market',
  'Ice cream': 'Market,Airport',
  Smoothie: 'Airport'
}

// Phones are tall, so the same drawing runs from top to bottom there.
const tall = window.innerWidth < 700
const graph = {
  nodes: Object.entries(places).map(([id, [step, row]]) => ({
    id,
    label: id,
    position: tall
      ? { x: row * -106, y: step * 105 }
      : { x: step * 150, y: row * 72 }
  })),
  edges: Object.entries(deliveries).flatMap(([source, targets]) =>
    targets
      .split(',')
      .map((target) => ({ id: source + ' > ' + target, source, target }))
  )
}
const snapshot = createGraphStore(graph).snapshot()

export function RecallTrace() {
  const look = useLook()
  const [start, setStart] = useState<string | number>('Market')
  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [steps, setSteps] = useState(3)

  const reached = useMemo(() => {
    const { visits } = traverseNeighborhood(snapshot, start, {
      direction,
      maxDepth: steps
    })
    return visits.map(({ nodeId }) => nodeId)
  }, [start, direction, steps])

  const styleRules = useMemo(() => {
    const has = (id: string | number) => reached.includes(id)
    return {
      nodes: [
        {
          id: 'reached',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones[id === start ? 'amber' : has(id) ? 'blue' : 'gray'],
              radius: id === start ? 15 : 11,
              opacity: has(id) ? 1 : 0.5
            }
          })
        }
      ],
      edges: [
        {
          id: 'reached',
          appearance: (edge: {
            source: string | number
            target: string | number
          }) => {
            const used = has(edge.source) && has(edge.target)
            return {
              edge: {
                stroke: look.tones[used ? 'blue' : 'gray'].stroke,
                strokeWidth: used ? 3.5 : 1.5,
                opacity: used ? 1 : 0.4
              }
            }
          }
        }
      ]
    }
  }, [look, reached, start])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Follow"
          options={[
            { value: 'in', label: 'To the farms' },
            { value: 'out', label: 'To the shops' }
          ]}
          value={direction}
          onChange={(next) => {
            setDirection(next)
            // Begin at an end that has something to follow.
            setStart(next === 'in' ? 'Market' : 'River farm')
          }}
        />
        <label>
          Steps
          <input
            type="range"
            min={1}
            max={3}
            value={steps}
            onChange={(event) => setSteps(event.target.valueAsNumber)}
          />
          <output>{steps}</output>
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Dairy and fruit from the farms to the shops"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setStart(nodeId)}
      />
      <p className="status" role="status">
        <strong>{start}</strong>{' '}
        {reached.length === 1
          ? 'is the ' + (direction === 'in' ? 'first' : 'last') + ' stop'
          : (direction === 'in' ? 'is supplied by ' : 'supplies ') +
            reached.slice(1).join(', ')}
      </p>
    </>
  )
}
