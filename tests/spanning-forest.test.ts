import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphSnapshot
} from '@graphspotlight/core'
import { minimumSpanningForest } from '@graphspotlight/analytics'

const options = {
  projection: 'undirected' as const,
  weight: (edge: { data?: number }) => edge.data ?? 1
}

// Exhaustive independent reference: retain subsets connecting every originally
// reachable pair, with exactly V - componentCount edges; no Kruskal/union-find.
function oracle(graph: GraphSnapshot<unknown, number>): number {
  const keys = graph.nodes.map((node) => node.key)
  function reachable(mask: number, start: string) {
    const seen = new Set([start]),
      queue = [start]
    for (let i = 0; i < queue.length; i++) {
      graph.edges.forEach((edge, j) => {
        if (!(mask & (1 << j))) return
        const next =
          edge.sourceKey === queue[i]
            ? edge.targetKey
            : edge.targetKey === queue[i]
              ? edge.sourceKey
              : undefined
        if (next !== undefined && !seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      })
    }
    return seen
  }
  const full = (1 << graph.edges.length) - 1
  const original = keys.map((key) => reachable(full, key))
  const componentCount = new Set(
    original.map((set) => [...set].sort().join(','))
  ).size
  let best = Infinity
  for (let mask = 0; mask <= full; mask++) {
    if (
      mask.toString(2).replaceAll('0', '').length !==
      keys.length - componentCount
    )
      continue
    if (!keys.every((key, i) => reachable(mask, key).size === original[i].size))
      continue
    let cost = 0
    graph.edges.forEach((edge, i) => {
      if (mask & (1 << i)) cost += edge.data ?? 1
    })
    best = Math.min(best, cost)
  }
  return best
}

describe('minimum spanning forest', () => {
  it('matches exhaustive optima on disconnected weighted multigraphs, loops and negative edges', () => {
    for (let seed = 1; seed <= 48; seed++) {
      let state = seed
      const random = () =>
        (state = (Math.imul(state, 1664525) + 1013904223) >>> 0)
      const graph = createGraphStore<unknown, number>({
        nodes: [0, 1, 2, 3, 4].map((id) => ({ id })),
        edges: Array.from({ length: 8 }, (_, i) => ({
          id: `e${i}`,
          source: random() % 5,
          target: random() % 5,
          directed: (random() & 1) === 1,
          data: (random() % 9) - 4
        }))
      }).snapshot()
      const result = minimumSpanningForest(graph, options)
      expect(result.totalWeight, `seed ${seed}`).toBe(oracle(graph))
      expect(result.edgeIds.length).toBe(
        graph.nodes.length - result.components.length
      )
      expect(
        result.components.flatMap((component) => component.nodeIds).sort()
      ).toEqual([0, 1, 2, 3, 4])
    }
  })

  it('preserves exact parallel-edge IDs, canonical aliases, empty IDs and isolated components', () => {
    const graph = createGraphStore<unknown, number>({
      nodes: [{ id: 0 }, { id: '' }, { id: 'isolated' }],
      edges: [
        { id: 'expensive', source: '0', target: '', data: 9 },
        { id: 0, source: 0, target: '', data: -2 },
        { id: '', source: '', target: '', data: -100 }
      ]
    }).snapshot()
    const result = minimumSpanningForest(graph, options)
    expect(result.edgeIds).toEqual([0])
    expect(result.totalWeight).toBe(-2)
    expect(result.nodeIds).toEqual(['', 0, 'isolated'])
    expect(result.components).toEqual([
      { nodeIds: ['', 0], edgeIds: [0], totalWeight: -2 },
      { nodeIds: ['isolated'], edgeIds: [], totalWeight: 0 }
    ])
    expect(result.sourceVersion).toBe(graph.version)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.components[0].edgeIds)).toBe(true)
  })

  it('breaks ties by Core key and is independent of insertion order without mutating input', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'z' }]
    const edges = [
      { id: 'z', source: 'a', target: 'b' },
      { id: 'b', source: 'b', target: 'c' },
      { id: 'a', source: 'a', target: 'c' },
      { id: 'loop', source: 'z', target: 'z' }
    ]
    const first = createGraphStore({ nodes, edges }).snapshot()
    const second = createGraphStore({
      nodes: [...nodes].reverse(),
      edges: [...edges].reverse()
    }).snapshot()
    const before = JSON.stringify(first)
    expect(minimumSpanningForest(first, { projection: 'undirected' })).toEqual(
      minimumSpanningForest(second, { projection: 'undirected' })
    )
    expect(
      minimumSpanningForest(first, { projection: 'undirected' }).edgeIds
    ).toEqual(['a', 'b'])
    expect(JSON.stringify(first)).toBe(before)
  })

  it('validates all costs once, including discarded loops, and preserves callback exceptions', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'loop', source: 'a', target: 'a' }
      ]
    }).snapshot()
    const calls: string[] = []
    minimumSpanningForest(graph, {
      projection: 'undirected',
      weight(edge) {
        calls.push(edge.key)
        return 1
      }
    })
    expect(calls).toEqual(['ab', 'loop'])
    expect(() =>
      minimumSpanningForest(graph, {
        projection: 'undirected',
        weight: (edge) => (edge.key === 'loop' ? NaN : 1)
      })
    ).toThrow(GraphError)
    const error = new Error('app cost failed')
    expect(() =>
      minimumSpanningForest(graph, {
        projection: 'undirected',
        weight() {
          throw error
        }
      })
    ).toThrow(error)
  })

  it('enforces explicit projection and hard budgets before evaluating costs', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }]
    }).snapshot()
    let calls = 0
    for (const limits of [
      { maxNodes: 1 },
      { maxEdges: 0 },
      { maxNodes: 100001 },
      { maxEdges: 500001 },
      { maxNodes: -1 },
      { maxEdges: 0.5 }
    ]) {
      expect(() =>
        minimumSpanningForest(graph, {
          projection: 'undirected',
          ...limits,
          weight() {
            calls++
            return 1
          }
        })
      ).toThrow(GraphError)
    }
    expect(calls).toBe(0)
    expect(() => minimumSpanningForest(graph, undefined!)).toThrow(GraphError)
    expect(() =>
      minimumSpanningForest(graph, { projection: 'out' as 'undirected' })
    ).toThrow(GraphError)
    expect(
      minimumSpanningForest(createGraphStore().snapshot(), {
        projection: 'undirected',
        maxNodes: 0,
        maxEdges: 0
      })
    ).toMatchObject({
      nodeIds: [],
      edgeIds: [],
      components: [],
      totalWeight: 0
    })
  })

  it('rejects malformed captured keys/endpoints and nonfinite selected sums', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }).snapshot()
    expect(() =>
      minimumSpanningForest(
        { ...graph, nodes: [graph.nodes[0], graph.nodes[0]] },
        { projection: 'undirected' }
      )
    ).toThrow(GraphError)
    expect(() =>
      minimumSpanningForest(
        { ...graph, edges: [{ ...graph.edges[0], sourceKey: 'missing' }] },
        { projection: 'undirected' }
      )
    ).toThrow(GraphError)
    expect(() =>
      minimumSpanningForest(graph, {
        projection: 'undirected',
        weight: () => Number.MAX_VALUE
      })
    ).toThrow(GraphError)
    expect(() =>
      minimumSpanningForest(graph, {
        projection: 'undirected',
        weight: () => -Number.MAX_VALUE
      })
    ).toThrow(GraphError)
  })
})
