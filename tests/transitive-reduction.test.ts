import { describe, expect, it, vi } from 'vitest'

import {
  reduceTransitiveEdges,
  type TransitiveReductionResult
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngineRenderer
} from '@graphspotlight/engine'

type EdgeInput = {
  id: string
  source: string
  target: string
  directed?: boolean
  data?: Record<string, unknown>
}

function snapshot(nodeIds: readonly string[], edges: readonly EdgeInput[]) {
  return createGraphStore({
    nodes: nodeIds.map((id) => ({ id })),
    edges: edges.map((edge) => ({ ...edge }))
  }).snapshot()
}

function reachablePairs(
  graph: GraphSnapshot,
  edgeIds: ReadonlySet<string>
): Set<string> {
  const out = new Map<string, string[]>()
  for (const edge of graph.edges) {
    if (!edgeIds.has(String(edge.id))) continue
    out.set(edge.sourceKey, [
      ...(out.get(edge.sourceKey) ?? []),
      edge.targetKey
    ])
  }
  const pairs = new Set<string>()
  for (const node of graph.nodes) {
    const stack = [...(out.get(node.key) ?? [])]
    const seen = new Set<string>()
    while (stack.length) {
      const next = stack.pop()!
      if (seen.has(next)) continue
      seen.add(next)
      pairs.add(`${node.key}->${next}`)
      stack.push(...(out.get(next) ?? []))
    }
  }
  return pairs
}

function expectSound(graph: GraphSnapshot, result: TransitiveReductionResult) {
  const scope = new Set(result.scopeEdgeIds.map(String))
  const kept = new Set(result.keptEdgeIds.map(String))
  expect(reachablePairs(graph, kept)).toEqual(reachablePairs(graph, scope))
  expect(result.evidence.map((item) => item.edgeId)).toEqual(
    result.removedEdgeIds
  )
  const byId = new Map(graph.edges.map((edge) => [String(edge.id), edge]))
  for (const item of result.evidence) {
    expect(item.pathEdgeIds.length).toBeGreaterThan(0)
    expect(item.pathNodeIds[0]).toBe(item.sourceId)
    expect(item.pathNodeIds.at(-1)).toBe(item.targetId)
    item.pathEdgeIds.forEach((edgeId, i) => {
      expect(kept.has(String(edgeId))).toBe(true)
      const edge = byId.get(String(edgeId))!
      expect(edge.source).toBe(item.pathNodeIds[i])
      expect(edge.target).toBe(item.pathNodeIds[i + 1])
    })
  }
}

