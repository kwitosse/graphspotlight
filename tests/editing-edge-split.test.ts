import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  createEditHistory,
  createPortModel,
  planEdgeSplit,
  type EdgeSplitRequest
} from '@graphspotlight/editing'
import { describe, expect, it, vi } from 'vitest'

const graph: RawGraph = {
  nodes: [
    {
      id: 1,
      attributes: {
        ports: [
          { id: 'out', side: 'right', direction: 'out', maxConnections: 2 }
        ]
      }
    },
    {
      id: '2',
      attributes: {
        ports: [{ id: 'in', side: 'left', direction: 'in', maxConnections: 2 }]
      }
    }
  ],
  edges: [
    {
      id: 'parallel',
      source: '1',
      target: 2,
      attributes: { sourcePort: 'out', targetPort: 'in' }
    },
    {
      id: 4,
      source: '1',
      target: 2,
      directed: true,
      label: 'Original',
      data: { amount: 7 },
      attributes: {
        sourcePort: 'out',
        targetPort: 'in',
        bends: [{ x: 8, y: 5 }],
        trace: 'keep on undo'
      }
    }
  ]
}

function request() {
  return {
    edgeId: '4',
    node: {
      id: 3,
      position: { x: 10, y: 5 },
      attributes: {
        ports: [
          { id: 'receive', side: 'left', direction: 'in', maxConnections: 1 },
          { id: 'send', side: 'right', direction: 'out', maxConnections: 1 }
        ]
      }
    },
    inputPortId: 'receive',
    outputPortId: 'send',
    upstream: {
      id: 5,
      label: 'Incoming',
      attributes: { trace: { zone: 'upstream' }, sourcePort: 'ignored' }
    },
    downstream: { id: '6', data: { amount: 2 } }
  } satisfies EdgeSplitRequest
}

function fixture() {
  const store = createGraphStore(graph)
  return { store, history: createEditHistory(store) }
}

function requirePlan(result: ReturnType<typeof planEdgeSplit>) {
  if (!result.ok) throw new Error(result.message)
  return result.plan
}

