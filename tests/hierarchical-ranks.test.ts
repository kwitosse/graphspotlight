import { describe, expect, it } from 'vitest'

import {
  graphlib,
  layout
} from '../packages/layouts/node_modules/@dagrejs/dagre'
import { rankNodes } from '../packages/layouts/src/hierarchical-ranks'

function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

/** A connected graph without cycles, as Dagre passes it to a ranker. */
function randomGraph(seed: number): graphlib.Graph {
  const next = random(seed * 7919 + 1)
  const pick = (count: number) => Math.floor(next() * count)
  const count = 1 + pick(40)
  const graph = new graphlib.Graph({ multigraph: true })
  graph.setGraph({})
  for (let node = 0; node < count; node++) graph.setNode(`n${node}`, {})
  const connect = (a: number, b: number, name: string) => {
    if (a === b) return
    graph.setEdge(
      `n${Math.min(a, b)}`,
      `n${Math.max(a, b)}`,
      { weight: pick(6), minlen: 1 + pick(3) },
      name
    )
  }
  for (let node = 1; node < count; node++) connect(pick(node), node, 'tree')
  for (let edge = 0; edge < pick(count * 2); edge++)
    connect(pick(count), pick(count), `more${edge}`)
  return graph
}

function totalLength(graph: graphlib.Graph, unit: number): number {
  let sum = 0
  for (const edge of graph.edges()) {
    const { weight, minlen } = graph.edge(edge)
    const length = (graph.node(edge.w).rank - graph.node(edge.v).rank) / unit
    expect(length).toBeGreaterThanOrEqual(minlen)
    sum += weight * length
  }
  return sum
}

describe('ranks of a hierarchical layout with open groups', () => {
  it('are as short as those of Dagre in 200 random graphs', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const own = randomGraph(seed)
      rankNodes(own)
      const reference = randomGraph(seed)
      // Dagre doubles all lengths to make room for edge labels.
      layout(reference)
      expect(totalLength(own, 1), `seed ${seed}`).toBeCloseTo(
        totalLength(reference, 2)
      )
    }
  })
})
