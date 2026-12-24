import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphSnapshot
} from '@graphspotlight/core'
import {
  investigateGraph,
  kShortestPaths,
  maximumFlow,
  type TraversalDirection
} from '@graphspotlight/analytics'
import { investigationGraph } from '../examples/shared/investigation-data.js'

type Snapshot = GraphSnapshot<unknown, number>

function randomGraph(seed: number, nodes = 6, edges = 10): Snapshot {
  let state = seed
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0)
  return createGraphStore<unknown, number>({
    nodes: Array.from({ length: nodes }, (_, id) => ({ id })),
    edges: Array.from({ length: edges }, (_, i) => ({
      id: `e${i}`,
      source: random() % nodes,
      target: random() % nodes,
      directed: random() % 3 !== 0,
      data: random() % 6
    }))
  }).snapshot()
}

/** Independent reference: enumerate every loopless edge sequence by DFS. */
function allSimplePathCosts(
  graph: Snapshot,
  from: string,
  to: string,
  direction: TraversalDirection
): number[] {
  const costs: number[] = []
  const visit = (node: string, seen: Set<string>, cost: number) => {
    if (node === to) {
      costs.push(cost)
      return
    }
    for (const edge of graph.edges) {
      if (edge.sourceKey === edge.targetKey) continue
      const steps: string[] = []
      if (edge.sourceKey === node && (direction !== 'in' || !edge.directed))
        steps.push(edge.targetKey)
      if (edge.targetKey === node && (direction !== 'out' || !edge.directed))
        steps.push(edge.sourceKey)
      for (const next of steps) {
        if (seen.has(next)) continue
        seen.add(next)
        visit(next, seen, cost + (edge.data ?? 1))
        seen.delete(next)
      }
    }
  }
  visit(from, new Set([from]), 0)
  return costs.sort((a, b) => a - b)
}

/** Independent reference: minimum s-t cut over every node bipartition. */
function bruteForceMinCut(
  graph: Snapshot,
  s: number,
  t: number,
  undirected: boolean
): number {
  const n = graph.nodes.length
  let best = Infinity
  for (let mask = 0; mask < 1 << n; mask++) {
    if (!(mask & (1 << s)) || mask & (1 << t)) continue
    let cut = 0
    for (const edge of graph.edges) {
      const a = (mask >> Number(edge.sourceKey)) & 1
      const b = (mask >> Number(edge.targetKey)) & 1
      if ((a && !b) || ((undirected || !edge.directed) && b && !a))
        cut += edge.data ?? 1
    }
    best = Math.min(best, cut)
  }
  return best
}

function completeGraph(n: number): Snapshot {
  const edges = []
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      edges.push({
        id: `${a}-${b}`,
        source: a,
        target: b,
        directed: false,
        data: ((a * 7 + b * 3) % 5) + 1
      })
  return createGraphStore<unknown, number>({
    nodes: Array.from({ length: n }, (_, id) => ({ id })),
    edges
  }).snapshot()
}

const weight = (edge: { data?: number }) => edge.data ?? 1

describe('k shortest loopless paths', () => {
  it('matches exhaustive enumeration on random mixed multigraphs', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const graph = randomGraph(seed)
      for (const direction of ['out', 'in', 'both'] as const) {
        const reference = allSimplePathCosts(graph, '0', '5', direction)
        const result = kShortestPaths(graph, 0, 5, {
          k: 6,
          direction,
          weight
        })!
        expect(
          result.paths.map((path) => path.totalWeight),
          `seed ${seed} ${direction}`
        ).toEqual(reference.slice(0, 6))
        expect(result.status).toBe(
          reference.length >= 6 ? 'complete' : 'exhausted'
        )
        const keys = new Set<string>()
        for (const path of result.paths) {
          expect(new Set(path.nodeIds).size).toBe(path.nodeIds.length)
          expect(path.nodeIds[0]).toBe(0)
          expect(path.nodeIds.at(-1)).toBe(5)
          let cost = 0
          path.edgeIds.forEach((id, i) => {
            const edge = graph.edges.find((item) => item.id === id)!
            const ends = [edge.sourceKey, edge.targetKey].sort()
            expect(ends).toEqual(
              [String(path.nodeIds[i]), String(path.nodeIds[i + 1])].sort()
            )
            cost += edge.data ?? 1
          })
          expect(cost).toBe(path.totalWeight)
          keys.add(JSON.stringify(path))
        }
        expect(keys.size).toBe(result.paths.length)
      }
    }
  })

  it('keeps parallel edges as distinct exact routes in the investigation fixture', () => {
    const graph = createGraphStore(investigationGraph).snapshot()
    const result = kShortestPaths(graph, 'web', 'archive', {
      k: 5,
      weight: (edge) => edge.data?.cost ?? 1
    })!
    expect(result.status).toBe('exhausted')
    expect(
      result.paths.map((path) => [path.totalWeight, path.edgeIds])
    ).toEqual([
      [
        6,
        [
          'web-gateway',
          'gateway-orders-fast',
          'orders-payments',
          'payments-ledger',
          'ledger-archive'
        ]
      ],
      [
        13,
        [
          'web-gateway',
          'gateway-orders-slow',
          'orders-payments',
          'payments-ledger',
          'ledger-archive'
        ]
      ]
    ])
    expect(Object.isFrozen(result.paths[0].edgeIds)).toBe(true)
  })

  it('returns exact partial results when the work budget stops the search', () => {
    const graph = completeGraph(8)
    const full = kShortestPaths(graph, 0, 7, { k: 8, weight })!
    expect(full.status).toBe('complete')
    const partial = kShortestPaths(graph, 0, 7, {
      k: 8,
      weight,
      maxEdgeVisits: full.edgeVisits - 1
    })!
    expect(partial.status).toBe('edges')
    expect(partial.edgeVisits).toBeLessThan(full.edgeVisits)
    expect(partial.paths.length).toBeLessThan(8)
    expect(partial.paths).toEqual(full.paths.slice(0, partial.paths.length))
  })

  it('handles identical endpoints, missing endpoints and invalid options', () => {
    const graph = randomGraph(3)
    expect(kShortestPaths(graph, 2, 2, { k: 3 })).toMatchObject({
      paths: [{ nodeIds: [2], edgeIds: [], totalWeight: 0 }],
      status: 'exhausted'
    })
    expect(kShortestPaths(graph, 0, 'missing')).toBeNull()
    expect(() => kShortestPaths(graph, 0, 1, { k: 0 })).toThrow(GraphError)
    expect(() => kShortestPaths(graph, 0, 1, { k: 101 })).toThrow(GraphError)
    expect(() => kShortestPaths(graph, 0, 1, { weight: () => -1 })).toThrow(
      'finite and nonnegative'
    )
    expect(() =>
      kShortestPaths(graph, 0, 1, { weight: () => Number.MAX_VALUE })
    ).toThrow('finite numeric range')
  })
})

