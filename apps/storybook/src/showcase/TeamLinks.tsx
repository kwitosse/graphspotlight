import { useMemo, useState } from 'react'
import {
  createAnalysisStyles,
  createWeaklyConnectedComponents,
  estimateEdgeBetweenness
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

// Who talks to whom at three offices.
const talks = [
  'Ada-Ben Ada-Cem Ada-Dora Ben-Cem Ben-Emil Cem-Dora Dora-Emil Cem-Emil',
  'Fay-Gil Fay-Hugo Gil-Hugo Gil-Iris Hugo-Iris Iris-Jon Fay-Jon Hugo-Jon',
  'Kim-Leo Kim-Mia Leo-Mia Leo-Nils Mia-Nils Mia-Olga Nils-Olga Kim-Olga',
  // The only contacts between the offices.
  'Emil-Fay Dora-Gil Jon-Kim'
]
  .join(' ')
  .split(' ')
const nodes = [...new Set(talks.flatMap((pair) => pair.split('-')))].map(
  (id) => ({ id, label: id })
)
const edges = talks.map((id) => {
  const [source, target] = id.split('-')
  return { id, source, target, directed: false }
})
const layout = createForceLayout({
  linkDistance: 80,
  chargeStrength: -380,
  collisionRadius: 26
})

export function TeamLinks() {
  const look = useLook()
  const [removed, setRemoved] = useState<readonly string[]>([])
  const graph = useMemo(
    () => ({ nodes, edges: edges.filter(({ id }) => !removed.includes(id)) }),
    [removed]
  )
  const { styleRules, strongest, parts } = useMemo(() => {
    const snapshot = createGraphStore(graph).snapshot()
    const parts = createWeaklyConnectedComponents(snapshot)
    const { scores } = estimateEdgeBetweenness(snapshot, { direction: 'both' })
    return {
      parts,
      strongest: [...scores].sort((a, b) => b.betweenness - a.betweenness)[0]!,
      styleRules: createAnalysisStyles({
        // One color for each part that has no link to the others.
        groups: parts.map((nodeIds) => ({ nodeIds })),
        sizes: nodes.map(({ id }) => [id, 1]),
        radius: [11, 11],
        edgeWidths: scores.map(({ edgeId, betweenness }) => [
          edgeId,
          betweenness
        ]),
        // Within one group no link stands out.
        width: parts.length > 2 ? [2, 2] : [1, 10],
        colorScheme: look.mode
      }).styleRules
    }
  }, [graph, look])

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          disabled={parts.length > 2}
          onClick={() => setRemoved([...removed, String(strongest.edgeId)])}
        >
          Cut the widest link
        </button>
        <button
          type="button"
          disabled={removed.length === 0}
          onClick={() => setRemoved([])}
        >
          Start again
        </button>
      </div>
      <Graph
        className="surface"
        ariaLabel="Who talks to whom at three offices"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layout}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {parts.length > 1
          ? parts.length +
            ' separate groups after ' +
            removed.length +
            (removed.length === 1 ? ' cut' : ' cuts')
          : 'Most routes use the link ' +
            String(strongest.edgeId).replace('-', ' to ')}
      </p>
    </>
  )
}
