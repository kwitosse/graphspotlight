import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  investigateGraph,
  projectGraphInvestigation,
  type DependencyCycleEvidenceOptions
} from '@graphspotlight/analytics'
import { investigationGraph } from '../examples/shared/investigation-data.js'

const fixture = () => createGraphStore(investigationGraph)
describe('exact graph investigations', () => {
  it('retains the chosen weighted parallel edge and never infers its expensive neighbor', () => {
    const store = fixture(),
      source = store.snapshot()
    const result = investigateGraph(source, source, {
      kind: 'weighted-path',
      scope: 'source',
      source: 'web',
      target: 'archive',
      options: { weight: (edge) => edge.data!.cost }
    })
    expect(result.edgeIds).toEqual([
      'web-gateway',
      'gateway-orders-fast',
      'orders-payments',
      'payments-ledger',
      'ledger-archive'
    ])
    expect(result.details).toMatchObject({ totalWeight: 6 })
    expect(
      projectGraphInvestigation(result, source, source).highlightedEdgeIds
    ).toEqual(result.edgeIds)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.rows[0].target)).toBe(true)
    expect(Object.isFrozen(result.details)).toBe(true)
  })
  it('distinguishes filtered source results from stale visible computations and never widens to grouped aggregates', () => {
    const source = fixture().snapshot()
    const filtered = createGraphStore({
      nodes: investigationGraph.nodes.filter(
        (n) => n.data?.team !== 'Commerce'
      ),
      edges: investigationGraph.edges!.filter((e) =>
        ['web-gateway', 'gateway-events', 'events-worker'].includes(
          String(e.id)
        )
      )
    }).snapshot()
    const request = { kind: 'cycles' as const, scope: 'source' as const }
    const result = investigateGraph(source, source, request)
    const projection = projectGraphInvestigation(result, source, filtered)
    expect(projection.status).toBe('filtered')
    expect(projection.staleReason).toBeNull()
    expect(
      projection.rows.every(
        (row) => !row.available && row.unavailableReason?.includes('Hidden')
      )
    ).toBe(true)
    expect(projection.highlightedEdgeIds).toEqual([])
    expect(
      investigateGraph(source, filtered, {
        kind: 'weighted-path',
        scope: 'visible',
        source: 'web',
        target: 'orders'
      }).message
    ).toContain('endpoints are hidden')
    const grouped = createGraphStore({
      nodes: [{ id: 'commerce-group' }],
      edges: [
        { id: 'aggregate', source: 'commerce-group', target: 'commerce-group' }
      ]
    }).snapshot()
    expect(
      projectGraphInvestigation(result, source, grouped).highlightedEdgeIds
    ).toEqual([])
    const groupedResult = investigateGraph(source, grouped, {
      kind: 'cycles',
      scope: 'visible'
    })
    expect(
      projectGraphInvestigation(groupedResult, source, grouped)
        .highlightedEdgeIds
    ).toEqual(['aggregate'])
    expect(
      groupedResult.rows.every(
        (row) =>
          row.origin === 'visible' &&
          row.description.includes('Visible-only identity')
      )
    ).toBe(true)
    const visibleResult = investigateGraph(source, source, {
      ...request,
      scope: 'visible'
    })
    expect(
      projectGraphInvestigation(visibleResult, source, filtered)
    ).toMatchObject({
      status: 'stale',
      staleReason: 'view',
      highlightedEdgeIds: []
    })
  })
  it('retains historical rows after source edits, marks missing IDs and clears stale highlights', () => {
    const store = fixture(),
      source = store.snapshot()
    const result = investigateGraph(source, source, {
      kind: 'cycles',
      scope: 'source'
    })
    store.removeNode('ledger')
    const projection = projectGraphInvestigation(
      result,
      store.snapshot(),
      store.snapshot()
    )
    expect(projection.staleReason).toBe('source')
    expect(
      projection.rows.find((row) => row.key === 'node:ledger')
    ).toMatchObject({
      label: 'Ledger',
      available: false,
      unavailableReason: expect.stringContaining('no longer exists')
    })
    expect(projection.highlightedNodeIds).toEqual([])
  })
  it('dispatches exact cycles/bridges and bounded communities/ranking without inventing edge results', () => {
    const graph = fixture().snapshot()
    const cycles = investigateGraph(graph, graph, {
      kind: 'cycles',
      scope: 'source'
    })
    expect(cycles.edgeIds).toEqual([
      'orders-payments',
      'payments-ledger',
      'ledger-orders'
    ])
    const critical = investigateGraph(graph, graph, {
      kind: 'critical-connections',
      scope: 'source',
      projection: 'undirected'
    })
    expect(critical.edgeIds).toContain('ledger-archive')
    expect(critical.edgeIds).not.toContain('gateway-orders-fast')
    const communities = investigateGraph(graph, graph, {
      kind: 'communities',
      scope: 'source',
      containingNode: 'orders',
      options: { projection: 'undirected', seed: 7, maxIterations: 0 }
    })
    expect(communities.nodeIds).toEqual(['orders'])
    expect(communities.edgeIds).toEqual([])
    expect(communities.message).toContain('iterations')
    const ranking = investigateGraph(graph, graph, {
      kind: 'ranking',
      scope: 'visible',
      topK: 3,
      options: { maxIterations: 0 }
    })
    expect(ranking.rows).toHaveLength(3)
    expect(ranking.edgeIds).toEqual([])
    expect(ranking.rows[0].description).toContain('Rank 1; PageRank')
    expect(ranking.message).toContain('iterations')
  })
  it('distinguishes empty results from configuration/algorithm/application callback errors', () => {
    const graph = fixture().snapshot()
    const empty = investigateGraph(graph, graph, {
      kind: 'weighted-path',
      scope: 'visible',
      source: 'web',
      target: 'isolated'
    })
    expect(projectGraphInvestigation(empty, graph, graph)).toMatchObject({
      status: 'empty',
      rows: []
    })
    const error = new Error('application cost failed')
    expect(() =>
      investigateGraph(graph, graph, {
        kind: 'weighted-path',
        scope: 'source',
        source: 'web',
        target: 'archive',
        options: {
          weight() {
            throw error
          }
        }
      })
    ).toThrow(error)
    expect(() =>
      investigateGraph(graph, graph, {
        kind: 'ranking',
        scope: 'source',
        topK: 0
      })
    ).toThrow('topK')
    expect(() =>
      investigateGraph(graph, graph, {
        kind: 'critical-connections',
        scope: 'source',
        projection: 'directed'
      } as never)
    ).toThrow()
    expect(() =>
      investigateGraph(graph, graph, {
        kind: 'cycles',
        scope: 'unknown'
      } as never)
    ).toThrow('scope')
  })
})

