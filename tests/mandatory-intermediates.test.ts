import { describe, expect, it } from 'vitest'
import {
  analyzeMandatoryIntermediates,
  getMandatoryIntermediatesStaleness
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  type GraphId,
  type RawEdge
} from '@graphspotlight/core'

const connections: [GraphId, GraphId][] = [
  ['S', 'A'],
  ['A', 'G'],
  ['G', 'T'],
  ['S', 'B'],
  ['B', 'G'],
  ['T', 'S']
]

function fixture(extra: RawEdge[] = []) {
  return createGraphStore({
    nodes: ['T', 'B', 'G', 'A', 'S', 'isolate'].map((id) => ({ id })),
    edges: [
      ...connections.map(([source, target], index) => ({
        id: index,
        source,
        target,
        directed: true
      })),
      ...extra
    ]
  })
}

describe('directed mandatory intermediates', () => {
  it('finds the shared transfer node and removes it from the answer on a bypass', () => {
    const store = fixture()
    const graph = store.snapshot()
    const baseline = analyzeMandatoryIntermediates(graph, 'S', 'T')
    expect(baseline.status).toBe('complete')
    expect(baseline).toMatchObject({
      status: 'complete',
      graphVersion: graph.version,
      sourceId: 'S',
      targetId: 'T',
      mandatoryNodeIds: ['G']
    })
    expect(Object.isFrozen(baseline)).toBe(true)
    if (baseline.status !== 'complete') throw new Error('Expected an answer')
    expect(Object.isFrozen(baseline.mandatoryNodeIds)).toBe(true)

    store.addEdge({ id: 'bypass', source: 'B', target: 'T', directed: true })
    const updated = store.snapshot()
    expect(getMandatoryIntermediatesStaleness(baseline, updated)).toBe('stale')
    expect(analyzeMandatoryIntermediates(updated, 'S', 'T')).toMatchObject({
      status: 'complete',
      mandatoryNodeIds: []
    })
  })

  it('preserves the answer with loops and parallel links on either topology', () => {
    const graph = fixture([
      { id: 'loop', source: 'G', target: 'G' },
      { id: 'parallel', source: 'A', target: 'G' },
      { id: 'loop-source', source: 'S', target: 'S' }
    ])
    expect(
      analyzeMandatoryIntermediates(graph.snapshot(), 'S', 'T')
    ).toMatchObject({
      status: 'complete',
      mandatoryNodeIds: ['G']
    })
    graph.addEdge({ id: 'bypass', source: 'B', target: 'T' })
    expect(
      analyzeMandatoryIntermediates(graph.snapshot(), 'S', 'T')
    ).toMatchObject({
      status: 'complete',
      mandatoryNodeIds: []
    })
  })

  it('preserves stored IDs and snapshot order instead of dominator-chain order', () => {
    const graph = createGraphStore({
      nodes: [{ id: 4 }, { id: 2 }, { id: 1 }, { id: 3 }],
      edges: [
        { source: 1, target: 3 },
        { source: '3', target: 2 },
        { source: 2, target: '4' }
      ]
    }).snapshot()
    expect(analyzeMandatoryIntermediates(graph, '1', '4')).toMatchObject({
      status: 'complete',
      sourceId: 1,
      targetId: 4,
      mandatoryNodeIds: [2, 3]
    })
  })

  it('distinguishes missing, identical, unreachable and undirected questions', () => {
    const graph = fixture().snapshot()
    expect(analyzeMandatoryIntermediates(graph, 'unknown', 'T')).toMatchObject({
      status: 'missing-endpoint',
      sourceId: null,
      targetId: 'T'
    })
    expect(analyzeMandatoryIntermediates(graph, 'S', 'S')).toMatchObject({
      status: 'same-endpoint'
    })
    expect(analyzeMandatoryIntermediates(graph, 'isolate', 'T')).toMatchObject({
      status: 'unreachable'
    })
    const mixed = fixture([
      {
        id: 'undirected',
        source: 'isolate',
        target: 'isolate',
        directed: false
      }
    ]).snapshot()
    const result = analyzeMandatoryIntermediates(mixed, 'S', 'T')
    expect(result).toMatchObject({ status: 'undirected' })
    expect(result).not.toHaveProperty('mandatoryNodeIds')
  })

  it('charges indexing, traversal, fixed-point work and output without exposing partial results', () => {
    const graph = fixture().snapshot()
    const complete = analyzeMandatoryIntermediates(graph, 'S', 'T')
    expect(complete.status).toBe('complete')
    const { work } = complete
    expect(
      analyzeMandatoryIntermediates(graph, 'S', 'T', { maxWork: work })
    ).toEqual(complete)
    for (let maxWork = 0; maxWork < work; maxWork += 1) {
      const result = analyzeMandatoryIntermediates(graph, 'S', 'T', { maxWork })
      expect(result).toMatchObject({ status: 'budget-exceeded' })
      expect(result.work).toBeLessThanOrEqual(maxWork)
      expect(result).not.toHaveProperty('mandatoryNodeIds')
      expect(result).not.toHaveProperty('topology')
    }
    expect(() =>
      analyzeMandatoryIntermediates(graph, 'S', 'T', { maxWork: Infinity })
    ).toThrow(RangeError)
    expect(() =>
      analyzeMandatoryIntermediates(graph, 'S', 'T', { maxWork: -1 })
    ).toThrow(RangeError)
    expect(() =>
      analyzeMandatoryIntermediates(graph, 'S', 'T', { maxWork: 1.2 })
    ).toThrow(RangeError)
  })

  it('distinguishes source topology from filters and catches rewires with unchanged IDs and version', () => {
    const source = fixture([
      { id: 'bypass', source: 'B', target: 'T' }
    ]).snapshot()
    const visible = {
      ...source,
      edges: source.edges.filter(({ id }) => id !== 'bypass')
    }
    const sourceResult = analyzeMandatoryIntermediates(source, 'S', 'T')
    const visibleResult = analyzeMandatoryIntermediates(visible, 'S', 'T')
    if (
      sourceResult.status !== 'complete' ||
      visibleResult.status !== 'complete'
    )
      throw new Error('Expected an answer for each scope')
    expect(sourceResult.mandatoryNodeIds).toEqual([])
    expect(visibleResult.mandatoryNodeIds).toEqual(['G'])
    expect(sourceResult.topology).not.toBe(visibleResult.topology)
    expect(getMandatoryIntermediatesStaleness(visibleResult, visible)).toBe(
      'current'
    )
    expect(getMandatoryIntermediatesStaleness(visibleResult, source)).toBe(
      'stale'
    )
    const rewired = {
      ...visible,
      edges: visible.edges.map((edge) =>
        edge.id === 4 ? { ...edge, target: 'T', targetKey: 'T' } : edge
      )
    }
    expect(getMandatoryIntermediatesStaleness(visibleResult, rewired)).toBe(
      'stale'
    )
    expect(analyzeMandatoryIntermediates(rewired, 'S', 'T')).toMatchObject({
      status: 'complete',
      mandatoryNodeIds: []
    })
    const hidden = {
      ...visible,
      nodes: visible.nodes.filter(({ id }) => id !== 'S')
    }
    expect(getMandatoryIntermediatesStaleness(visibleResult, hidden)).toBe(
      'stale'
    )
    expect(analyzeMandatoryIntermediates(hidden, 'S', 'T').status).toBe(
      'missing-endpoint'
    )
  })
})
