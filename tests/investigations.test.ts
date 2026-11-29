import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  investigateGraph,
  projectGraphInvestigation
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
