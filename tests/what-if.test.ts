import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { analyzeWhatIf, getWhatIfStaleness } from '@graphspotlight/analytics'

/**
 * web -> gateway =(fast|slow)=> orders -> payments -> ledger -> orders (cycle)
 * gateway -> queue -> worker ; isolated sandbox
 */
const store = () =>
  createGraphStore({
    nodes: [
      'web',
      'gateway',
      'orders',
      'payments',
      'ledger',
      'queue',
      'worker',
      'sandbox'
    ].map((id) => ({ id, position: { x: 0, y: 0 } })),
    edges: [
      { id: 'web-gateway', source: 'web', target: 'gateway' },
      { id: 'fast', source: 'gateway', target: 'orders' },
      { id: 'slow', source: 'gateway', target: 'orders' },
      { id: 'orders-payments', source: 'orders', target: 'payments' },
      { id: 'payments-ledger', source: 'payments', target: 'ledger' },
      { id: 'ledger-orders', source: 'ledger', target: 'orders' },
      { id: 'gateway-queue', source: 'gateway', target: 'queue' },
      { id: 'queue-worker', source: 'queue', target: 'worker' }
    ]
  })

describe('what-if reachability', () => {
  it('keeps everything reachable when only one parallel edge is removed', () => {
    const graph = store().snapshot()
    const result = analyzeWhatIf(
      graph,
      { hypothesis: 'Fast link down', removedEdgeIds: ['fast'] },
      { roots: ['web'] }
    )
    expect(result.status).toBe('complete')
    expect(result.lostNodeIds).toEqual([])
    expect(result.reroutedNodeIds).toEqual(['orders', 'payments', 'ledger'])
    expect(result.evidence[0]).toEqual({
      nodeId: 'orders',
      kind: 'rerouted',
      baselinePath: {
        nodeIds: ['web', 'gateway', 'orders'],
        edgeIds: ['web-gateway', 'fast']
      },
      alternativePath: {
        nodeIds: ['web', 'gateway', 'orders'],
        edgeIds: ['web-gateway', 'slow']
      }
    })
    expect(result.message).toContain('Fast link down')
  })

  it('reports lost nodes with baseline path evidence and no alternative', () => {
    const graph = store().snapshot()
    const result = analyzeWhatIf(
      graph,
      { hypothesis: 'Gateway removed', removedNodeIds: ['gateway'] },
      { roots: ['web'] }
    )
    expect(result.removedNodeIds).toEqual(['gateway'])
    expect(result.detachedEdgeIds).toEqual([
      'web-gateway',
      'fast',
      'slow',
      'gateway-queue'
    ])
    expect(result.lostNodeIds).toEqual([
      'orders',
      'payments',
      'ledger',
      'queue',
      'worker'
    ])
    expect(result.baseline.reachableNodeIds).toContain('gateway')
    expect(result.scenario.reachableNodeIds).toEqual(['web'])
    const worker = result.evidence.find((item) => item.nodeId === 'worker')
    expect(worker).toEqual({
      nodeId: 'worker',
      kind: 'lost',
      baselinePath: {
        nodeIds: ['web', 'gateway', 'queue', 'worker'],
        edgeIds: ['web-gateway', 'gateway-queue', 'queue-worker']
      },
      alternativePath: null
    })
    // Components: before {main}, {sandbox}; after {web}, {orders..}, {queue..}, {sandbox}
    expect(result.baseline.componentCount).toBe(2)
    expect(result.scenario.componentCount).toBe(4)
  })

  it('handles cycles without double counting and respects direction', () => {
    const graph = store().snapshot()
    const out = analyzeWhatIf(
      graph,
      { hypothesis: 'Cycle cut', removedEdgeIds: ['ledger-orders'] },
      { roots: ['ledger'] }
    )
    expect(out.baseline.reachableNodeIds).toEqual([
      'orders',
      'payments',
      'ledger'
    ])
    expect(out.lostNodeIds).toEqual(['orders', 'payments'])

    // Upstream view: who can still reach the ledger?
    const upstream = analyzeWhatIf(
      graph,
      { hypothesis: 'Payments removed', removedNodeIds: ['payments'] },
      { roots: ['ledger'], direction: 'in' }
    )
    expect(upstream.baseline.reachableNodeIds).toEqual([
      'web',
      'gateway',
      'orders',
      'payments',
      'ledger'
    ])
    expect(upstream.lostNodeIds).toEqual(['web', 'gateway', 'orders'])
  })

  it('treats undirected edges as two-way and direction both as undirected projection', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c'].map((id) => ({ id })),
      edges: [
        { id: 'ab', source: 'a', target: 'b', directed: false },
        { id: 'cb', source: 'c', target: 'b' }
      ]
    }).snapshot()
    const scenario = { hypothesis: 'nothing removed' }
    expect(
      analyzeWhatIf(graph, scenario, { roots: ['b'] }).baseline.reachableNodeIds
    ).toEqual(['a', 'b'])
    expect(
      analyzeWhatIf(graph, scenario, { roots: ['b'], direction: 'both' })
        .baseline.reachableNodeIds
    ).toEqual(['a', 'b', 'c'])
    const cut = analyzeWhatIf(
      graph,
      { hypothesis: 'ab cut', removedEdgeIds: ['ab'] },
      { roots: ['b'] }
    )
    expect(cut.lostNodeIds).toEqual(['a'])
  })

  it('reports unknown ids, removed roots and no-path answers explicitly', () => {
    const graph = store().snapshot()
    const unknown = analyzeWhatIf(
      graph,
      {
        hypothesis: 'Typos',
        removedNodeIds: ['nope'],
        removedEdgeIds: ['missing']
      },
      { roots: ['web', 'ghost'] }
    )
    expect(unknown.unknownIds).toEqual({
      nodes: ['nope'],
      edges: ['missing'],
      roots: ['ghost']
    })
    expect(unknown.lostNodeIds).toEqual([])

    const sandbox = analyzeWhatIf(
      graph,
      { hypothesis: 'Sandbox root', removedEdgeIds: ['fast'] },
      { roots: ['sandbox'] }
    )
    expect(sandbox.baseline.reachableNodeIds).toEqual(['sandbox'])
    expect(sandbox.lostNodeIds).toEqual([])

    const rootRemoved = analyzeWhatIf(
      graph,
      { hypothesis: 'Entry removed', removedNodeIds: ['web'] },
      { roots: ['web'] }
    )
    expect(rootRemoved.scenario.reachableNodeIds).toEqual([])
    expect(rootRemoved.lostNodeIds).toHaveLength(6)
    expect(rootRemoved.message).toContain('Every root is removed')
  })

  it('enforces work and evidence budgets', () => {
    const graph = store().snapshot()
    const tight = analyzeWhatIf(
      graph,
      { hypothesis: 'Gateway removed', removedNodeIds: ['gateway'] },
      { roots: ['web'], maxWork: 10 }
    )
    expect(tight.status).toBe('budget-exceeded')
    expect(tight.lostNodeIds).toEqual([])
    expect(tight.message).toContain('10 work units')

    const few = analyzeWhatIf(
      graph,
      { hypothesis: 'Gateway removed', removedNodeIds: ['gateway'] },
      { roots: ['web'], maxEvidence: 2 }
    )
    expect(few.evidence).toHaveLength(2)
    expect(few.evidenceTruncated).toBe(true)
    expect(few.work).toBeGreaterThan(0)

    expect(() =>
      analyzeWhatIf(graph, { hypothesis: ' ' }, { roots: ['web'] })
    ).toThrow(TypeError)
    expect(() =>
      analyzeWhatIf(graph, { hypothesis: 'x' }, { roots: [] })
    ).toThrow(TypeError)
    expect(() =>
      analyzeWhatIf(graph, { hypothesis: 'x' }, { roots: ['web'], maxWork: 0 })
    ).toThrow(RangeError)
  })

  it('never mutates the canonical graph and tracks topology staleness', () => {
    const graphStore = store()
    const before = graphStore.snapshot()
    const frozen = JSON.stringify(before)
    const result = analyzeWhatIf(
      before,
      { hypothesis: 'Gateway removed', removedNodeIds: ['gateway'] },
      { roots: ['web'] }
    )
    expect(JSON.stringify(graphStore.snapshot())).toBe(frozen)
    expect(result.sourceVersion).toBe(before.version)
    expect(getWhatIfStaleness(result, graphStore.snapshot())).toBe('current')

    graphStore.updateNodePosition('web', { x: 50, y: 50 })
    expect(getWhatIfStaleness(result, graphStore.snapshot())).toBe('current')

    graphStore.removeEdge('slow')
    expect(getWhatIfStaleness(result, graphStore.snapshot())).toBe('stale')
  })
})
