import { describe, expect, it } from 'vitest'

import {
  GraphError,
  createGraphStore,
  type GraphErrorCode,
  type GraphEvent,
  type GraphEventType,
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

function eventSummary(
  events: readonly GraphEvent[]
): readonly (readonly [GraphEventType, number, string | undefined])[] {
  return events.map((event) => [
    event.type,
    event.version,
    event.type === 'graph:changed' ? event.reason : undefined
  ])
}

describe('graph events', () => {
  it('publishes the graph replacement revision before listeners can interrupt delivery', () => {
    const store = createGraphStore()
    expect(store.getGraphReplacementVersion()).toBe(0)
    store.addNode({ id: 'existing' })
    expect(store.getGraphReplacementVersion()).toBe(0)
    expect(() =>
      store.loadGraph({ nodes: [{ id: 'a' }, { id: 'a' }] })
    ).toThrow()
    expect(store.getGraphReplacementVersion()).toBe(0)

    for (const action of ['load', 'clear'] as const) {
      const eventType = action === 'load' ? 'graph:loaded' : 'graph:cleared'
      const expectedVersion = store.getVersion() + 1
      const failure = new Error('Replacement event interrupted')
      const stop = store.on(eventType, ({ version }) => {
        expect(version).toBe(expectedVersion)
        expect(store.getGraphReplacementVersion()).toBe(version)
        throw failure
      })
      expect(() =>
        action === 'load'
          ? store.loadGraph({ nodes: [{ id: 'loaded' }] })
          : store.clear()
      ).toThrow(failure)
      expect(store.getGraphReplacementVersion()).toBe(expectedVersion)
      expect(store.getNodes().map(({ id }) => id)).toEqual(
        action === 'load' ? ['loaded'] : []
      )
      stop()
    }
  })

  it('subscribes to a specific event type only', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const nodeEvents: string[] = []

    store.on('node:added', (event) => {
      nodeEvents.push(`${event.nodeId}:${event.nodeKey}:${event.version}`)
    })

    store.addNode({ id: 'b' })
    store.addEdge({ source: 'a', target: 'b' })

    expect(nodeEvents).toEqual(['b:b:2'])
  })

  it('lets onAny observe granular events before aggregate events', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.addNode({ id: 'b' })

    expect(eventSummary(events)).toEqual([
      ['node:added', 2, undefined],
      ['graph:changed', 2, 'node:add']
    ])
  })

  it('supports safe idempotent unsubscribe', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const events: GraphEvent[] = []
    const unsubscribe = store.onAny((event) => events.push(event))

    store.addNode({ id: 'b' })
    unsubscribe()
    unsubscribe()
    store.addNode({ id: 'c' })

    expect(eventSummary(events)).toEqual([
      ['node:added', 2, undefined],
      ['graph:changed', 2, 'node:add']
    ])
  })

  it('does not let an old unsubscribe remove a recreated event bucket', () => {
    const store = createGraphStore()
    const events: string[] = []
    const unsubscribe = store.on('node:added', () => {})
    unsubscribe()
    store.on('node:added', (event) => events.push(String(event.nodeId)))

    unsubscribe()
    store.addNode({ id: 'current' })

    expect(events).toEqual(['current'])
  })

  it('emits loadGraph events with final version and counts', () => {
    const store = createGraphStore()
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    expect(
      store.loadGraph({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      })
    ).toEqual({ ok: true, version: 1 })

    expect(eventSummary(events)).toEqual([
      ['graph:loaded', 1, undefined],
      ['graph:changed', 1, 'load']
    ])
    expect(events[0]).toMatchObject({
      type: 'graph:loaded',
      nodeCount: 2,
      edgeCount: 1
    })
  })

  it('emits one bounded summary for atomic position updates', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.updateNodePositions([
      { id: 'b', position: { x: 2, y: 3 } },
      { id: 'a', position: null }
    ])

    expect(events).toEqual([
      {
        type: 'node:positions-updated',
        version: 2,
        updateCount: 2,
        nodeIds: ['b', 'a'],
        nodeKeys: ['b', 'a']
      },
      { type: 'graph:changed', version: 2, reason: 'position:update' }
    ])
  })

  it('emits nothing for empty or failed atomic position updates', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    expect(store.updateNodePositions([])).toEqual({ ok: true, version: 1 })
    expect(() =>
      store.updateNodePositions([
        { id: 'a', position: { x: 1, y: 2 } },
        { id: 'b', position: { x: Infinity, y: 3 } }
      ])
    ).toThrow(GraphError)
    expect(events).toEqual([])
    expect(store.getVersion()).toBe(1)
  })

  it('emits clear events with final version', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    expect(store.clear()).toEqual({ ok: true, version: 2 })

    expect(eventSummary(events)).toEqual([
      ['graph:cleared', 2, undefined],
      ['graph:changed', 2, 'clear']
    ])
  })

  it('emits addNode payloads with the current frozen runtime record', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.addNode({
      id: 'b',
      data: { value: 1 },
      attributes: { color: 'red' },
      position: { x: 2, y: 3 }
    })

    expect(events[0]).toMatchObject({
      type: 'node:added',
      version: 2,
      nodeId: 'b',
      nodeKey: 'b',
      node: {
        id: 'b',
        key: 'b',
        data: { value: 1 },
        attributes: { color: 'red' },
        position: { x: 2, y: 3 },
        needsLayout: false,
        index: 1
      }
    })
    expect(
      events[0]?.type === 'node:added' && Object.isFrozen(events[0].node)
    ).toBe(true)
    expect(eventSummary(events)).toEqual([
      ['node:added', 2, undefined],
      ['graph:changed', 2, 'node:add']
    ])
  })

  it('emits addEdge payloads with the current frozen runtime record', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.addEdge({
      id: 'ab',
      source: 'a',
      target: 'b',
      data: { weight: 2 },
      attributes: { width: 3 }
    })

    expect(events[0]).toMatchObject({
      type: 'edge:added',
      version: 2,
      edgeId: 'ab',
      edgeKey: 'ab',
      edge: {
        id: 'ab',
        key: 'ab',
        source: 'a',
        target: 'b',
        data: { weight: 2 },
        attributes: { width: 3 },
        index: 0
      }
    })
    expect(
      events[0]?.type === 'edge:added' && Object.isFrozen(events[0].edge)
    ).toBe(true)
    expect(eventSummary(events)).toEqual([
      ['edge:added', 2, undefined],
      ['graph:changed', 2, 'edge:add']
    ])
  })

  it('emits removeEdge payloads captured before removal', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 'b' }],
      edges: [{ id: 'edge', source: 1, target: 'b' }]
    })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.removeEdge('edge')

    expect(events[0]).toEqual({
      type: 'edge:removed',
      version: 2,
      edgeId: 'edge',
      edgeKey: 'edge',
      sourceId: 1,
      targetId: 'b'
    })
    expect(eventSummary(events)).toEqual([
      ['edge:removed', 2, undefined],
      ['graph:changed', 2, 'edge:remove']
    ])
  })

  it('emits removeNode connected edge removals in current edge order before node removal', () => {
    const graph: RawGraph = {
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab-1', source: 'a', target: 'b' },
        { id: 'ab-2', source: 'a', target: 'b' },
        { id: 'ca', source: 'c', target: 'a' },
        { id: 'self', source: 'a', target: 'a' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }
    const store = createGraphStore(graph)
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.removeNode('a')

    expect(eventSummary(events)).toEqual([
      ['edge:removed', 2, undefined],
      ['edge:removed', 2, undefined],
      ['edge:removed', 2, undefined],
      ['edge:removed', 2, undefined],
      ['node:removed', 2, undefined],
      ['graph:changed', 2, 'node:remove']
    ])
    expect(
      events
        .filter((event) => event.type === 'edge:removed')
        .map((event) => event.edgeId)
    ).toEqual(['ab-1', 'ab-2', 'ca', 'self'])
    expect(events[4]).toEqual({
      type: 'node:removed',
      version: 2,
      nodeId: 'a',
      nodeKey: 'a',
      removedEdgeIds: ['ab-1', 'ab-2', 'ca', 'self']
    })
  })

  it('emits node data and attributes update payloads', () => {
    const store = createGraphStore<{ count?: number }>({
      nodes: [
        { id: 'a', data: { count: 1 }, attributes: { color: 'red', size: 2 } }
      ]
    })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.updateNodeData('a', { count: 2 })
    store.updateNodeAttributes('a', { size: 3 })

    expect(events[0]).toMatchObject({
      type: 'node:updated',
      version: 2,
      nodeId: 'a',
      nodeKey: 'a',
      node: { data: { count: 2 } },
      change: 'data'
    })
    expect(events[2]).toMatchObject({
      type: 'node:updated',
      version: 3,
      nodeId: 'a',
      nodeKey: 'a',
      node: { attributes: { color: 'red', size: 3 } },
      change: 'attributes'
    })
    expect(eventSummary(events)).toEqual([
      ['node:updated', 2, undefined],
      ['graph:changed', 2, 'node:update'],
      ['node:updated', 3, undefined],
      ['graph:changed', 3, 'node:update']
    ])
  })

  it('emits edge data and attributes update payloads', () => {
    const store = createGraphStore<unknown, { weight?: number }>({
      nodes: [{ id: 'a' }, { id: 'b' }],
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
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.updateEdgeData('ab', { weight: 2 })
    store.updateEdgeAttributes('ab', { width: 3 })

    expect(events[0]).toMatchObject({
      type: 'edge:updated',
      version: 2,
      edgeId: 'ab',
      edgeKey: 'ab',
      edge: { data: { weight: 2 } },
      change: 'data'
    })
    expect(events[2]).toMatchObject({
      type: 'edge:updated',
      version: 3,
      edgeId: 'ab',
      edgeKey: 'ab',
      edge: { attributes: { color: 'blue', width: 3 } },
      change: 'attributes'
    })
    expect(eventSummary(events)).toEqual([
      ['edge:updated', 2, undefined],
      ['graph:changed', 2, 'edge:update'],
      ['edge:updated', 3, undefined],
      ['graph:changed', 3, 'edge:update']
    ])
  })

  it('emits node position update payloads', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', position: { x: 0, y: 0 } }]
    })
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    store.updateNodePosition('a', { x: 4, y: -1 })
    store.updateNodePosition('a', null)

    expect(events[0]).toEqual({
      type: 'node:position-updated',
      version: 2,
      nodeId: 'a',
      nodeKey: 'a',
      position: { x: 4, y: -1 }
    })
    expect(events[2]).toEqual({
      type: 'node:position-updated',
      version: 3,
      nodeId: 'a',
      nodeKey: 'a',
      position: null
    })
    expect(eventSummary(events)).toEqual([
      ['node:position-updated', 2, undefined],
      ['graph:changed', 2, 'position:update'],
      ['node:position-updated', 3, undefined],
      ['graph:changed', 3, 'position:update']
    ])
  })

  it('emits no events and preserves version/state for failed mutations', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }],
      edges: []
    })
    const beforeSnapshot = store.snapshot()
    const events: GraphEvent[] = []

    store.onAny((event) => events.push(event))
    expectGraphError(() => store.addNode({ id: 'a' }), ['DUPLICATE_NODE_ID'])
    expectGraphError(
      () => store.addEdge({ source: 'a', target: 'missing' }),
      ['MISSING_EDGE_TARGET']
    )
    expectGraphError(() => store.removeNode('missing'), ['UNKNOWN_NODE_ID'])
    expectGraphError(
      () => store.updateNodePosition('a', { x: Number.NaN, y: 0 }),
      ['INVALID_POSITION']
    )

    expect(events).toEqual([])
    expect(store.getVersion()).toBe(1)
    expect(store.snapshot()).toEqual(beforeSnapshot)
  })
})
