import { useMemo, useState } from 'react'
import { findBackbone } from '@graphspotlight/analytics'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const COUNT = 100
const CLASSES: readonly Tone[] = ['blue', 'teal', 'amber', 'violet', 'red']
const classOf = (id: GraphId) => Number(id) % CLASSES.length

// The same made-up messages every time. Most of them stay within a class.
let seed = 7
const random = (count: number) => {
  seed = (seed * 16807) % 2147483647
  return seed % count
}
const pairs = new Set<string>()
while (pairs.size < 900) {
  const from = random(COUNT)
  const to =
    random(5) < 2
      ? random(COUNT)
      : (from + CLASSES.length * random(COUNT)) % COUNT
  if (from < to) pairs.add(`${from}-${to}`)
}
const graph = {
  nodes: Array.from({ length: COUNT }, (_, id) => ({ id })),
  edges: [...pairs].map((id) => {
    const [source, target] = id.split('-').map(Number)
    return { id, source: source!, target: target!, directed: false }
  })
}
const snapshot = createGraphStore(graph).snapshot()
const layout = createForceLayout()

export function ThinOut() {
  const look = useLook()
  const [maxEdges, setMaxEdges] = useState(200)
  const view = useMemo(() => {
    const { keptEdgeIds, hiddenEdgeIds } = findBackbone(snapshot, { maxEdges })
    const kept = new Set(keptEdgeIds)
    return {
      hidden: hiddenEdgeIds.length,
      filters: [
        {
          id: 'backbone',
          kind: 'edge-filter' as const,
          predicate: ({ id }: { id: GraphId }) => kept.has(id)
        }
      ]
    }
  }, [maxEdges])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'class',
          appearance: ({ id }: { id: GraphId }) => ({
            node: { radius: 8, ...look.tones[CLASSES[classOf(id)]!] }
          })
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Lines"
          value={maxEdges}
          onChange={setMaxEdges}
          options={[
            { value: graph.edges.length, label: 'All' },
            { value: 200, label: '200' },
            { value: 350, label: '350' }
          ]}
        />
      </div>
      <Graph
        // Fewer lines make another picture, so arrange it again.
        key={maxEdges}
        className="surface"
        ariaLabel="Students who write to each other"
        graph={graph}
        layout={layout}
        theme={look.theme}
        styleRules={styleRules}
        viewFilters={view.filters}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {view.hidden === 0
          ? `All ${graph.edges.length} lines`
          : `${view.hidden} of ${graph.edges.length} lines are hidden`}
      </p>
    </>
  )
}
