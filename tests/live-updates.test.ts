import { describe, expect, it, vi } from 'vitest'
import { createGraphStore, type GraphId } from '@graphspotlight/core'

import {
  LiveUpdateBuffer,
  type LinkData,
  type LiveEvent,
  type LiveSnapshot,
  type StationData
} from '../examples/performance/live-updates/buffer.js'
import { createLiveFixture } from '../examples/performance/live-updates/fixture.js'

function smallGraph(): LiveSnapshot['graph'] {
  return {
    nodes: [
      { id: 1, data: { region: 'north', generation: 0, load: 0 } },
      { id: 2 }
    ],
    edges: [
      { id: 1, source: 1, target: 2, data: { line: 'original', throughput: 0 } }
    ]
  }
}

function setup(capacity = 16, eventsPerStep = capacity) {
  let now = 0
  const store = createGraphStore<StationData, LinkData>()
  const buffer = new LiveUpdateBuffer(store, {
    capacity,
    eventsPerStep,
    maxSnapshotAttempts: 2,
    snapshotTimeoutMs: 50,
    retryDelayMs: 10,
    now: () => now
  })
  const advance = (ms: number) => {
    now += ms
  }
  const request = () => {
    const step = buffer.step()
    if (step.type !== 'request-snapshot')
      throw new Error('Expected a snapshot request.')
    return step.request
  }
  const bootstrap = (
    snapshot: LiveSnapshot = { cursor: 0, graph: smallGraph() }
  ) => expect(buffer.acceptSnapshot(request(), snapshot)).toBe(true)
  return { store, buffer, advance, request, bootstrap }
}

const load = (sequence: number, value: number, id: GraphId = 1): LiveEvent => ({
  sequence,
  type: 'station-load',
  id,
  value
})

const throughput = (
  sequence: number,
  value: number,
  id: GraphId = 1
): LiveEvent => ({ sequence, type: 'link-throughput', id, value })

const structure = (
  sequence: number,
  operation: Extract<LiveEvent, { type: 'structure' }>['operation']
): LiveEvent => ({ sequence, type: 'structure', operation })

/** Sequential oracle. Each source event is applied individually, without GraphStore or the buffer. */
function reference(initial: LiveSnapshot['graph']) {
  type Node = LiveSnapshot['graph']['nodes'][number]
  type Edge = LiveSnapshot['graph']['edges'][number]
  const nodes = new Map(initial.nodes.map((node) => [String(node.id), node]))
  const edges = new Map(initial.edges.map((edge) => [String(edge.id), edge]))

  function apply(event: LiveEvent): void {
    if (event.type === 'station-load') {
      const key = String(event.id)
      const node = nodes.get(key)!
      nodes.set(key, { ...node, data: { ...node.data, load: event.value } })
    } else if (event.type === 'link-throughput') {
      const key = String(event.id)
      const edge = edges.get(key)!
      edges.set(key, {
        ...edge,
        data: { ...edge.data, throughput: event.value }
      })
    } else {
      const op = event.operation
      switch (op.type) {
        case 'add-node':
          nodes.set(String(op.node.id), op.node)
          break
        case 'add-edge':
          edges.set(String(op.edge.id), op.edge)
          break
        case 'remove-node':
          nodes.delete(String(op.id))
          for (const edge of edges.values())
            if (
              String(edge.source) === String(op.id) ||
              String(edge.target) === String(op.id)
            )
              edges.delete(String(edge.id))
          break
        case 'remove-edge':
          edges.delete(String(op.id))
          break
        case 'update-edge-endpoints': {
          const key = String(op.id)
          const edge = edges.get(key)!
          edges.set(key, {
            ...edge,
            source: op.source,
            target: op.target,
            directed: op.directed ?? edge.directed
          })
          break
        }
      }
    }
  }

  function graph(): { nodes: Node[]; edges: Edge[] } {
    return { nodes: [...nodes.values()], edges: [...edges.values()] }
  }

  return { apply, graph }
}

function expectGraph(
  store: ReturnType<typeof setup>['store'],
  expected: LiveSnapshot['graph']
) {
  const sorted = <T extends { id: GraphId }>(records: readonly T[]) =>
    [...records].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  const nodes = sorted(store.getNodes()).map(
    ({ id, data, label, position }) => ({ id, data, label, position })
  )
  const edges = sorted(store.getEdges()).map(
    ({ id, data, source, target, directed }) => ({
      id,
      data,
      source,
      target,
      directed
    })
  )
  expect(nodes).toEqual(
    sorted(expected.nodes).map(({ id, data, label, position }) => ({
      id,
      data,
      label,
      position: position ?? null
    }))
  )
  expect(edges).toEqual(
    sorted(expected.edges).map(({ id, data, source, target, directed }) => ({
      id,
      data,
      source,
      target,
      directed: directed ?? true
    }))
  )
}

