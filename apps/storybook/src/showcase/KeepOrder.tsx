import { useMemo, useRef, useState } from 'react'
import type { Point } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const narrow = window.matchMedia('(max-width: 40rem)').matches
const options = {
  direction: narrow ? 'TB' : 'LR',
  rankSpacing: narrow ? 80 : 150,
  nodeSpacing: narrow ? 70 : 80
} as const
const steady = createHierarchicalLayout({ ...options, keepOrder: true })
const fresh = createHierarchicalLayout(options)

/** Each task and those that have to wait for it. */
const plan: Record<string, string[]> = {
  Plan: ['Demolition', 'Permit', 'Order kitchen'],
  Demolition: ['Pipes', 'Wiring', 'New window'],
  Permit: ['New window'],
  Pipes: ['Plaster', 'Tiles'],
  Wiring: ['Plaster', 'Lamps'],
  'New window': ['Plaster'],
  Plaster: ['Paint'],
  Paint: ['Floor', 'Lamps'],
  Floor: ['Kitchen'],
  Tiles: ['Kitchen'],
  'Order kitchen': ['Kitchen']
}
const surprises = [
  ['Demolition', 'Skip hire', 'Floor'],
  ['Wiring', 'Heating', 'Floor'],
  ['Permit', 'Scaffold', 'New window'],
  ['Permit', 'Balcony', 'Paint'],
  ['Order kitchen', 'Measuring', 'Pipes']
].slice(0, narrow ? 3 : 5)
const wholeGraph = { padding: 32, extent: 'rendered', maxZoom: 1.1 } as const

/** Tasks of one step that have swapped places with another one. */
function countSwaps(before: Map<unknown, Point>, after: Map<unknown, Point>) {
  const [across, along] = narrow ? (['x', 'y'] as const) : (['y', 'x'] as const)
  const known = [...before].flatMap(([id, was]) => {
    const is = after.get(id)
    return is ? [{ was, is }] : []
  })
  return known.filter(({ was, is }, index) =>
    known
      .slice(0, index)
      .some(
        (other) =>
          other.was[along] === was[along] &&
          other.is[along] === is[along] &&
          (other.was[across] - was[across]) * (other.is[across] - is[across]) <
            0
      )
  ).length
}

export function KeepOrder() {
  const look = useLook()
  const [count, setCount] = useState(0)
  const [keepOrder, setKeepOrder] = useState(true)
  const [swaps, setSwaps] = useState(0)
  const places = useRef(new Map<unknown, Point>())
  const graph = useMemo(() => {
    const edges = [
      ...Object.entries(plan).flatMap(([task, next]) =>
        next.map((other) => [task, other])
      ),
      ...surprises.slice(0, count).flatMap(([before, task, after]) => [
        [before, task],
        [task, after]
      ])
    ]
    return {
      nodes: [...new Set(edges.flat())].map((id) => ({ id, label: id })),
      edges: edges.map(([source, target]) => ({
        id: `${source} before ${target}`,
        source,
        target
      }))
    }
  }, [count])
  const newest = surprises[count - 1]?.[1]
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'task',
          appearance: { node: { ...look.tones.teal, radius: 14 } }
        },
        {
          id: 'newest',
          when: (node: { id: string | number }) => node.id === newest,
          appearance: { node: look.tones.amber }
        }
      ]
    }),
    [look, newest]
  )

  // Only for the line below the graph.
  const watch = (engine: GraphEngine | null) =>
    engine?.onLifecycle('layout:completed', () => {
      const now = new Map(
        engine
          .snapshot()
          .nodes.flatMap(({ id, position }) =>
            position ? [[id, position] as const] : []
          )
      )
      setSwaps(countSwaps(places.current, now))
      places.current = now
    })

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          data-primary
          disabled={count === surprises.length}
          onClick={() => setCount(count + 1)}
        >
          Add a task
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={() => setCount(count - 1)}
        >
          Remove it
        </button>
        <label>
          <input
            type="checkbox"
            checked={keepOrder}
            onChange={(event) => setKeepOrder(event.target.checked)}
          />
          Keep the order
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Tasks of a house renovation and what waits for them"
        graph={graph}
        layout={keepOrder ? steady : fresh}
        onReady={(view) => watch(view.getEngine())}
        fitToViewOnLayout={wholeGraph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {newest ? `${newest} is the newest task. ` : ''}
        {swaps === 0
          ? 'All tasks kept their order.'
          : `${swaps} ${swaps === 1 ? 'task' : 'tasks'} changed places with a neighbor.`}
      </p>
    </>
  )
}
