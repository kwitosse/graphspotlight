import { describe, expect, it, vi } from 'vitest'

import {
  GraphError,
  createGraphStore,
  type GraphBatchOperation,
  type GraphEvent
} from '@graphspotlight/core'

describe('atomic graph batches', () => {
  it('keeps history capture and provenance outside the public batch fields', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const onCommit = vi.fn()
    const edge = { id: '__edge:a->b:0', source: 'a', target: 'b' }
    const operation = {
      type: 'add-edge' as const,
      edge,
      restoreGeneratedId: true
    }
    const options = { id: 'host-batch', onCommit }
    const result = store.applyBatch([operation], options)
    expect(result.batchId).toBe('host-batch')
    expect(onCommit).not.toHaveBeenCalled()
    expect(store.getEdge(edge.id)?.generatedId).toBe(false)
  })

  it('moves a directed link and changes its direction in the same batch', () => {
    const store = createGraphStore({
      nodes: [{ id: 'source' }, { id: 'retired' }, { id: 'active' }],
      edges: [
        { id: 'route', source: 'source', target: 'retired', directed: true }
      ]
    })
    store.applyBatch([
      {
        type: 'update-edge-endpoints',
        id: 'route',
        source: 'source',
        target: 'active',
        directed: false
      }
    ])
    expect(store.getEdge('route')).toMatchObject({
      target: 'active',
      directed: false
    })
  })

  it('applies all operation variants against ordered draft state', () => {
    const store = createGraphStore<{ count?: number }, { weight?: number }>({
      nodes: [{ id: 1 }, { id: 'b' }, { id: 'remove' }],
      edges: [
        { id: 'old', source: 1, target: 'remove' },
        { id: 'keep', source: 1, target: 'b' },
        { id: 'retained', source: 'b', target: 1, data: { weight: 1 } }
      ]
    })

    const operations: GraphBatchOperation<
      { count?: number },
      { weight?: number }
    >[] = [
      { type: 'add-node', node: { id: 'c', data: { count: 1 } } },
      { type: 'add-edge', edge: { source: 'c', target: 'b' } },
      { type: 'update-node-data', id: 'c', data: { count: 2 } },
      { type: 'update-edge-data', id: 'retained', data: { weight: 2 } },
      {
        type: 'update-node-attributes',
        id: 'c',
        attributes: { color: 'red' },
        mode: 'replace'
      },
      {
        type: 'update-edge-attributes',
        id: 'keep',
        attributes: { width: 3 },
        mode: 'replace'
      },
      {
        type: 'update-node-position',
        id: 'c',
        position: { x: 4, y: 5 }
      },
      { type: 'remove-edge', id: 'keep' },
      { type: 'remove-node', id: 'remove' }
    ]
    const serializedOperations = JSON.stringify(operations)
    const result = store.applyBatch(operations, { id: 'mixed' })

    expect(result).toEqual({
      ok: true,
      version: 2,
      batchId: 'mixed',
      operationCount: 9,
      affectedNodeIds: ['c', 'remove'],
      affectedEdgeIds: ['__edge:c->b:3', 'retained', 'keep', 'old']
    })
    expect(store.getNode('c')).toMatchObject({
      data: { count: 2 },
      attributes: { color: 'red' },
      position: { x: 4, y: 5 },
      needsLayout: false
    })
    expect(store.getNode('remove')).toBeUndefined()
    expect(store.getEdges().map((edge) => edge.id)).toEqual([
      'retained',
      '__edge:c->b:3'
    ])
    expect(store.getEdge('retained')?.data).toEqual({ weight: 2 })
    expect(store.getOutgoingEdges('c').map((edge) => edge.target)).toEqual([
      'b'
    ])
    expect(store.getIncomingEdges('b').map((edge) => edge.source)).toEqual([
      'c'
    ])
    expect(store.getIncidentEdges(1).map((edge) => edge.id)).toEqual([
      'retained'
    ])
    expect(store.getNeighbors('c').map((node) => node.id)).toEqual(['b'])
    expect(JSON.stringify(operations)).toBe(serializedOperations)
  })

  it('emits one immutable summary followed by one aggregate change', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const events: GraphEvent[] = []
    store.onAny((event) => events.push(event))

    const result = store.applyBatch([
      { type: 'add-node', node: { id: 'b' } },
      { type: 'add-edge', edge: { id: 'ab', source: 'a', target: 'b' } },
      { type: 'update-node-data', id: 'b', data: { ready: true } }
    ])

    expect(result.batchId).toBe('batch:2')
    expect(events).toEqual([
      {
        type: 'graph:batch-applied',
        version: 2,
        batchId: 'batch:2',
        operationCount: 3,
        affectedNodeIds: ['b'],
        affectedEdgeIds: ['ab'],
        reasons: ['node:add', 'edge:add', 'node:update']
      },
      { type: 'graph:changed', version: 2, reason: 'batch' }
    ])
    const summary = events[0]
    expect(summary?.type).toBe('graph:batch-applied')
    if (summary?.type !== 'graph:batch-applied') return
    expect(Object.isFrozen(summary.affectedNodeIds)).toBe(true)
    expect(Object.isFrozen(summary.affectedEdgeIds)).toBe(true)
    expect(Object.isFrozen(summary.reasons)).toBe(true)
  })

  it('treats an empty batch as a no-op with a correlation result', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const events: GraphEvent[] = []
    store.onAny((event) => events.push(event))

    expect(store.applyBatch([])).toEqual({
      ok: true,
      version: 1,
      batchId: 'batch:1',
      operationCount: 0,
      affectedNodeIds: [],
      affectedEdgeIds: []
    })
    expect(store.applyBatch([], { id: 'empty-check' }).batchId).toBe(
      'empty-check'
    )
    expect(store.getVersion()).toBe(1)
    expect(events).toEqual([])
  })

  it('rolls back state, version, generated sequence, and events after a late failure', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const before = store.snapshot()
    const events: GraphEvent[] = []
    store.onAny((event) => events.push(event))

    expect(() =>
      store.applyBatch([
        { type: 'add-edge', edge: { source: 'a', target: 'b' } },
        { type: 'update-node-position', id: 'a', position: { x: 2, y: 3 } },
        { type: 'add-node', node: { id: 'a' } }
      ])
    ).toThrowError(GraphError)

    expect(store.snapshot()).toEqual(before)
    expect(store.getVersion()).toBe(1)
    expect(events).toEqual([])
    store.addEdge({ source: 'a', target: 'b' })
    expect(store.getEdges()[0]?.id).toBe('__edge:a->b:0')
  })

  it('rolls back generated edge IDs after a later operation collides', () => {
    const reserved = '__edge:a->b:1'
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: reserved, source: 'a', target: 'b' }]
    })
    const before = store.snapshot()
    const events: GraphEvent[] = []
    store.onAny((event) => events.push(event))

    expect(() =>
      store.applyBatch([
        { type: 'update-node-data', id: 'a', data: { valid: true } },
        { type: 'add-edge', edge: { source: 'a', target: 'b' } },
        {
          type: 'add-edge',
          edge: { id: reserved, source: 'a', target: 'b' }
        }
      ])
    ).toThrowError(/Edge id .* already exists/)
    expect(store.snapshot()).toEqual(before)
    expect(store.getVersion()).toBe(1)
    expect(events).toEqual([])

    store.removeEdge(reserved)
    store.addEdge({ source: 'a', target: 'b' })
    expect(store.getEdges()[0]?.id).toBe('__edge:a->b:2')
  })

  it('preserves first-seen stored ID representations across remove and re-add', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 'b' }],
      edges: [{ id: 2, source: 1, target: 'b' }]
    })

    const result = store.applyBatch([
      { type: 'remove-node', id: '1' },
      { type: 'add-node', node: { id: '1' } },
      { type: 'add-edge', edge: { id: '2', source: '1', target: 'b' } }
    ])

    expect(result.affectedNodeIds).toEqual([1])
    expect(result.affectedEdgeIds).toEqual([2])
    expect(store.getNode(1)?.id).toBe('1')
    expect(store.getEdge(2)?.id).toBe('2')
  })

  it('keeps attribute modes and nullable positions consistent with one-item mutations', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', attributes: { keep: true, replace: false } }],
      edges: [
        {
          id: 'loop',
          source: 'a',
          target: 'a',
          attributes: { keep: true, replace: false }
        }
      ]
    })

    store.applyBatch([
      {
        type: 'update-node-attributes',
        id: 'a',
        attributes: { replace: true }
      },
      {
        type: 'update-edge-attributes',
        id: 'loop',
        attributes: { only: 'next' },
        mode: 'replace'
      },
      { type: 'update-node-position', id: 'a', position: null }
    ])

    expect(store.getNode('a')).toMatchObject({
      attributes: { keep: true, replace: true },
      position: null,
      needsLayout: true
    })
    expect(store.getEdge('loop')?.attributes).toEqual({ only: 'next' })
  })

  it('rejects unknown operations and invalid batch IDs before publication', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const before = store.snapshot()

    expect(() =>
      store.applyBatch([{ type: 'unknown' } as unknown as GraphBatchOperation])
    ).toThrowError(/Unknown batch operation type "unknown" at index 0/)
    expect(() => store.applyBatch([], { id: '' })).toThrowError(GraphError)
    expect(store.snapshot()).toEqual(before)
  })

  it('captures operation count before synchronous observers can mutate input', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const operations: GraphBatchOperation[] = [
      { type: 'add-node', node: { id: 'b' } }
    ]
    store.on('graph:batch-applied', () => {
      operations.push({ type: 'add-node', node: { id: 'late' } })
    })

    expect(store.applyBatch(operations).operationCount).toBe(1)
    expect(store.getNode('b')).toBeDefined()
    expect(store.getNode('late')).toBeUndefined()
  })

  it('does not roll back committed state when a synchronous observer throws', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const changed = vi.fn()
    const observerError = new Error('observer failed')
    store.on('graph:batch-applied', () => {
      throw observerError
    })
    store.on('graph:changed', changed)

    expect(() =>
      store.applyBatch([{ type: 'add-node', node: { id: 'b' } }])
    ).toThrow(observerError)
    expect(store.getVersion()).toBe(2)
    expect(store.getNode('b')).toBeDefined()
    expect(changed).not.toHaveBeenCalled()
  })

  it('handles a 5,000-operation insert/delete diagnostic with one commit', () => {
    const store = createGraphStore({ nodes: [{ id: 'root' }] })
    const operations: GraphBatchOperation[] = []
    for (let index = 0; index < 2_000; index += 1) {
      operations.push({ type: 'add-node', node: { id: `n-${index}` } })
      operations.push({
        type: 'add-edge',
        edge: {
          id: `e-${index}`,
          source: index === 0 ? 'root' : `n-${index - 1}`,
          target: `n-${index}`
        }
      })
    }
    for (let index = 0; index < 2_000; index += 2) {
      operations.push({ type: 'remove-node', id: `n-${index}` })
    }
    const events: GraphEvent[] = []
    store.onAny((event) => events.push(event))

    const result = store.applyBatch(operations, { id: 'large-diagnostic' })

    expect(result.operationCount).toBe(5_000)
    expect(store.getVersion()).toBe(2)
    expect(store.getNodes()).toHaveLength(1_001)
    expect(store.getEdges()).toHaveLength(0)
    expect(events.map((event) => event.type)).toEqual([
      'graph:batch-applied',
      'graph:changed'
    ])
  })
})