describe('host live-update buffer', () => {
  it('coalesces only telemetry for one typed ID within each structural segment', () => {
    const { buffer, bootstrap, store } = setup()
    bootstrap()
    const events = [
      load(1, 4, '1'),
      throughput(2, 3),
      load(3, 5),
      throughput(4, 6, '1'),
      structure(5, { type: 'remove-node', id: 1 }),
      structure(6, {
        type: 'add-node',
        node: { id: 1, data: { region: 'south', generation: 1 } }
      }),
      structure(7, {
        type: 'add-edge',
        edge: {
          id: 1,
          source: 1,
          target: 2,
          data: { line: 'replacement', generation: 1 }
        }
      }),
      load(8, 7),
      load(9, 8),
      throughput(10, 9),
      structure(11, {
        type: 'update-edge-endpoints',
        id: 1,
        source: 2,
        target: 1,
        directed: false
      }),
      throughput(12, 10)
    ]
    const oracle = reference(smallGraph())
    const observed = vi.fn()
    store.on('graph:batch-applied', observed)
    for (const event of events) {
      oracle.apply(event)
      buffer.receive(event)
    }
    buffer.receive(events[0])
    expect(buffer.status()).toMatchObject({
      phase: 'draining',
      backlog: 12,
      duplicateOrOldEvents: 1
    })
    expect(buffer.step()).toMatchObject({
      type: 'batch',
      fromSequence: 1,
      throughSequence: 12,
      sourceEvents: 12,
      coalescedEvents: 3,
      result: { operationCount: 9, version: 2 }
    })
    expect(observed).toHaveBeenCalledTimes(1)
    expectGraph(store, oracle.graph())
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      sdkVersion: 2,
      appliedThrough: 12
    })
  })

  it('matches ordered single-event replay across normal load and spikes within the queue limit', () => {
    const fixture = createLiveFixture()
    const { buffer, bootstrap, store, advance } = setup(128, 12)
    const initial = fixture.snapshot()
    const oracle = reference(initial.graph)
    bootstrap(initial)
    const timeline: LiveEvent[] = []
    let replayed = 0
    for (let tick = 0; tick < 19; tick++) {
      for (const event of fixture.nextTick()) {
        timeline.push(event)
        buffer.receive(event)
      }
      for (let work = 0; work < 3; work++) {
        advance(5)
        const step = buffer.step()
        if (step.type !== 'batch') {
          expect(step.type).toBe('idle')
          continue
        }
        expect(step.sourceEvents).toBeLessThanOrEqual(12)
        expect(step.result.operationCount).toBeLessThanOrEqual(
          step.sourceEvents
        )
        while (replayed < step.throughSequence)
          oracle.apply(timeline[replayed++])
        expectGraph(store, oracle.graph())
      }
    }
    expect(replayed).toBe(fixture.snapshot().cursor)
    expectGraph(store, fixture.snapshot().graph)
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      overflows: 0,
      discardedEvents: 0,
      gaps: 0
    })
    expect(buffer.status().maxBacklog).toBeGreaterThan(12)
    expect(buffer.status().coalescedEvents).toBeGreaterThan(0)
  })

  it('bounds the shared queue and replaces lost history with a snapshot covering the discarded events', () => {
    const { buffer, bootstrap, store, request, advance } = setup(3, 2)
    bootstrap()
    const oracle = reference(smallGraph())
    const publish = (event: LiveEvent) => {
      oracle.apply(event)
      buffer.receive(event)
      expect(buffer.status().backlog).toBeLessThanOrEqual(3)
    }
    publish(load(1, 10))
    publish(load(2, 20))
    publish(structure(3, { type: 'remove-edge', id: 1 }))
    publish(load(4, 40))
    const stale = request()
    expect(stale.minimumCursor).toBe(3)
    const staleSnapshot = { cursor: 4, graph: oracle.graph() }
    publish(load(5, 50))
    publish(load(6, 60))
    publish(
      structure(7, {
        type: 'add-edge',
        edge: { id: 1, source: 2, target: 1, data: { line: 'restored' } }
      })
    )
    expect(buffer.acceptSnapshot(stale, staleSnapshot)).toBe(false)
    expect(buffer.status()).toMatchObject({
      phase: 'recovering',
      maxBacklog: 3,
      backlog: 1,
      discardedEvents: 6,
      overflows: 2,
      minimumSnapshotCursor: 6,
      appliedThrough: 0,
      recovery: { failure: 'stale-snapshot' }
    })
    expect(buffer.step()).toEqual({ type: 'idle' })
    advance(10)
    const fresh = request()
    const snapshot = { cursor: 7, graph: oracle.graph() }
    publish(throughput(8, 80))
    publish(load(9, 90))
    expect(buffer.acceptSnapshot(stale, staleSnapshot)).toBe(false)
    expect(buffer.acceptSnapshot(fresh, snapshot)).toBe(true)
    expect(buffer.status()).toMatchObject({
      phase: 'draining',
      appliedThrough: 7,
      coveredBySnapshotEvents: 1,
      backlog: 2
    })
    advance(15)
    expect(buffer.step()).toMatchObject({
      type: 'batch',
      fromSequence: 8,
      throughSequence: 9
    })
    expectGraph(store, oracle.graph())
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      appliedThrough: 9,
      lastRecovery: { durationMs: 25, attempts: 2 }
    })
  })

  it('keeps a coherent cursor across a gap, ignores old deliveries, and preserves host node positions', () => {
    const { buffer, bootstrap, store, request, advance } = setup()
    bootstrap()
    store.updateNodePosition(1, { x: 17, y: 2 })
    buffer.receive(load(1, 10))
    buffer.receive(load(3, 30))
    const stale = request()
    expect(stale.minimumCursor).toBe(2)
    buffer.receive(load(5, 50))
    buffer.receive(load(2, 20))
    expect(buffer.status()).toMatchObject({
      phase: 'recovering',
      appliedThrough: 0,
      observedThrough: 5,
      gaps: 2,
      minimumSnapshotCursor: 4,
      duplicateOrOldEvents: 1
    })
    const graph = smallGraph()
    graph.nodes[0].data = { ...graph.nodes[0].data, load: 20 }
    graph.nodes[0].position = { x: 99, y: 99 }
    expect(buffer.acceptSnapshot(stale, { cursor: 2, graph })).toBe(false)
    expect(buffer.status().phase).toBe('recovering')
    expect(store.getNode(1)?.data?.load).toBe(0)
    advance(10)
    graph.nodes[0].data = { ...graph.nodes[0].data, load: 40 }
    expect(buffer.acceptSnapshot(request(), { cursor: 4, graph })).toBe(true)
    expect(buffer.step()).toMatchObject({
      type: 'batch',
      fromSequence: 5,
      throughSequence: 5
    })
    expect(store.getNode(1)).toMatchObject({
      position: { x: 17, y: 2 },
      data: { load: 50 }
    })
    // A snapshot ahead of the stream supersedes old transport deliveries, including those in flight.
    buffer.reset()
    expect(buffer.acceptSnapshot(request(), { cursor: 7, graph })).toBe(true)
    buffer.receive(load(6, 60))
    buffer.receive(load(8, 80))
    expect(buffer.step()).toMatchObject({
      type: 'batch',
      fromSequence: 8,
      throughSequence: 8
    })
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      duplicateOrOldEvents: 2
    })
  })

  it('bounds timeout and failed retries, rejects late responses, and resets explicitly', () => {
    const { buffer, store, advance, request } = setup(2)
    const snapshot = { cursor: 0, graph: smallGraph() }
    const first = request()
    advance(50)
    expect(buffer.acceptSnapshot(first, snapshot)).toBe(false)
    expect(buffer.status()).toMatchObject({
      phase: 'recovering',
      recovery: { attempts: 1, failure: 'timeout' }
    })
    expect(buffer.step()).toEqual({ type: 'idle' })
    advance(10)
    const second = request()
    buffer.rejectSnapshot(second)
    buffer.receive(load(1, 10))
    buffer.receive(load(2, 20))
    expect(buffer.status()).toMatchObject({
      phase: 'blocked',
      observedThrough: 2,
      minimumSnapshotCursor: 2,
      backlog: 0,
      discardedEvents: 2,
      recovery: { attempts: 2, failure: 'request-failed' },
      appliedThrough: null,
      sdkVersion: 0
    })
    advance(200)
    expect(buffer.step()).toEqual({ type: 'idle' })
    buffer.reset()
    const reset = request()
    expect(reset).toMatchObject({ attempt: 1, minimumCursor: 2 })
    expect(buffer.acceptSnapshot(first, snapshot)).toBe(false)
    expect(buffer.acceptSnapshot(second, snapshot)).toBe(false)
    const replacement = smallGraph()
    replacement.nodes[0].data = { ...replacement.nodes[0].data, load: 20 }
    expect(
      buffer.acceptSnapshot(reset, { cursor: 2, graph: replacement })
    ).toBe(true)
    expect(store.getNode(1)?.data?.load).toBe(20)
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      appliedThrough: 2,
      lastRecovery: { reason: 'reset', attempts: 1 }
    })
  })

  it('invalidates a request on reset before its late success or failure can affect the new one', () => {
    const { buffer, request } = setup()
    const beforeReset = request()
    buffer.reset()
    const afterReset = request()
    expect(afterReset).toEqual(beforeReset)
    const snapshot = { cursor: 0, graph: smallGraph() }
    buffer.rejectSnapshot(beforeReset)
    expect(buffer.acceptSnapshot(beforeReset, snapshot)).toBe(false)
    expect(buffer.status()).toMatchObject({
      phase: 'recovering',
      snapshotInFlight: true
    })
    expect(buffer.acceptSnapshot(afterReset, snapshot)).toBe(true)
  })

  it('rolls back rejected deltas and invalid snapshot graphs before resuming from a valid snapshot', () => {
    const { buffer, bootstrap, store, advance, request } = setup()
    bootstrap()
    const before = store.snapshot()
    buffer.receive(load(1, 10))
    buffer.receive(structure(2, { type: 'remove-node', id: 1 }))
    buffer.receive(throughput(3, 30))
    expect(buffer.step()).toEqual({ type: 'idle' })
    expect(store.snapshot()).toEqual(before)
    expect(buffer.status()).toMatchObject({
      phase: 'recovering',
      appliedThrough: 0,
      minimumSnapshotCursor: 3,
      batchFailure: 'rejected'
    })
    const invalid = smallGraph()
    invalid.edges[0].target = 'missing'
    expect(
      buffer.acceptSnapshot(request(), { cursor: 3, graph: invalid })
    ).toBe(false)
    expect(store.snapshot()).toEqual(before)
    expect(buffer.status()).toMatchObject({
      recovery: { failure: 'reconcile-failed' }
    })

    advance(10)
    const good = smallGraph()
    good.nodes[0].data = { ...good.nodes[0].data, load: 30 }
    expect(buffer.acceptSnapshot(request(), { cursor: 3, graph: good })).toBe(
      true
    )
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      appliedThrough: 3,
      batchFailure: null
    })
  })

  it('requires a fresh snapshot when a batch throws after changing the SDK version', () => {
    const { buffer, bootstrap, store, request } = setup()
    bootstrap()
    const apply = store.applyBatch.bind(store)
    vi.spyOn(store, 'applyBatch').mockImplementationOnce((ops, options) => {
      apply(ops, options)
      throw new Error('Simulated post-commit error')
    })
    buffer.receive(load(1, 10))
    expect(buffer.step()).toEqual({ type: 'idle' })
    expect(buffer.status()).toMatchObject({
      appliedThrough: 0,
      sdkVersion: 2,
      phase: 'recovering',
      batchFailure: 'commit-uncertain'
    })
    const graph = smallGraph()
    graph.nodes[0].data = { ...graph.nodes[0].data, load: 10 }
    expect(buffer.acceptSnapshot(request(), { cursor: 1, graph })).toBe(true)
    expect(buffer.status()).toMatchObject({
      phase: 'current',
      appliedThrough: 1,
      batchFailure: null
    })
  })

  it('recovers past invalid telemetry and blocks an unidentifiable source position', () => {
    const { buffer, bootstrap, request } = setup()
    bootstrap()
    buffer.receive(load(1, Number.NaN))
    expect(buffer.status()).toMatchObject({
      phase: 'recovering',
      minimumSnapshotCursor: 1,
      backlog: 0,
      recovery: { reason: 'invalid-event' }
    })
    const active = request()
    buffer.receive(load(Number.NaN, 10))
    expect(
      buffer.acceptSnapshot(active, { cursor: 1, graph: smallGraph() })
    ).toBe(false)
    expect(buffer.status()).toMatchObject({
      phase: 'blocked',
      appliedThrough: 0,
      discardedEvents: 2
    })
  })
})