describe('dependency cycle evidence', () => {
  const snapshot = createGraphStore({
    nodes: [{ id: 'b' }, { id: 2 }, { id: 'sink' }, { id: 'loop' }],
    edges: [
      { id: 'forward', source: 'b', target: 2 },
      { id: 'return', source: 2, target: 'b' },
      { id: 9, source: 'b', target: '2' },
      { id: 'descendant', source: 2, target: 'sink' },
      { id: 'self', source: 'loop', target: 'loop' }
    ]
  }).snapshot()

  const cycles = (cycleEvidence?: DependencyCycleEvidenceOptions) =>
    investigateGraph(snapshot, snapshot, {
      kind: 'cycles',
      scope: 'source',
      cycleEvidence
    })
  const first = {
    componentIndex: 0,
    nodeIds: [2, 'b', 2],
    edgeIds: ['return', 'forward']
  }
  const second = { ...first, edgeIds: ['return', 9] }
  const self = {
    componentIndex: 1,
    nodeIds: ['loop', 'loop'],
    edgeIds: ['self']
  }

  it('returns stable closed routes with exact parallel edge IDs and a self-loop', () => {
    const result = cycles({})
    expect(result.cycleEvidence).toMatchObject({
      routes: [first, second, self],
      workLimitReached: false,
      componentLimitReached: false
    })
    expect(cycles({})).toEqual(result)
    expect(result.details).toEqual(cycles().details)
    expect(result.edgeIds).toEqual(cycles().edgeIds)
    expect(result.rows).toEqual(cycles().rows)
    expect(cycles()).not.toHaveProperty('cycleEvidence')
    expect(Object.isFrozen(result.cycleEvidence)).toBe(true)
    expect(Object.isFrozen(result.cycleEvidence!.routes)).toBe(true)
    expect(Object.isFrozen(result.cycleEvidence!.routes[0].edgeIds)).toBe(true)
  })

  it('reports capped components and still visits later components', () => {
    const result = cycles({ maxRoutesPerComponent: 1 })
    expect(result.cycleEvidence).toMatchObject({
      routes: [first, self],
      workLimitReached: false,
      componentLimitReached: true
    })
    expect(result.message).toContain('per-component route limit reached')
  })

  it('stops inside a return-path search and keeps only fully closed evidence', () => {
    const result = cycles({ maxEdgeVisits: 3 })
    expect(result.cycleEvidence).toMatchObject({
      routes: [first],
      edgeVisits: 3,
      workLimitReached: true,
      componentLimitReached: false
    })
    expect(result.message).toContain(
      'Partial cycle evidence: edge visit budget reached'
    )
    expect(cycles({ maxEdgeVisits: 1 }).cycleEvidence?.routes).toEqual([])
    const full = cycles({}).cycleEvidence!
    expect(cycles({ maxEdgeVisits: full.edgeVisits }).cycleEvidence).toEqual(
      full
    )
    expect(() => cycles({ maxEdgeVisits: 0 })).toThrow('maxEdgeVisits')
    expect(() => cycles({ maxRoutesPerComponent: Infinity })).toThrow(
      'maxRoutesPerComponent'
    )
  })

  it('uses the chosen scope and performs no evidence search for a DAG', () => {
    const visible = createGraphStore({
      nodes: [{ id: 'b' }, { id: 2 }],
      edges: [{ id: 'forward', source: 'b', target: 2 }]
    }).snapshot()
    const result = investigateGraph(snapshot, visible, {
      kind: 'cycles',
      scope: 'visible',
      cycleEvidence: { maxEdgeVisits: 1 }
    })
    expect(result.cycleEvidence).toEqual({
      routes: [],
      edgeVisits: 0,
      workLimitReached: false,
      componentLimitReached: false
    })
    expect(result.message).toBe('No dependency cycles in the chosen scope.')
  })

  it('uses distinct undirected edges and follows the only legal orientation of a mixed cycle', () => {
    const mixed = createGraphStore({
      nodes: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })),
      edges: [
        { id: 'single', source: 'e', target: 'd', directed: false },
        { id: 'link', source: 'a', target: 'b', directed: false },
        { id: 'forward', source: 'a', target: 'c' },
        { id: 'back', source: 'c', target: 'b' },
        { id: 'parallel', source: 'b', target: 'a', directed: false }
      ]
    }).snapshot()
    const result = investigateGraph(mixed, mixed, {
      kind: 'cycles',
      scope: 'source',
      cycleEvidence: {}
    })
    expect(result.edgeIds).toContain('single')
    expect(result.cycleEvidence?.routes).toEqual([
      {
        componentIndex: 0,
        nodeIds: ['a', 'b', 'a'],
        edgeIds: ['link', 'parallel']
      },
      {
        componentIndex: 0,
        nodeIds: ['a', 'c', 'b', 'a'],
        edgeIds: ['forward', 'back', 'link']
      }
    ])
    const reverseSeed = createGraphStore({
      nodes: mixed.nodes.map(({ id }) => ({ id })),
      edges: mixed.edges.filter((edge) => edge.id !== 'parallel')
    }).snapshot()
    expect(
      investigateGraph(reverseSeed, reverseSeed, {
        kind: 'cycles',
        scope: 'source',
        cycleEvidence: {}
      }).cycleEvidence?.routes
    ).toEqual([result.cycleEvidence!.routes[1]])
  })
})
