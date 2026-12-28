import { useMemo, useState } from 'react'
import { analyzeBipartite, findSimilarNodes } from '@graphspotlight/analytics'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { createColorStyleScale } from '@graphspotlight/renderer'
import { useLook } from './look'

const purchases: Record<string, string> = {
  Ann: 'Tent, Sleeping bag, Camp stove, Headlamp',
  Ben: 'Tent, Sleeping bag, Camp stove',
  Cleo: 'Tent, Sleeping bag, Headlamp, Running shoes',
  Dan: 'Running shoes, Sports watch, Headlamp',
  Eve: 'Running shoes, Sports watch, Yoga mat',
  Finn: 'Yoga mat, Dumbbells, Sports watch',
  Gina: 'Yoga mat, Dumbbells'
}
const edges = Object.entries(purchases).flatMap(([source, products]) =>
  products.split(', ').map((target) => ({
    id: source + '-' + target,
    source,
    target
  }))
)
const names = [...new Set(edges.flatMap((edge) => [edge.source, edge.target]))]
const snapshot = createGraphStore({
  nodes: names.map((id) => ({ id })),
  edges
}).snapshot()

// Nothing in the data says who is a buyer and what is a product.
const result = analyzeBipartite(snapshot, { projection: 'undirected' })
const sides = result.bipartite ? result.sides : [names, []]
// Phones are narrow, so the columns move closer there.
const gap = window.innerWidth < 700 ? 100 : 200
const positions = sides.flatMap((side, column) =>
  side.map((id, row) => ({
    id,
    position: { x: column * gap, y: ((row + 0.5) / side.length) * 380 },
    // Names stand to the left of the buyers and to the right of the products.
    outward: column === 0 ? Math.PI : 0
  }))
)
const graph = {
  edges,
  nodes: names.map((id) => ({ id, label: String(id) }))
}
const layout = {
  name: 'two-columns',
  run: () => ({ positions })
}

export function SimilarProducts() {
  const look = useLook()
  const theme = useMemo(
    () => ({
      ...look.theme,
      // Each name follows the `outward` angle of its node.
      label: { ...look.theme.label, placement: 'outside' as const }
    }),
    [look]
  )
  const [picked, setPicked] = useState<GraphId>('Tent')
  const similar = useMemo(
    () => findSimilarNodes(snapshot, { nodeId: picked }).pairs,
    [picked]
  )
  const styleRules = useMemo(() => {
    const { gray, blue, amber } = look.tones
    const colors = createColorStyleScale({
      domain: [0, 1],
      range: [gray.fill, blue.stroke],
      missing: gray.fill
    })
    const shareOf = new Map(
      similar.map(({ nodeIds, similarity }) => [nodeIds[1], similarity])
    )
    return {
      nodes: [
        {
          id: 'similarity',
          appearance: ({ id }: { id: GraphId }) => ({
            node: {
              radius: 14,
              strokeWidth: 2,
              ...(id === picked
                ? amber
                : {
                    fill: colors.map(shareOf.get(id)),
                    stroke: shareOf.has(id) ? blue.stroke : gray.stroke
                  })
            }
          })
        }
      ],
      edges: [
        {
          id: 'own',
          appearance: (edge: { source: GraphId; target: GraphId }) => ({
            edge:
              edge.source === picked || edge.target === picked
                ? { stroke: amber.stroke, strokeWidth: 2.5 }
                : { opacity: 0.35 }
          })
        }
      ]
    }
  }, [look, picked, similar])

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Who bought what"
        graph={graph}
        layout={layout}
        theme={theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setPicked(nodeId)}
      />
      <p className="status" role="status">
        Most like {picked}:{' '}
        {similar
          .slice(0, 3)
          .map(
            ({ nodeIds, similarity }) =>
              nodeIds[1] + ' (' + Math.round(similarity * 100) + ' %)'
          )
          .join(', ')}
      </p>
    </>
  )
}
