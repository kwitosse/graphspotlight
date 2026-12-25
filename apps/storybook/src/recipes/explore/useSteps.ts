import type { RawGraph } from '@graphspotlight/core'
import { useState } from 'react'

/** Adds what is new, by ID. Returns the same graph when nothing is. */
function merge<Data>(
  graph: RawGraph<Data>,
  more: RawGraph<Data>
): RawGraph<Data> {
  const edges = graph.edges ?? []
  const nodeIds = new Set(graph.nodes.map(({ id }) => id))
  const edgeIds = new Set(edges.map(({ id }) => id))
  const newNodes = more.nodes.filter(({ id }) => !nodeIds.has(id))
  const newEdges = (more.edges ?? []).filter(({ id }) => !edgeIds.has(id))
  if (newNodes.length + newEdges.length === 0) return graph
  return {
    nodes: [...graph.nodes, ...newNodes],
    edges: [...edges, ...newEdges]
  }
}

/** Every step is a whole graph. Undo goes back to the one before. */
export function useSteps<Data>(start: RawGraph<Data>) {
  const [steps, setSteps] = useState([start])
  const graph = steps.at(-1)!
  return {
    graph,
    canUndo: steps.length > 1,
    add: (more: RawGraph<Data>) =>
      setSteps((steps) => {
        const next = merge(steps.at(-1)!, more)
        return next === steps.at(-1) ? steps : [...steps, next]
      }),
    undo: () =>
      setSteps((steps) => (steps.length > 1 ? steps.slice(0, -1) : steps)),
    reset: (graph: RawGraph<Data>) => setSteps([graph])
  }
}