describe('public edge split', () => {
  it('publishes only complete split, undo and redo batches and keeps the parallel edge', () => {
    const { store, history } = fixture()
    const before = store.snapshot()
    const parallel = store.getEdge('parallel')
    const events: unknown[] = []
    store.onAny((event) =>
      events.push({
        type: event.type,
        version: event.version,
        edges: store.getEdges().map(({ id }) => id),
        nodes: store.getNodes().map(({ id }) => id)
      })
    )
    const requestInput = request()
    const plan = requirePlan(planEdgeSplit(store, requestInput))
    expect(store.snapshot()).toEqual(before)
    expect(history.getState()).toMatchObject({ undoCount: 0, redoCount: 0 })
    expect(events).toEqual([])

    // The reviewed plain values survive later changes to the caller's request.
    requestInput.node.position.x = 999
    requestInput.node.attributes.ports[0].id = 'changed'
    requestInput.upstream.attributes.trace.zone = 'changed'
    expect(history.commitEdgeSplit(plan)).toMatchObject({
      ok: true,
      result: {
        operationCount: 4,
        affectedNodeIds: [3],
        affectedEdgeIds: [4, 5, '6']
      }
    })
    expect(history.getState()).toMatchObject({
      undoCount: 1,
      redoCount: 0,
      undoLabel: 'Split connection'
    })
    expect(store.getEdge('parallel')).toBe(parallel)
    expect(store.getEdge(4)).toBeUndefined()
    expect(store.getNode(3)?.position).toEqual({ x: 10, y: 5 })
    expect(store.getEdge(5)).toMatchObject({
      id: 5,
      source: '1',
      target: 3,
      directed: true,
      label: 'Incoming'
    })
    expect(store.getEdge(5)?.attributes).toEqual({
      sourcePort: 'out',
      targetPort: 'receive',
      trace: { zone: 'upstream' }
    })
    expect(store.getEdge('6')).toMatchObject({
      id: '6',
      source: 3,
      target: 2,
      directed: true,
      data: { amount: 2 }
    })
    expect(store.getEdge('6')?.attributes).toEqual({
      sourcePort: 'send',
      targetPort: 'in'
    })
    const split = store.snapshot()

    expect(history.undo()).toMatchObject({
      ok: true,
      label: 'Split connection'
    })
    expect(store.getNodes()).toEqual(before.nodes)
    expect(store.getEdges()).toEqual(before.edges)
    expect(store.getEdge(4)?.data).toBe(before.edges[1].data)
    expect(store.getEdge('parallel')).toBe(parallel)
    expect(history.redo()).toMatchObject({
      ok: true,
      label: 'Split connection'
    })
    expect(store.getNodes()).toEqual(split.nodes)
    expect(store.getEdges()).toEqual(split.edges)
    expect(store.getEdge('parallel')).toBe(parallel)
    expect(events).toEqual([
      ...['graph:batch-applied', 'graph:changed'].map((type) => ({
        type,
        version: before.version + 1,
        edges: ['parallel', 5, '6'],
        nodes: [1, '2', 3]
      })),
      ...['graph:batch-applied', 'graph:changed'].map((type) => ({
        type,
        version: before.version + 2,
        edges: ['parallel', 4],
        nodes: [1, '2']
      })),
      ...['graph:batch-applied', 'graph:changed'].map((type) => ({
        type,
        version: before.version + 3,
        edges: ['parallel', 5, '6'],
        nodes: [1, '2', 3]
      }))
    ])
  })

  it('allows the host to discard a proposal and refuses stale, copied and foreign plans', () => {
    const { store, history } = fixture()
    const observer = vi.fn()
    store.onAny(observer)
    const before = store.snapshot()
    // A host can decline by dropping this proposal.
    expect(planEdgeSplit(store, request()).ok).toBe(true)
    expect(store.snapshot()).toEqual(before)
    expect(observer).not.toHaveBeenCalled()
    expect(history.getState().canUndo).toBe(false)

    const plan = requirePlan(planEdgeSplit(store, request()))
    const other = fixture()
    expect(other.store.getVersion()).toBe(plan.baseVersion)
    expect(other.history.commitEdgeSplit(plan)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    expect(history.commitEdgeSplit({ ...plan })).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    store.updateEdgeData('parallel', { note: 'Host update' })
    const changed = store.snapshot()
    observer.mockClear()
    expect(history.commitEdgeSplit(plan)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    expect(store.snapshot()).toEqual(changed)
    expect(history.getState().canUndo).toBe(false)
    expect(observer).not.toHaveBeenCalled()
  })

  it.each([
    ['existing node alias', { node: { id: '1' } }, 'duplicate'],
    ['parallel edge ID', { upstream: { id: 'parallel' } }, 'duplicate'],
    ['original edge alias', { downstream: { id: 4 } }, 'duplicate'],
    ['same normalized segment ID', { upstream: { id: 6 } }, 'duplicate'],
    [
      'invalid node position',
      { node: { id: 3, position: { x: NaN, y: 0 } } },
      'invalid-input'
    ],
    ['unknown input port', { inputPortId: 'missing' }, 'missing-port'],
    ['missing input port', { inputPortId: undefined }, 'port-required'],
    ['wrong input direction', { inputPortId: 'send' }, 'direction'],
    ['missing original edge', { edgeId: 'missing' }, 'missing-edge']
  ] satisfies [string, Partial<EdgeSplitRequest>, string][])(
    'refuses %s without a write or history entry',
    (_case, patch, reason) => {
      const { store, history } = fixture()
      const observer = vi.fn()
      store.onAny(observer)
      const before = store.snapshot()
      expect(planEdgeSplit(store, { ...request(), ...patch })).toMatchObject({
        ok: false,
        reason
      })
      expect(store.snapshot()).toEqual(before)
      expect(history.getState().canUndo).toBe(false)
      expect(observer).not.toHaveBeenCalled()
    }
  )

  it('counts both split segments on a shared port and honors custom attribute keys for undirected edges', () => {
    const store = createGraphStore({
      nodes: [
        {
          id: 'a',
          attributes: {
            sockets: [{ id: 'side-a', side: 'right', direction: 'in' }]
          }
        },
        { id: 'b' }
      ],
      edges: [
        {
          id: 'wire',
          source: 'a',
          target: 'b',
          directed: false,
          attributes: { start: 'side-a' }
        }
      ]
    })
    const history = createEditHistory(store)
    const ports = createPortModel({
      nodeAttribute: 'sockets',
      sourceAttribute: 'start',
      targetAttribute: 'end'
    })
    const split = (maxConnections: number) =>
      planEdgeSplit(
        store,
        {
          edgeId: 'wire',
          node: {
            id: 'joint',
            attributes: {
              sockets: [{ id: 'shared', side: 'left', maxConnections }]
            }
          },
          inputPortId: 'shared',
          outputPortId: 'shared',
          upstream: { id: 'left' },
          downstream: { id: 'right', attributes: { end: 'ignored' } }
        },
        { ports }
      )
    expect(split(1)).toMatchObject({ ok: false, reason: 'capacity' })
    expect(history.commitEdgeSplit(requirePlan(split(2))).ok).toBe(true)
    expect(store.getEdge('left')).toMatchObject({
      directed: false,
      attributes: { start: 'side-a', end: 'shared' }
    })
    expect(store.getEdge('right')?.attributes).toEqual({ start: 'shared' })
  })

  it('handles reentrant and throwing observers without mixing their work into the split history', () => {
    const { store, history } = fixture()
    const plan = requirePlan(planEdgeSplit(store, request()))
    const error = new Error('Observer failed')
    const stop = store.on('graph:batch-applied', () => {
      expect(history.undo()).toMatchObject({ ok: false, reason: 'busy' })
      expect(history.commitEdgeSplit(plan)).toMatchObject({
        ok: false,
        reason: 'busy'
      })
      store.updateNodePosition(3, { x: 30, y: 0 })
      throw error
    })
    expect(() => history.commitEdgeSplit(plan)).toThrow(error)
    stop()
    expect(history.getState()).toMatchObject({ undoCount: 1, recording: false })
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(store.getNode(3)?.position).toEqual({ x: 30, y: 0 })
  })
})
