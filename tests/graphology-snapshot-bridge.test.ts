import { describe, expect, it, vi } from 'vitest'
import { MultiGraph as Graph } from 'graphology'
import { createGraphStore, reconcileGraph } from '@graphspotlight/core'
import {
  captureGraphologySnapshot,
  createGraphologyPullBridge,
  graphSnapshotToGraphology
} from '@graphspotlight/adapter-graphology'

function sourceGraph() {
  const graph = new Graph({ type: 'mixed', multi: true, allowSelfLoops: true })
  graph.addNode('a', {
    label: 'Alpha',
    x: 1,
    y: 2,
    weight: 1,
    nested: { rank: 1 }
  })
  graph.addNode('b', { label: 'Beta', x: 20, y: 30 })
  graph.addNode('', { label: 'Empty' })
  graph.addDirectedEdgeWithKey('e', 'a', 'b', { label: 'links', weight: 2 })
  graph.addDirectedEdgeWithKey('parallel', 'a', 'b', { weight: 3 })
  graph.addUndirectedEdgeWithKey('u', 'b', '', { weight: 4 })
  graph.addUndirectedEdgeWithKey('loop', '', '', { weight: 5 })
  graph.setAttribute('business', 'excluded')
  return graph
}
describe('isolated Graphology snapshots and explicit adoption', () => {
  it('releases live target access when disposed and keeps only the last diagnostic version', () => {
    const source = sourceGraph(),
      store = createGraphStore(),
      bridge = createGraphologyPullBridge({ source, store })
    expect(bridge.pull().status).toBe('applied')
    const getVersion = vi.spyOn(store, 'getVersion')
    bridge.dispose()
    const calls = getVersion.mock.calls.length
    expect(bridge.pull()).toMatchObject({
      status: 'disposed',
      targetVersion: 1,
      targetCommitted: false
    })
    bridge.dispose()
    bridge.getReport()
    expect(getVersion.mock.calls.length).toBe(calls)
    getVersion.mockRestore()
  })
  it('cleans partial listener setup and makes a failed removal terminal without accumulating scopes', () => {
    const source = sourceGraph(),
      store = createGraphStore(),
      originalOn = source.on.bind(source)
    const setup = vi
      .spyOn(source, 'on')
      .mockImplementation((event, listener) => {
        const result = Reflect.apply(originalOn, source, [event, listener])
        if (event === 'edgeAdded') throw new Error('registration failed')
        return result
      })
    const rejected = createGraphologyPullBridge({ source, store })
    expect(rejected.pull()).toMatchObject({
      status: 'error',
      targetCommitted: false
    })
    expect(
      source.eventNames().filter((name) => String(name) !== 'newListener')
    ).toHaveLength(0)
    setup.mockRestore()
    rejected.dispose()
    const originalRemove = source.removeListener.bind(source)
    const removal = vi
      .spyOn(source, 'removeListener')
      .mockImplementation((event, listener) => {
        if (event === 'nodeAdded') throw new Error('removal failed')
        return Reflect.apply(originalRemove, source, [event, listener])
      })
    const bridge = createGraphologyPullBridge({ source, store })
    expect(bridge.pull()).toMatchObject({
      status: 'published-stale',
      targetCommitted: true,
      phase: 'cleanup'
    })
    const retained = source.listenerCount('nodeAdded')
    expect(retained).toBe(1)
    expect(bridge.pull().status).toBe('disposed')
    expect(source.listenerCount('nodeAdded')).toBe(retained)
    expect(source.listenerCount('edgeAdded')).toBe(0)
    source.addNode('new-after-failed-cleanup')
    expect(store.getNode('new-after-failed-cleanup')).toBeUndefined()
    removal.mockRestore()
    source.removeAllListeners()
    bridge.dispose()
  })
  it('captures and pulls the advertised maximum with default limits', () => {
    const source = new Graph()
    for (let i = 0; i < 10000; i++)
      source.addNode('node-' + i, {
        label: 'Service ' + i,
        x: i,
        y: 1,
        size: 5
      })
    for (let i = 0; i < 50000; i++)
      source.addEdgeWithKey(
        'edge-' + i,
        'node-' + (i % 10000),
        'node-' + ((i * 7 + 1) % 10000),
        { label: 'calls', weight: 1.5, color: '#999999', kind: 'http' }
      )
    const store = createGraphStore(),
      bridge = createGraphologyPullBridge({ source, store })
    expect(bridge.pull()).toMatchObject({
      status: 'applied',
      report: { nodes: 10000, edges: 50000 }
    })
    expect(bridge.pull().status).toBe('unchanged')
    bridge.dispose()
  }, 60000)
  it('rejects non-JSON data, accessors, cycles and bounded deep/value/graph input before target writes', () => {
    const source = sourceGraph(),
      store = createGraphStore()
    for (const limits of [
      { maxNodes: 1 },
      { maxEdges: 1 },
      { maxEntries: 2 },
      { maxStringUnits: 2 }
    ]) {
      const bridge = createGraphologyPullBridge({ source, store, limits })
      expect(bridge.pull()).toMatchObject({
        status: 'rejected',
        targetCommitted: false
      })
      bridge.dispose()
    }
    expect(store.getVersion()).toBe(0)
    const cyclic: { self?: unknown } = {}
    cyclic.self = cyclic
    source.setNodeAttribute('a', 'cycle', cyclic)
    expect(() => captureGraphologySnapshot(source)).toThrow('Cyclic')
    source.removeNodeAttribute('a', 'cycle')
    source.setNodeAttribute('a', 'unsupported', () => {})
    expect(() => captureGraphologySnapshot(source)).toThrow('plain JSON')
    source.removeNodeAttribute('a', 'unsupported')
    let reads = 0
    const attributes = source.getNodeAttributes('a')
    Object.defineProperty(attributes, 'getter', {
      enumerable: true,
      configurable: true,
      get() {
        reads++
        return 1
      }
    })
    let problem: unknown
    try {
      captureGraphologySnapshot(source)
    } catch (error) {
      problem = error
    }
    expect(problem).toMatchObject({
      code: 'json',
      path: ['nodes', 'a', 'attributes', 'getter']
    })
    expect(reads).toBe(0)
    delete attributes.getter
    let deep: Record<string, unknown> = {}
    for (let count = 0; count < 1000; count++) deep = { child: deep }
    source.setNodeAttribute('a', 'deep', deep)
    expect(() =>
      captureGraphologySnapshot(source, { limits: { maxDepth: 4 } })
    ).toThrow('depth')
    expect(source.listenerCount('edgeAdded')).toBe(0)
  })
  it('preserves no-op values despite object key order, handles public bulk/clear APIs, and supports explicit upsert', () => {
    const source = new Graph({ type: 'mixed', multi: true }),
      store = createGraphStore()
    source.addNode('a', { nested: { x: 1, y: 2 } })
    const bridge = createGraphologyPullBridge({ source, store })
    bridge.pull()
    const version = store.getVersion()
    source.replaceNodeAttributes('a', { nested: { y: 2, x: 1 } })
    expect(bridge.pull().status).toBe('unchanged')
    expect(store.getVersion()).toBe(version)
    source.updateEachNodeAttributes((_id, attributes) => ({
      ...attributes,
      label: 'Bulk'
    }))
    expect(bridge.pull().status).toBe('applied')
    expect(store.getNode('a')!.label).toBe('Bulk')
    source.clear()
    const upsert = createGraphologyPullBridge({
      source,
      store,
      reconciliation: { mode: 'upsert' }
    })
    expect(upsert.pull().status).toBe('unchanged')
    expect(store.getNode('a')).toBeDefined()
    expect(bridge.pull().status).toBe('applied')
    expect(store.snapshot().nodes).toHaveLength(0)
    bridge.dispose()
    upsert.dispose()
  })
  it('does not treat entering applyBatch as publication when its validation rejects', () => {
    const source = sourceGraph(),
      store = createGraphStore()
    const apply = vi.spyOn(store, 'applyBatch').mockImplementation(() => {
      throw new Error('prepublication validation')
    })
    const bridge = createGraphologyPullBridge({ source, store })
    expect(bridge.pull()).toMatchObject({
      status: 'error',
      targetCommitted: false,
      targetVersion: 0,
      phase: 'publication'
    })
    expect(apply).toHaveBeenCalledTimes(1)
    apply.mockRestore()
    bridge.dispose()
  })
  it('uses an actual Graphology consumer, keeps keys/direction/loops, adopts deletion/rewiring and is a true unchanged no-op', () => {
    const source = sourceGraph(),
      store = createGraphStore({
        nodes: [
          { id: 'a', position: { x: 100, y: 200 } },
          { id: 'old', position: { x: 0, y: 0 } }
        ],
        edges: []
      }),
      changes = vi.fn()
    store.on('graph:changed', changes)
    const bridge = createGraphologyPullBridge({ source, store })
    expect(bridge.pull()).toMatchObject({
      status: 'applied',
      targetCommitted: true,
      report: { graphAttributeKeysExcluded: 1 }
    })
    expect(changes).toHaveBeenCalledTimes(1)
    expect(store.getNode('a')!.position).toEqual({ x: 100, y: 200 })
    expect(store.getEdge('u')!.directed).toBe(false)
    expect(store.getEdge('loop')!.sourceKey).toBe('')
    const snapshot = store.snapshot(),
      empty = store.getNode(''),
      data = store.getNode('a')!.data
    expect(bridge.pull()).toMatchObject({
      status: 'unchanged',
      targetCommitted: false
    })
    expect(store.snapshot().nodes).toBe(snapshot.nodes)
    expect(store.snapshot().edges).toBe(snapshot.edges)
    expect(store.snapshot().version).toBe(snapshot.version)
    expect(changes).toHaveBeenCalledTimes(1)
    expect(Object.isFrozen(source.getNodeAttributes('a'))).toBe(false)
    source.setNodeAttribute('a', 'weight', 7)
    source.dropEdge('e')
    source.addDirectedEdgeWithKey('e', '', 'a', { label: 'rewired', weight: 9 })
    source.dropNode('b')
    expect(bridge.pull()).toMatchObject({
      status: 'applied',
      targetCommitted: true
    })
    expect(store.getNode('b')).toBeUndefined()
    expect(store.getEdge('parallel')).toBeUndefined()
    expect(store.getEdge('e')).toMatchObject({
      id: 'e',
      source: '',
      target: 'a',
      label: 'rewired'
    })
    expect(store.getNode('a')!.attributes.weight).toBe(7)
    expect((data as { weight: number }).weight).toBe(1)
    expect(store.getNode('')!.data).toBe(empty!.data)
    const exported = graphSnapshotToGraphology(store.snapshot())
    expect(exported.report).toMatchObject({
      nodeDataOmitted: 2,
      edgeDataOmitted: 2
    })
    const consumer = new Graph(exported.graph.options)
    consumer.import(exported.graph)
    expect(consumer.nodes()).toEqual(['a', ''])
    expect(consumer.inNeighbors('a')).toEqual([''])
    expect(consumer.isUndirected('loop')).toBe(true)
    consumer.setNodeAttribute('a', 'weight', 999)
    consumer.setAttribute('consumer', 'owned')
    expect(store.getNode('a')!.attributes.weight).toBe(7)
    expect(source.getNodeAttribute('a', 'weight')).toBe(7)
    expect(exported.graph.nodes[0].attributes.weight).toBe(999)
    expect(Object.isFrozen(exported.report)).toBe(true)
    bridge.dispose()
  })
  it('detaches immutable capture data while preserving Core numeric aliases and explicit position policy', () => {
    const source = sourceGraph(),
      captured = captureGraphologySnapshot(source)
    source.setNodeAttribute('a', 'weight', 8)
    expect((captured.graph.nodes[0].data as { weight: number }).weight).toBe(1)
    expect(Object.isFrozen(captured.graph.nodes[0].data)).toBe(true)
    expect(Object.isFrozen(source.getNodeAttributes('a').nested)).toBe(false)
    const numeric = new Graph({ type: 'mixed', multi: true })
    numeric.addNode(1, { x: 4, y: 5 })
    numeric.addNode('', {})
    numeric.addDirectedEdgeWithKey('', 1, '')
    const store = createGraphStore({
      nodes: [{ id: 1, position: { x: 90, y: 80 } }],
      edges: []
    })
    const bridge = createGraphologyPullBridge({
      source: numeric,
      store,
      reconciliation: { positions: 'replace' }
    })
    expect(bridge.pull().status).toBe('applied')
    expect(store.getNode('1')!.id).toBe(1)
    expect(store.getNode(1)!.position).toEqual({ x: 4, y: 5 })
    expect(store.getEdge('')!.sourceKey).toBe('1')
    bridge.dispose()
  })
  it.each(['attribute-event', 'unchanged-event', 'nested-direct'] as const)(
    'rejects source mutation during mapping: %s',
    (kind) => {
      const source = sourceGraph(),
        store = createGraphStore(),
        bridge = createGraphologyPullBridge({
          source,
          store,
          mapping: {
            mapNodeData(id, attributes) {
              if (id === 'a') {
                if (kind === 'attribute-event')
                  source.setNodeAttribute('a', 'weight', 9)
                if (kind === 'unchanged-event')
                  source.setNodeAttribute('a', 'weight', 1)
                if (kind === 'nested-direct')
                  source.getNodeAttributes('a').nested.rank = 9
              }
              return attributes
            }
          }
        })
      expect(bridge.pull()).toMatchObject({
        status: 'rejected',
        targetCommitted: false
      })
      expect(store.getVersion()).toBe(0)
      expect(source.listenerCount('nodeAdded')).toBe(0)
      bridge.dispose()
    }
  )
  it('does not confuse external Target mutation in a comparator with its own commit', () => {
    const source = sourceGraph(),
      store = createGraphStore({
        nodes: [{ id: 'a', data: { previous: true } }],
        edges: []
      })
    let called = false
    const bridge = createGraphologyPullBridge({
      source,
      store,
      reconciliation: {
        equalNodeData() {
          if (!called) {
            called = true
            store.addNode({ id: 'external' })
          }
          return false
        }
      }
    })
    const result = bridge.pull()
    expect(result.targetCommitted).toBe(false)
    expect(result.status).toBe('error')
    expect(store.getNode('external')).toBeDefined()
    expect(store.getNode('b')).toBeUndefined()
    bridge.dispose()
  })
  it('distinguishes a postcommit observer failure and a source change from rejection, without automatic echo/retry', () => {
    const source = sourceGraph(),
      store = createGraphStore(),
      bridge = createGraphologyPullBridge({ source, store })
    const off = store.on('graph:batch-applied', () => {
      source.addNode('later')
      throw new Error('postcommit observer')
    })
    const result = bridge.pull()
    expect(result).toMatchObject({
      status: 'published-stale',
      targetCommitted: true,
      targetVersion: 1,
      phase: 'publication'
    })
    expect(store.getNode('a')).toBeDefined()
    expect(store.getNode('later')).toBeUndefined()
    off()
    expect(bridge.pull().status).toBe('applied')
    expect(store.getNode('later')).toBeDefined()
    bridge.dispose()
  })
  it('reports disposal after publication and rejects reentrant pulls without queuing', () => {
    const source = sourceGraph(),
      store = createGraphStore()
    let nested: unknown
    const bridge = createGraphologyPullBridge({
      source,
      store,
      mapping: {
        mapNodeData(_id, attributes) {
          nested = bridge.pull()
          return attributes
        }
      }
    })
    store.on('graph:batch-applied', () => bridge.dispose())
    expect(bridge.pull()).toMatchObject({
      status: 'published-stale',
      targetCommitted: true
    })
    expect(nested).toMatchObject({ status: 'busy', targetCommitted: false })
    expect(bridge.pull().status).toBe('disposed')
    expect(source.listenerCount('edgeAdded')).toBe(0)
  })
  it('rejects reserved projection collisions and reports omitted opaque data with bounded samples', () => {
    const collision = createGraphStore({
      nodes: [{ id: 'a', label: 'source', attributes: { label: 'business' } }],
      edges: []
    })
    expect(() => graphSnapshotToGraphology(collision.snapshot())).toThrow(
      'Reserved'
    )
    const store = createGraphStore<unknown>({
      nodes: [
        { id: 1, data: () => {} },
        { id: 2, data: new Map() }
      ],
      edges: []
    })
    const exported = graphSnapshotToGraphology(store.snapshot(), {
      limits: { maxDiagnosticIds: 1 }
    })
    expect(exported.report).toMatchObject({
      nodeDataOmitted: 2,
      numericNodeKeys: 2,
      samplesTruncated: true,
      omittedDataSampleIds: ['1']
    })
    const consumer = new Graph(exported.graph.options)
    consumer.import(exported.graph)
    expect(consumer.hasNode(1)).toBe(true)
    expect(() =>
      graphSnapshotToGraphology(store.snapshot(), {
        mapNodeAttributes: () => ({ unsafe: new Date() }) as never
      })
    ).toThrow()
  })
  it('does not call a partly failing external consumer import an atomic success', () => {
    const store = createGraphStore({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: []
      }),
      exported = graphSnapshotToGraphology(store.snapshot()),
      existing = new Graph()
    existing.addNode('existing')
    let active = existing,
      candidate: Graph | undefined
    const adopt = () => {
      candidate = new Graph(exported.graph.options)
      candidate.on('nodeAdded', ({ key }) => {
        if (key === 'b') throw new Error('writer failed')
      })
      candidate.import(exported.graph)
      active = candidate
    }
    expect(adopt).toThrow('writer failed')
    expect(candidate!.order).toBe(2)
    expect(active).toBe(existing)
    expect(existing.nodes()).toEqual(['existing'])
    expect(store.getVersion()).toBe(1)
  })
  it('keeps the structural D02 facade compatible with ordinary Core stores', () => {
    const store = createGraphStore(),
      writes = vi.fn(store.applyBatch.bind(store))
    reconcileGraph(
      {
        snapshot: () => store.snapshot(),
        getVersion: () => store.getVersion(),
        applyBatch: writes
      },
      { nodes: [{ id: 'a' }], edges: [] }
    )
    expect(writes).toHaveBeenCalledTimes(1)
    expect(store.getNode('a')).toBeDefined()
  })
})