describe('maximum flow and minimum cut', () => {
  it('equals the exhaustive minimum cut and returns a valid flow', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const graph = randomGraph(seed, 6, 11)
      for (const projection of ['directed', 'undirected'] as const) {
        const result = maximumFlow(graph, 0, 5, {
          capacity: weight,
          projection
        })!
        const label = `seed ${seed} ${projection}`
        const expected = bruteForceMinCut(
          graph,
          0,
          5,
          projection === 'undirected'
        )
        expect(result.value, label).toBe(expected)
        expect(result.status).toBe('complete')
        expect(result.minimumCut!.capacity, label).toBe(expected)
        // Capacity and conservation over exact edges.
        const balance = new Map<string, number>()
        for (const item of result.edgeFlows) {
          const edge = graph.edges.find((e) => e.id === item.edgeId)!
          expect(item.flow).toBeGreaterThan(0)
          expect(item.flow).toBeLessThanOrEqual(edge.data ?? 1)
          if (projection === 'directed' && edge.directed)
            expect([item.fromId, item.toId]).toEqual([
              Number(edge.sourceKey),
              Number(edge.targetKey)
            ])
          balance.set(
            String(item.fromId),
            (balance.get(String(item.fromId)) ?? 0) - item.flow
          )
          balance.set(
            String(item.toId),
            (balance.get(String(item.toId)) ?? 0) + item.flow
          )
        }
        for (const [node, net] of balance)
          expect(net, `${label} node ${node}`).toBe(
            node === '0' ? -expected : node === '5' ? expected : 0
          )
        // Decomposition routes carry exactly the maximum flow.
        expect(
          result.paths.reduce((sum, path) => sum + path.flow, 0),
          label
        ).toBe(expected)
        for (const path of result.paths) {
          expect(path.nodeIds[0]).toBe(0)
          expect(path.nodeIds.at(-1)).toBe(5)
          expect(new Set(path.nodeIds).size).toBe(path.nodeIds.length)
        }
        // Cut edges separate the reported sides.
        const sourceSide = new Set(result.minimumCut!.sourceSideNodeIds)
        expect(sourceSide.has(0)).toBe(true)
        expect(sourceSide.has(5)).toBe(false)
        for (const id of result.minimumCut!.edgeIds) {
          const edge = graph.edges.find((e) => e.id === id)!
          expect(
            sourceSide.has(Number(edge.sourceKey)) !==
              sourceSide.has(Number(edge.targetKey))
          ).toBe(true)
        }
      }
    }
  })

  it('counts edge-disjoint routes over parallel edges by default', () => {
    const graph = createGraphStore(investigationGraph).snapshot()
    const result = maximumFlow(graph, 'gateway', 'orders')!
    expect(result.value).toBe(2)
    expect(result.minimumCut!.edgeIds).toEqual([
      'gateway-orders-slow',
      'gateway-orders-fast'
    ])
    expect(result.paths.map((path) => path.edgeIds)).toEqual([
      ['gateway-orders-slow'],
      ['gateway-orders-fast']
    ])
  })

  it('uses application capacities and reports the bottleneck cut', () => {
    const graph = createGraphStore(investigationGraph).snapshot()
    const result = maximumFlow(graph, 'web', 'archive', {
      capacity: (edge) => edge.data?.capacity ?? 1
    })!
    expect(result.value).toBe(4)
    expect(result.minimumCut!.edgeIds).toEqual(['ledger-archive'])
  })

  it('keeps small capacities beside practically unlimited edges', () => {
    const graph = createGraphStore<unknown, number>({
      nodes: ['s', 'a', 'b', 't'].map((id) => ({ id })),
      edges: [
        { id: 'sa', source: 's', target: 'a', data: Number.MAX_SAFE_INTEGER },
        { id: 'ab', source: 'a', target: 'b', data: 10 },
        { id: 'bt', source: 'b', target: 't', data: Number.MAX_SAFE_INTEGER }
      ]
    }).snapshot()
    const result = maximumFlow(graph, 's', 't', { capacity: weight })!
    expect(result.value).toBe(10)
    expect(result.paths).toEqual([
      { nodeIds: ['s', 'a', 'b', 't'], edgeIds: ['sa', 'ab', 'bt'], flow: 10 }
    ])
    expect(result.minimumCut).toMatchObject({ edgeIds: ['ab'], capacity: 10 })
  })

  it('cancels circulations in the flow decomposition', () => {
    // Undirected triangle with a directed spur can produce a circulation.
    const graph = createGraphStore<unknown, number>({
      nodes: ['s', 'a', 'b', 't'].map((id) => ({ id })),
      edges: [
        { id: 'sa', source: 's', target: 'a', directed: true, data: 2 },
        { id: 'ab', source: 'a', target: 'b', directed: false, data: 5 },
        { id: 'ba', source: 'b', target: 'a', directed: true, data: 5 },
        { id: 'bt', source: 'b', target: 't', directed: true, data: 2 }
      ]
    }).snapshot()
    const result = maximumFlow(graph, 's', 't', { capacity: weight })!
    expect(result.value).toBe(2)
    expect(result.paths.reduce((sum, path) => sum + path.flow, 0)).toBe(2)
  })

  it('stops at the work budget without claiming a minimum cut', () => {
    const result = maximumFlow(completeGraph(8), 0, 7, {
      capacity: weight,
      maxEdgeVisits: 12
    })!
    expect(result.value).toBeGreaterThan(0)
    expect(result.status).toBe('edges')
    expect(result.minimumCut).toBeNull()
    expect(result.edgeVisits).toBeLessThanOrEqual(12)
  })

  it('validates capacities, endpoints and projection', () => {
    const graph = randomGraph(5)
    expect(maximumFlow(graph, 0, 'missing')).toBeNull()
    expect(() => maximumFlow(graph, 0, 0)).toThrow('different nodes')
    expect(() => maximumFlow(graph, 0, 1, { capacity: () => NaN })).toThrow(
      'finite and nonnegative'
    )
    expect(() =>
      maximumFlow(graph, 0, 1, {
        projection: 'sideways' as 'directed'
      })
    ).toThrow(GraphError)
  })
})

