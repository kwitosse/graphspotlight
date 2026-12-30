import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  reconcileGraph,
  snapshotToRawGraph,
  type GraphBatchOperation
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'

const fixture = () =>
  createGraphStore({
    nodes: [
      {
        id: 1,
        label: 'A',
        position: { x: 10, y: 20 },
        attributes: { nested: { array: [1, null] } }
      },
      { id: 'b' },
      { id: 'c' }
    ],
    edges: [
      { id: 'ab', source: 1, target: 'b', label: 'old' },
      { id: 'bc', source: 'b', target: 'c' }
    ]
  })

describe('atomic graph reconciliation', () => {
  it('retains snapshot identity/version/events on an equivalent graph', () => {
    const store = fixture(),
      before = store.snapshot(),
      events: string[] = []
    store.onAny((event) => events.push(event.type))
    const result = reconcileGraph(store, snapshotToRawGraph(before))
    expect(result.operationCount).toBe(0)
    expect(result.unchangedNodeIds).toEqual([1, 'b', 'c'])
    expect(result.unchangedEdgeIds).toEqual(['ab', 'bc'])
    expect(store.snapshot()).toEqual(before)
    expect(store.snapshot().nodes).toBe(before.nodes)
    expect(events).toEqual([])
    expect(Object.isFrozen(result.unchangedNodeIds)).toBe(true)
  })
  it('rewires a retained edge before deleting its old endpoint and publishes once', () => {
    const store = fixture(),
      events: string[] = [],
      version = store.snapshot().version
    store.onAny((event) => events.push(event.type))
    const result = reconcileGraph(store, {
      nodes: [
        { id: '1', label: 'Renamed', position: { x: 999, y: 999 } },
        { id: 'c' },
        { id: 'd' }
      ],
      edges: [
        { id: 'ab', source: '1', target: 'd', directed: false, label: 'new' }
      ]
    })
    expect(result).toMatchObject({
      addedNodeIds: ['d'],
      removedNodeIds: ['b'],
      removedEdgeIds: ['bc'],
      updatedEdgeIds: ['ab']
    })
    expect(store.getNode('1')).toMatchObject({
      id: 1,
      label: 'Renamed',
      position: { x: 10, y: 20 }
    })
    expect(store.getEdge('ab')).toMatchObject({
      id: 'ab',
      source: 1,
      target: 'd',
      directed: false,
      label: 'new'
    })
    expect(store.getIncidentEdges('d').map((edge) => edge.id)).toEqual(['ab'])
    expect(store.snapshot().version).toBe(version + 1)
    expect(events).toEqual(['graph:batch-applied', 'graph:changed'])
  })
  it('upserts partial neighbor data without removing existing items or positions', () => {
    const store = fixture(),
      existing = store.getNode('c')
    const result = reconcileGraph(
      store,
      {
        nodes: [{ id: 'new' }],
        edges: [{ id: 'new-edge', source: 1, target: 'new' }]
      },
      { mode: 'upsert' }
    )
    expect(result.addedNodeIds).toEqual(['new'])
    expect(result.removedNodeIds).toEqual([])
    expect(store.getNode('c')).toBe(existing)
    expect(store.snapshot().edges).toHaveLength(3)
  })
  it('matches an explicit batch for a partial update with retained endpoints', () => {
    const store = fixture()
    const reference = fixture()
    const before = store.snapshot()
    const data = new Map([['opaque', 1]])
    const events: unknown[] = []
    const referenceEvents: unknown[] = []
    store.onAny((event) => events.push(event))
    reference.onAny((event) => referenceEvents.push(event))
    const edge = { id: 'parallel', source: 'b', target: 'c', data }
    const loop = { id: 'loop', source: 'c', target: 'c' }
    const result = reconcileGraph(
      store,
      { nodes: [], edges: [edge, loop] },
      { mode: 'upsert' }
    )
    reference.applyBatch([
      { type: 'add-edge', edge },
      { type: 'add-edge', edge: loop }
    ])
    expect(store.snapshot()).toEqual(reference.snapshot())
    expect(events).toEqual(referenceEvents)
    expect(result.unchangedNodeIds).toEqual([1, 'b', 'c'])
    expect(result.unchangedEdgeIds).toEqual(['ab', 'bc'])
    expect(store.getEdge('parallel')?.data).toBe(data)
    expect(store.getIncidentEdges('c').map((item) => item.id)).toEqual([
      'bc',
      'parallel',
      'loop'
    ])
    expect(before.edges.map((item) => item.id)).toEqual(['ab', 'bc'])
  })

  it('rejects invalid upsert endpoints before calling opaque-data equality', () => {
    const store = fixture()
    const before = store.snapshot()
    const events: unknown[] = []
    store.onAny((event) => events.push(event))
    let compared = false
    expect(() =>
      reconcileGraph(
        store,
        {
          nodes: [{ id: 'b', label: 'unpublished' }],
          edges: [{ id: 'ab', source: 'b', target: 'absent' }]
        },
        {
          mode: 'upsert',
          equalNodeData: () => {
            compared = true
            return true
          }
        }
      )
    ).toThrow(GraphError)
    expect(compared).toBe(false)
    expect(store.snapshot()).toEqual(before)
    expect(events).toEqual([])
  })

  it('replaces requested coordinates, clears omitted labels/data/attributes and preserves generated-ID provenance', () => {
    const store = createGraphStore({
      nodes: [
        {
          id: 'a',
          label: 'A',
          data: { value: 1 },
          attributes: { value: 1 },
          position: { x: 1, y: 2 }
        },
        { id: 'b' }
      ],
      edges: [{ source: 'a', target: 'b', label: 'edge' }]
    })
    const edge = store.snapshot().edges[0]
    reconcileGraph(
      store,
      {
        nodes: [{ id: 'a' }, { id: 'b', position: { x: 3, y: 4 } }],
        edges: [{ id: edge.id, source: 'b', target: 'a' }]
      },
      { positions: 'replace' }
    )
    expect(store.getNode('a')).toMatchObject({
      position: null,
      needsLayout: true,
      data: undefined,
      label: undefined,
      attributes: {}
    })
    expect(store.getNode('b')?.position).toEqual({ x: 3, y: 4 })
    expect(store.getEdge(edge.id)).toMatchObject({
      generatedId: true,
      source: 'b',
      target: 'a',
      label: undefined
    })
  })
  it('supports custom opaque-data equality without discarding existing references', () => {
    const data = { count: 1 },
      store = createGraphStore({ nodes: [{ id: 'a', data }], edges: [] })
    const result = reconcileGraph(
      store,
      { nodes: [{ id: 'a', data: { count: 1 } }] },
      { equalNodeData: (a, b) => a?.count === b?.count }
    )
    expect(result.operationCount).toBe(0)
    expect(store.getNode('a')?.data).toBe(data)
  })
  it.each([
    { nodes: [{ id: 1 }, { id: '1' }] },
    { nodes: [{ id: 1 }], edges: [{ source: 1, target: 1 }] },
    {
      nodes: [{ id: 1 }],
      edges: [
        { id: 1, source: 1, target: 1 },
        { id: '1', source: 1, target: 1 }
      ]
    },
    { nodes: [{ id: 1 }], edges: [{ id: 'x', source: 1, target: 'missing' }] },
    { nodes: [{ id: 1, position: { x: NaN, y: 0 } }] },
    { nodes: [{ id: 1, label: true as unknown as string }] }
  ])('rejects invalid incoming graphs without publishing %s', (input) => {
    const store = fixture(),
      before = store.snapshot(),
      events: string[] = []
    store.onAny((event) => events.push(event.type))
    expect(() => reconcileGraph(store, input)).toThrow(GraphError)
    expect(store.snapshot()).toEqual(before)
    expect(store.snapshot().nodes).toBe(before.nodes)
    expect(events).toEqual([])
  })
  it('rejects store-mutating equality callbacks before further callbacks or helper updates', () => {
    const store = fixture()
    let calls = 0
    expect(() =>
      reconcileGraph(store, snapshotToRawGraph(store.snapshot()), {
        equalNodeData: () => {
          calls++
          store.addNode({ id: 'independent' })
          return true
        }
      })
    ).toThrow(GraphError)
    expect(calls).toBe(1)
    expect(store.getNode('independent')).toBeDefined()
    expect(store.getNode(1)?.label).toBe('A')
  })
  it('preserves engine camera/selection for retained IDs without relayout', () => {
    const store = fixture(),
      engine = createGraphEngine({
        store,
        interaction: { selectedNodeIds: [1], selectedEdgeIds: ['ab'] }
      })
    engine.setViewport({ center: { x: 40, y: 50 }, zoom: 2 })
    const viewport = engine.getViewport()
    reconcileGraph(store, { nodes: [{ id: 'extra' }] }, { mode: 'upsert' })
    expect(engine.getViewport()).toEqual(viewport)
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [1],
      selectedEdgeIds: ['ab']
    })
    engine.destroy()
  })
})

