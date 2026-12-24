import { describe, expect, it } from 'vitest'

import {
  GraphError,
  createGraphStore,
  snapshotToRawGraph,
  type GraphErrorCode,
  type RawGraph
} from '@graphspotlight/core'

function expectGraphError(
  callback: () => unknown,
  expectedCodes: readonly GraphErrorCode[]
): GraphError {
  try {
    callback()
  } catch (error) {
    expect(error).toBeInstanceOf(GraphError)

    const graphError = error as GraphError
    expect(graphError.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([...expectedCodes])
    )

    return graphError
  }

  throw new Error('Expected callback to throw GraphError.')
}

function ids(items: readonly { id: string | number }[]): (string | number)[] {
  return items.map((item) => item.id)
}

describe('graph mutations', () => {
  it('clears graph data, adjacency, bounds, and increments version', () => {
    const store = createGraphStore({
      nodes: [
        { id: 'a', position: { x: 1, y: 2 } },
        { id: 'b', position: { x: 4, y: 6 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    })

    expect(store.clear()).toEqual({ ok: true, version: 2 })
    expect(store.getNodes()).toEqual([])
    expect(store.getEdges()).toEqual([])
    expect(store.getOutgoingEdges('a')).toEqual([])
    expect(store.getIncomingEdges('b')).toEqual([])
    expect(store.getIncidentEdges('a')).toEqual([])
    expect(store.getEdgesBetween('a', 'b')).toEqual([])
    expect(store.getBounds()).toBeNull()

    store.addNode({ id: 'a' })
    store.addNode({ id: 'b' })
    store.addEdge({ source: 'a', target: 'b' })

    expect(ids(store.getEdges())).toEqual(['__edge:a->b:1'])
  })

  it('adds normalized nodes and recomputes bounds', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })

    expect(
      store.addNode({
        id: 'b',
        label: 'Beta',
        data: { kind: 'node' },
        attributes: { color: 'red' },
        position: { x: 3, y: -2 }
      })
    ).toEqual({ ok: true, version: 2 })

    expect(store.getNode('b')).toMatchObject({
      id: 'b',
      key: 'b',
      label: 'Beta',
      data: { kind: 'node' },
      attributes: { color: 'red' },
      position: { x: 3, y: -2 },
      needsLayout: false,
      index: 1
    })
    expect(store.getBounds()).toEqual({
      minX: 3,
      minY: -2,
      maxX: 3,
      maxY: -2,
      width: 0,
      height: 0
    })
  })

  it('rejects duplicate and invalid node additions atomically', () => {
    const store = createGraphStore({ nodes: [{ id: 1 }] })
    const beforeSnapshot = store.snapshot()

    expectGraphError(() => store.addNode({ id: '1' }), ['DUPLICATE_NODE_ID'])
    expect(store.getVersion()).toBe(1)
    expect(store.snapshot()).toEqual(beforeSnapshot)

    expectGraphError(
      () => store.addNode({ id: 'null-position', position: null } as never),
      ['INVALID_POSITION']
    )
    expect(store.getVersion()).toBe(1)

    expectGraphError(
      () =>
        store.addNode({
          id: 'bad-position',
          position: { x: Number.NaN, y: 1 }
        }),
      ['INVALID_POSITION']
    )
    expect(store.getVersion()).toBe(1)
    expect(ids(store.getNodes())).toEqual([1])
  })

  it('adds edges, generated IDs, and adjacency indices', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    })

    expect(store.addEdge({ source: 'a', target: 'b' })).toEqual({
      ok: true,
      version: 2
    })
    expect(
      store.addEdge({
        id: 'ba',
        source: 'b',
        target: 'a',
        directed: false,
        data: { weight: 2 },
        attributes: { width: 3 }
      })
    ).toEqual({ ok: true, version: 3 })
    store.addEdge({ id: 'bc', source: 'b', target: 'c' })

    expect(store.getEdge('__edge:a->b:0')).toMatchObject({
      id: '__edge:a->b:0',
      generatedId: true,
      directed: true,
      index: 0
    })
    expect(store.getEdge('ba')).toMatchObject({
      generatedId: false,
      directed: false,
      data: { weight: 2 },
      attributes: { width: 3 },
      index: 1
    })
    expect(ids(store.getOutgoingEdges('a'))).toEqual(['__edge:a->b:0'])
    expect(ids(store.getIncomingEdges('a'))).toEqual(['ba'])
    expect(ids(store.getIncidentEdges('b'))).toEqual([
      '__edge:a->b:0',
      'ba',
      'bc'
    ])
    expect(ids(store.getEdgesBetween('a', 'b'))).toEqual(['__edge:a->b:0'])
    expect(ids(store.getEdgesBetween('a', 'b', { directed: false }))).toEqual([
      '__edge:a->b:0',
      'ba'
    ])
  })

  it('rejects invalid edge additions atomically', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    })
    const beforeSnapshot = store.snapshot()

    expectGraphError(
      () => store.addEdge({ id: 'ab', source: 'b', target: 'a' }),
      ['DUPLICATE_EDGE_ID']
    )
    expectGraphError(
      () => store.addEdge({ source: 'missing', target: 'a' }),
      ['MISSING_EDGE_SOURCE']
    )
    expectGraphError(
      () => store.addEdge({ source: 'a', target: 'missing' }),
      ['MISSING_EDGE_TARGET']
    )

    expect(store.getVersion()).toBe(1)
    expect(store.snapshot()).toEqual(beforeSnapshot)
  })

  it('does not reuse generated edge IDs after removal', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    })

    store.addEdge({ source: 'a', target: 'b' })
    store.removeEdge('__edge:a->b:0')
    store.addEdge({ source: 'a', target: 'b' })

    expect(ids(store.getEdges())).toEqual(['__edge:a->b:1'])
  })

  it('continues after generated edge IDs of a reloaded graph', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }]
    const link = { source: 'a', target: 'b' }
    const store = createGraphStore({ nodes, edges: [link, link] })
    store.removeEdge('__edge:a->b:0')
    store.addEdge(link)

    const reloaded = createGraphStore(snapshotToRawGraph(store.snapshot()))
    reloaded.addEdge(link)
    reloaded.applyBatch([
      { type: 'add-edge', edge: { ...link, id: '__edge:a->b:7' } },
      { type: 'add-edge', edge: link }
    ])

    expect(ids(reloaded.getEdges())).toEqual(
      [1, 2, 3, 7, 8].map((sequence) => `__edge:a->b:${sequence}`)
    )
  })

  it('removes edges without removing endpoint nodes', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ba', source: 'b', target: 'a' }
      ]
    })

    expect(store.removeEdge('ab')).toEqual({ ok: true, version: 2 })
    expect(ids(store.getNodes())).toEqual(['a', 'b'])
    expect(ids(store.getEdges())).toEqual(['ba'])
    expect(store.getEdge('ab')).toBeUndefined()
    expect(store.getEdges()[0]?.index).toBe(0)
    expect(ids(store.getOutgoingEdges('a'))).toEqual([])
    expect(ids(store.getIncomingEdges('b'))).toEqual([])
    expect(ids(store.getEdgesBetween('a', 'b'))).toEqual([])
    expect(ids(store.getEdgesBetween('a', 'b', { directed: false }))).toEqual([
      'ba'
    ])
  })

  it('removes nodes with connected incoming, outgoing, self-loop, and parallel edges', () => {
    const graph: RawGraph = {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 10, y: 5 } },
        { id: 'c', position: { x: 20, y: 0 } }
      ],
      edges: [
        { id: 'ab-1', source: 'a', target: 'b' },
        { id: 'ab-2', source: 'a', target: 'b' },
        { id: 'ca', source: 'c', target: 'a' },
        { id: 'self', source: 'a', target: 'a' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }
    const store = createGraphStore(graph)

    expect(store.removeNode('a')).toEqual({ ok: true, version: 2 })

    expect(ids(store.getNodes())).toEqual(['b', 'c'])
    expect(store.getNodes().map((node) => node.index)).toEqual([0, 1])
    expect(ids(store.getEdges())).toEqual(['bc'])
    expect(store.getEdges()[0]?.index).toBe(0)
    expect(store.getNode('a')).toBeUndefined()
    expect(store.getEdge('ab-1')).toBeUndefined()
    expect(store.getEdge('ab-2')).toBeUndefined()
    expect(store.getEdge('ca')).toBeUndefined()
    expect(store.getEdge('self')).toBeUndefined()
    expect(ids(store.getOutgoingEdges('b'))).toEqual(['bc'])
    expect(ids(store.getIncomingEdges('c'))).toEqual(['bc'])
    expect(ids(store.getIncidentEdges('b'))).toEqual(['bc'])
    expect(store.getBounds()).toEqual({
      minX: 10,
      minY: 0,
      maxX: 20,
      maxY: 5,
      width: 10,
      height: 5
    })
  })

  it('rejects unknown removals and updates', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }],
      edges: []
    })

    expectGraphError(() => store.removeNode('missing'), ['UNKNOWN_NODE_ID'])
    expectGraphError(() => store.removeEdge('missing'), ['UNKNOWN_EDGE_ID'])
    expectGraphError(
      () => store.updateNodeData('missing', {}),
      ['UNKNOWN_NODE_ID']
    )
    expectGraphError(
      () => store.updateEdgeData('missing', {}),
      ['UNKNOWN_EDGE_ID']
    )
    expect(store.getVersion()).toBe(1)
  })

  it('updates data and attributes without changing order or adjacency', () => {
    const store = createGraphStore<{ value?: number }, { weight?: number }>({
      nodes: [
        { id: 'a', data: { value: 1 }, attributes: { color: 'red', size: 2 } },
        { id: 'b' }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          data: { weight: 1 },
          attributes: { color: 'blue', width: 1 }
        }
      ]
    })

    store.updateNodeData('a', { value: 3 })
    store.updateEdgeData('ab', { weight: 5 })
    store.updateNodeAttributes('a', { size: 4 })
    store.updateNodeAttributes('a', { shape: 'circle' }, 'replace')
    store.updateEdgeAttributes('ab', { width: 2 })
    store.updateEdgeAttributes('ab', { dash: true }, 'replace')

    expect(ids(store.getNodes())).toEqual(['a', 'b'])
    expect(ids(store.getEdges())).toEqual(['ab'])
    expect(store.getNode('a')?.data).toEqual({ value: 3 })
    expect(store.getNode('a')?.attributes).toEqual({ shape: 'circle' })
    expect(store.getEdge('ab')?.data).toEqual({ weight: 5 })
    expect(store.getEdge('ab')?.attributes).toEqual({ dash: true })
    expect(ids(store.getOutgoingEdges('a'))).toEqual(['ab'])
    expect(Object.isFrozen(store.getNode('a'))).toBe(true)
    expect(Object.isFrozen(store.getNode('a')?.attributes)).toBe(true)
    expect(Object.isFrozen(store.getEdge('ab'))).toBe(true)
    expect(Object.isFrozen(store.getEdge('ab')?.attributes)).toBe(true)
  })

  it('updates and clears node positions while recomputing bounds', () => {
    const store = createGraphStore({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 5, y: 5 } }
      ]
    })

    store.updateNodePosition('a', { x: -3, y: 7 })

    expect(store.getNode('a')).toMatchObject({
      position: { x: -3, y: 7 },
      needsLayout: false
    })
    expect(store.getBounds()).toEqual({
      minX: -3,
      minY: 5,
      maxX: 5,
      maxY: 7,
      width: 8,
      height: 2
    })

    store.updateNodePosition('a', null)
    store.updateNodePosition('b', null)

    expect(store.getNode('a')).toMatchObject({
      position: null,
      needsLayout: true
    })
    expect(store.getBounds()).toBeNull()
  })

  it('rejects invalid position updates atomically', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', position: { x: 1, y: 1 } }]
    })
    const beforeSnapshot = store.snapshot()

    expectGraphError(
      () =>
        store.updateNodePosition('a', {
          x: Number.POSITIVE_INFINITY,
          y: 0
        }),
      ['INVALID_POSITION']
    )

    expect(store.getVersion()).toBe(1)
    expect(store.snapshot()).toEqual(beforeSnapshot)
  })

  it('updates many node positions atomically with one version increment', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    })

    expect(
      store.updateNodePositions([
        { id: 'c', position: { x: 8, y: -2 } },
        { id: 'a', position: { x: -4, y: 3 } }
      ])
    ).toEqual({ ok: true, version: 2 })
    expect(store.getNodes()).toMatchObject([
      { id: 'a', position: { x: -4, y: 3 }, needsLayout: false },
      { id: 'b', position: null, needsLayout: true },
      { id: 'c', position: { x: 8, y: -2 }, needsLayout: false }
    ])
    expect(store.getBounds()).toEqual({
      minX: -4,
      minY: -2,
      maxX: 8,
      maxY: 3,
      width: 12,
      height: 5
    })
  })

  it('keeps existing snapshots and resolves indexed edges after record-only updates', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b', data: 1 },
        { id: 'bc', source: 'b', target: 'c', data: 2 }
      ]
    })

    const before = store.snapshot()
    store.updateNodePositions([
      { id: 'a', position: { x: -2, y: 3 } },
      { id: 'b', position: { x: 4, y: 6 } }
    ])
    store.updateEdgeData('ab', 7)
    expect(before.nodes[0].position).toBeNull()
    expect(before.bounds).toBeNull()
    expect(before.edges[0].data).toBe(1)
    expect(store.getNeighbors('a')).toEqual([store.getNode('b')])
    expect(store.getOutgoingEdges('a')).toEqual([store.getEdge('ab')])
    expect(store.getIncomingEdges('b')[0].data).toBe(7)
    expect(store.getEdgesBetween('a', 'b')[0].data).toBe(7)

    store.applyBatch([{ type: 'remove-node', id: 'a' }])
    expect(store.getIncidentEdges('b').map(({ id }) => id)).toEqual(['bc'])
    expect(store.getEdge('ab')).toBeUndefined()
    expect(store.getBounds()).toMatchObject({ minX: 4, minY: 6 })
  })

  it('rolls back all bulk positions when the final update is invalid', () => {
    const store = createGraphStore({
      nodes: [
        { id: 'a', position: { x: 1, y: 1 } },
        { id: 'b', position: { x: 2, y: 2 } }
      ]
    })
    const before = store.snapshot()

    expectGraphError(
      () =>
        store.updateNodePositions([
          { id: 'a', position: { x: 10, y: 10 } },
          { id: 'b', position: { x: Number.NaN, y: 20 } }
        ]),
      ['INVALID_POSITION']
    )
    expect(store.getVersion()).toBe(1)
    expect(store.snapshot()).toEqual(before)
  })

  it('rejects duplicate normalized IDs in bulk position updates', () => {
    const store = createGraphStore({ nodes: [{ id: 1 }] })

    expectGraphError(
      () =>
        store.updateNodePositions([
          { id: 1, position: { x: 1, y: 1 } },
          { id: 1, position: { x: 2, y: 2 } }
        ]),
      ['DUPLICATE_NODE_ID']
    )
    expect(store.getVersion()).toBe(1)
    expect(store.getNode(1)?.position).toBeNull()
  })

  it('keeps selector arrays and records frozen after mutations', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }]
    })

    store.addNode({ id: 'b' })
    store.addEdge({ id: 'ab', source: 'a', target: 'b' })

    expect(Object.isFrozen(store.getNodes())).toBe(true)
    expect(Object.isFrozen(store.getEdges())).toBe(true)
    expect(Object.isFrozen(store.getOutgoingEdges('a'))).toBe(true)
    expect(Object.isFrozen(store.getIncomingEdges('b'))).toBe(true)
    expect(Object.isFrozen(store.getIncidentEdges('a'))).toBe(true)
    expect(Object.isFrozen(store.getEdgesBetween('a', 'b'))).toBe(true)
    expect(Object.isFrozen(store.getNeighbors('a'))).toBe(true)
    expect(Object.isFrozen(store.snapshot())).toBe(true)
    expect(Object.isFrozen(store.getNode('a'))).toBe(true)
    expect(Object.isFrozen(store.getEdge('ab'))).toBe(true)
  })
})