describe('path and flow investigations', () => {
  const graph = createGraphStore(investigationGraph).snapshot()

  it('labels every route member and keeps exact parallel edges', () => {
    const result = investigateGraph(graph, graph, {
      kind: 'k-shortest-paths',
      scope: 'source',
      source: 'web',
      target: 'archive',
      options: { k: 3, weight: (edge) => edge.data?.cost ?? 1 }
    })
    expect(result.message).toContain('2 loopless routes; costs 6, 13')
    expect(result.edgeIds).toContain('gateway-orders-slow')
    expect(result.edgeIds).toContain('gateway-orders-fast')
    expect(
      result.rows.find((row) => row.key === 'edge:web-gateway')!.description
    ).toBe('Routes 1, 2 of 2; web → gateway; exact edge web-gateway')
    expect(
      result.rows.find((row) => row.key === 'edge:gateway-orders-slow')!
        .description
    ).toMatch(/^Route 2 of 2; /)
  })

  it('describes flow, capacity and the minimum cut per exact edge', () => {
    const result = investigateGraph(graph, graph, {
      kind: 'maximum-flow',
      scope: 'source',
      source: 'web',
      target: 'archive',
      options: { capacity: (edge) => edge.data?.capacity ?? 1 }
    })
    expect(result.message).toBe(
      'Maximum flow 4 over 2 routes; minimum cut 1 edge with capacity 4.'
    )
    expect(
      result.rows.find((row) => row.key === 'edge:ledger-archive')!.description
    ).toMatch(
      /^Flow 4 of capacity 4 from ledger to archive; minimum-cut edge; /
    )
  })

  it('explains hidden endpoints in visible scope', () => {
    const visible = {
      ...graph,
      nodes: graph.nodes.filter((node) => node.id !== 'archive')
    }
    const result = investigateGraph(graph, visible, {
      kind: 'maximum-flow',
      scope: 'visible',
      source: 'web',
      target: 'archive'
    })
    expect(result.message).toContain('hidden in the visible graph')
    expect(result.rows).toEqual([])
  })
})