describe('label and endpoint batch primitives', () => {
  it('rewires draft incidence including loops and later node removal', () => {
    const store = fixture()
    store.applyBatch([
      { type: 'update-edge-endpoints', id: 'ab', source: 'c', target: 'c' },
      { type: 'remove-node', id: 'b' }
    ])
    expect(store.getEdge('ab')).toMatchObject({ source: 'c', target: 'c' })
    expect(store.getIncidentEdges('c').map((edge) => edge.id)).toEqual(['ab'])
    store.removeNode('c')
    expect(store.getEdge('ab')).toBeUndefined()
  })
  it.each([
    { type: 'update-node-label', id: 1, label: true },
    { type: 'update-edge-label', id: 'ab', label: false },
    { type: 'update-edge-endpoints', id: 'ab', source: 1, target: 'missing' },
    {
      type: 'update-edge-endpoints',
      id: 'ab',
      source: 1,
      target: 'c',
      directed: 'false'
    }
  ])('rolls back preceding changes on invalid operation %s', (operation) => {
    const store = fixture(),
      before = store.snapshot()
    expect(() =>
      store.applyBatch([
        { type: 'add-node', node: { id: 'pending' } },
        operation as GraphBatchOperation
      ])
    ).toThrow(GraphError)
    expect(store.snapshot()).toEqual(before)
    expect(store.snapshot().nodes).toBe(before.nodes)
  })
})