describe('reduceTransitiveEdges', () => {
  it('removes direct edges with a longer alternative and explains each one', () => {
    const graph = snapshot(
      ['app', 'api', 'db', 'log', 'isolated'],
      [
        { id: 'app-api', source: 'app', target: 'api' },
        { id: 'api-db', source: 'api', target: 'db' },
        { id: 'app-db', source: 'app', target: 'db' },
        { id: 'api-log', source: 'api', target: 'log' },
        { id: 'app-log', source: 'app', target: 'log' }
      ]
    )
    const result = reduceTransitiveEdges(graph)

    expect(result.status).toBe('reduced')
    expect(result.complete).toBe(true)
    expect(result.removedEdgeIds).toEqual(['app-db', 'app-log'])
    expect(result.keptEdgeIds).toEqual(['app-api', 'api-db', 'api-log'])
    expect(result.evidence[0]).toEqual({
      edgeId: 'app-db',
      sourceId: 'app',
      targetId: 'db',
      reason: 'transitive',
      pathNodeIds: ['app', 'api', 'db'],
      pathEdgeIds: ['app-api', 'api-db']
    })
    expect(result.scopeNodeIds).toContain('isolated')
    expect(Object.isFrozen(result.evidence[0].pathEdgeIds)).toBe(true)
    expectSound(graph, result)
  })

  it('keeps a diamond and removes a shortcut with several alternatives', () => {
    const graph = snapshot(
      ['a', 'b', 'c', 'd'],
      [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ac', source: 'a', target: 'c' },
        { id: 'bd', source: 'b', target: 'd' },
        { id: 'cd', source: 'c', target: 'd' },
        { id: 'ad', source: 'a', target: 'd' }
      ]
    )
    const result = reduceTransitiveEdges(graph)

    expect(result.removedEdgeIds).toEqual(['ad'])
    expect(result.evidence[0].pathEdgeIds).toEqual(['ab', 'bd'])
    expectSound(graph, result)
  })

  it('distinguishes parallel edges and keeps protected edges', () => {
    const graph = snapshot(
      ['a', 'b', 'c'],
      [
        { id: 'ab-1', source: 'a', target: 'b' },
        { id: 'ab-2', source: 'a', target: 'b', data: { contract: true } },
        { id: 'bc', source: 'b', target: 'c' },
        { id: 'ac', source: 'a', target: 'c', data: { contract: true } }
      ]
    )
    const result = reduceTransitiveEdges(graph, {
      protectEdge: (edge) =>
        (edge.data as { contract?: boolean } | undefined)?.contract === true
    })

    expect(result.protectedEdgeIds).toEqual(['ab-2', 'ac'])
    expect(result.removedEdgeIds).toEqual(['ab-1'])
    expect(result.evidence[0]).toMatchObject({
      reason: 'parallel',
      pathEdgeIds: ['ab-2']
    })
    expectSound(graph, result)

    const unprotected = reduceTransitiveEdges(graph)
    expect(unprotected.removedEdgeIds).toEqual(['ab-2', 'ac'])
    expectSound(graph, unprotected)
  })

  it('restricts the scope to one relationship class and a node subset', () => {
    const graph = snapshot(
      ['a', 'b', 'c', 'x'],
      [
        { id: 'ab', source: 'a', target: 'b', data: { kind: 'uses' } },
        { id: 'bc', source: 'b', target: 'c', data: { kind: 'owns' } },
        { id: 'ac', source: 'a', target: 'c', data: { kind: 'uses' } },
        { id: 'ax', source: 'a', target: 'x', data: { kind: 'uses' } },
        { id: 'xc', source: 'x', target: 'c', data: { kind: 'uses' } }
      ]
    )
    const uses = (edge: { data?: unknown }) =>
      (edge.data as { kind: string }).kind === 'uses'

    const all = reduceTransitiveEdges(graph, { edgeFilter: uses })
    expect(all.scopeEdgeIds).toEqual(['ab', 'ac', 'ax', 'xc'])
    expect(all.removedEdgeIds).toEqual(['ac'])
    expect(all.evidence[0].pathEdgeIds).toEqual(['ax', 'xc'])

    const subset = reduceTransitiveEdges(graph, {
      edgeFilter: uses,
      nodeFilter: (node) => node.id !== 'x'
    })
    expect(subset.removedEdgeIds).toEqual([])
    expect(subset.keptEdgeIds).toEqual(['ab', 'ac'])
  })

  it('keeps the full view and explains cycles, loops, mixed direction and budgets', () => {
    const cyclic = reduceTransitiveEdges(
      snapshot(
        ['a', 'b', 'c', 'd'],
        [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c' },
          { id: 'cb', source: 'c', target: 'b' },
          { id: 'ad', source: 'a', target: 'd' }
        ]
      )
    )
    expect(cyclic.status).toBe('cyclic')
    expect(cyclic.complete).toBe(false)
    expect(cyclic.removedEdgeIds).toEqual([])
    expect(cyclic.keptEdgeIds).toEqual(['ab', 'bc', 'cb', 'ad'])
    expect(cyclic.blockingEdgeIds).toEqual(['bc', 'cb'])
    expect(cyclic.explanation).toMatch(/cycle/)

    const loop = reduceTransitiveEdges(
      snapshot(['a'], [{ id: 'aa', source: 'a', target: 'a' }])
    )
    expect(loop).toMatchObject({ status: 'self-loop', blockingEdgeIds: ['aa'] })

    const mixed = reduceTransitiveEdges(
      snapshot(
        ['a', 'b'],
        [{ id: 'ab', source: 'a', target: 'b', directed: false }]
      )
    )
    expect(mixed).toMatchObject({
      status: 'undirected',
      blockingEdgeIds: ['ab']
    })

    const dag = snapshot(
      ['a', 'b', 'c'],
      [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' },
        { id: 'ac', source: 'a', target: 'c' }
      ]
    )
    expect(reduceTransitiveEdges(dag, { maxNodes: 2 }).status).toBe('nodes')
    const work = reduceTransitiveEdges(dag, { maxWork: 3 })
    expect(work.status).toBe('work')
    expect(work.removedEdgeIds).toEqual([])
    expect(() => reduceTransitiveEdges(dag, { maxWork: -1 })).toThrow(/maxWork/)
  })

  it('preserves reachability on generated DAGs deterministically', () => {
    let seed = 7
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    for (let round = 0; round < 25; round++) {
      const count = 5 + Math.floor(random() * 40)
      const ids = Array.from({ length: count }, (_, i) => `n${i}`)
      const edges: EdgeInput[] = []
      for (let i = 0; i < count; i++)
        for (let j = i + 1; j < count; j++)
          if (random() < 0.15) {
            edges.push({
              id: `e${edges.length}`,
              source: ids[i],
              target: ids[j]
            })
            if (random() < 0.1)
              edges.push({
                id: `e${edges.length}`,
                source: ids[i],
                target: ids[j]
              })
          }
      // Shuffle node order so topological order differs from snapshot order.
      const shuffled = [...ids].sort(() => random() - 0.5)
      const graph = snapshot(shuffled, edges)
      const result = reduceTransitiveEdges(graph)
      expect(result.status).toBe('reduced')
      expectSound(graph, result)
      expect(reduceTransitiveEdges(graph)).toEqual(result)
    }
  })
})

describe('transitive reduction recipe on view filters', () => {
  it('hides removed edges without changing source, positions, camera or selection', () => {
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn(() => ({
        type: 'miss' as const,
        screenPoint: { x: 0, y: 0 },
        worldPoint: { x: 0, y: 0 }
      }))
    }
    const engine = createGraphEngine({
      renderer,
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 10, y: 0 } },
          { id: 'c', position: { x: 20, y: 0 } }
        ],
        edges: [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c' },
          { id: 'ac', source: 'a', target: 'c' }
        ]
      }
    })
    const source = engine.snapshot()
    engine.setInteractionState({ selectedEdgeIds: ['ac'] })
    const camera = engine.getViewport()

    const reduction = reduceTransitiveEdges(source)
    const hidden = new Set(reduction.removedEdgeIds.map(String))
    engine.setViewFilters([
      {
        id: 'transitive-reduction',
        kind: 'edge-filter',
        predicate: (edge) => !hidden.has(String(edge.id))
      }
    ])

    expect(engine.viewSnapshot().edges.map((edge) => edge.id)).toEqual([
      'ab',
      'bc'
    ])
    expect(engine.snapshot()).toEqual(source)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['ac'])
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.viewSnapshot().nodes.map((node) => node.position)).toEqual(
      source.nodes.map((node) => node.position)
    )

    engine.setViewFilterEnabled('transitive-reduction', false)
    expect(engine.viewSnapshot().edges).toHaveLength(3)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['ac'])
    expect(reduction.graphVersion).toBe(engine.snapshot().version)
    engine.destroy()
  })
})
