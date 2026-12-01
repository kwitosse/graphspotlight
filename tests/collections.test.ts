import { describe, expect, it, vi } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphEvent,
  type NeighborDirection
} from '@graphspotlight/core'

function graph() {
  return createGraphStore<number, number>({
    nodes: [
      { id: 1, data: 10 },
      { id: 'b', data: 20 },
      { id: 'c', data: 30 },
      { id: 'isolated', data: 40 }
    ],
    edges: [
      { id: 2, source: 1, target: 'b', data: 1 },
      { id: 'parallel', source: 1, target: 'b', data: 2 },
      { id: 'reverse', source: 'c', target: 1, data: 3 },
      { id: 'undirected', source: 'b', target: 'c', directed: false, data: 4 },
      { id: 'loop', source: 1, target: 1, data: 5 }
    ]
  })
}

describe('runtime collections', () => {
  it('normalizes requested IDs, ignores missing IDs and preserves store order', () => {
    const store = graph()
    expect(store.nodes(['c', '1', 1, 'missing', NaN, 'b']).ids()).toEqual([
      1,
      'b',
      'c'
    ])
    expect(store.edges(['loop', '2', 2, Infinity, 'missing']).ids()).toEqual([
      2,
      'loop'
    ])
    expect(store.nodes([]).size).toBe(0)
    expect(store.edges([]).size).toBe(0)
    expect(store.nodes().has('1')).toBe(true)
    expect(store.edges().has('2')).toBe(true)
    expect(store.nodes().has(NaN)).toBe(false)
    expect(store.edges().has('missing')).toBe(false)
    expect(store.nodes().keys()).toEqual(['1', 'b', 'c', 'isolated'])
  })

  it('returns frozen containers and current records without cloning opaque data', () => {
    const data = { count: 1 }
    const store = createGraphStore({
      nodes: [{ id: 'a', data }],
      edges: [{ id: 'loop', source: 'a', target: 'a', data }]
    })
    const nodes = store.nodes()
    const edges = store.edges()
    for (const value of [
      nodes,
      edges,
      nodes.toArray(),
      edges.toArray(),
      nodes.ids(),
      edges.ids(),
      nodes.keys(),
      edges.keys(),
      nodes.map((node) => node.id),
      edges.map((edge) => edge.id)
    ]) {
      expect(Object.isFrozen(value)).toBe(true)
    }
    const visits: Array<[string, unknown, number]> = []
    nodes.forEach((node, index) => visits.push(['node', node.id, index]))
    edges.forEach((edge, index) => visits.push(['edge', edge.id, index]))
    expect(visits).toEqual([
      ['node', 'a', 0],
      ['edge', 'loop', 0]
    ])
    expect(nodes.toArray()[0]?.data).toBe(data)
    expect(edges.toArray()[0]?.data).toBe(data)
    expect(edges.keys()).toEqual(['loop'])
    expect(edges.map((edge) => edge.source)).toEqual(['a'])
  })

  it('retains keys across deletion and re-addition, but never enrolls unrelated additions', () => {
    const store = graph()
    const nodes = store.nodes(['1', 'b', 'missing'])
    const edges = store.edges([2, 'parallel', 'missing'])
    store.updateNodeData('1', 99)
    expect(nodes.map((node) => node.data)).toEqual([99, 20])
    store.removeNode(1)
    expect(nodes.ids()).toEqual(['b'])
    expect(nodes.has(1)).toBe(false)
    expect(edges.size).toBe(0)
    store.addNode({ id: '1', data: 100 })
    store.addNode({ id: 'missing' })
    store.addEdge({ id: '2', source: '1', target: 'b', data: 9 })
    store.addEdge({ id: 'missing', source: '1', target: 'b' })
    expect(nodes.ids()).toEqual(['b', '1'])
    expect(nodes.size).toBe(2)
    expect(edges.ids()).toEqual(['2'])
    expect(edges.has(2)).toBe(true)
    expect(edges.toArray()[0]?.data).toBe(9)
  })

  it('resolves sparse membership in current store order after records move', () => {
    const store = createGraphStore({
      nodes: Array.from({ length: 40 }, (_, id) => ({ id })),
      edges: Array.from({ length: 39 }, (_, id) => ({
        id,
        source: id,
        target: id + 1
      }))
    })
    const nodes = store.nodes(['8', 2])
    const edges = store.edges(['8', 2])
    expect(nodes.neighbors().ids()).toEqual([1, 3, 7, 9])
    expect(nodes.incidentEdges().ids()).toEqual([1, 2, 7, 8])

    store.removeNode(2)
    store.addNode({ id: '2' })
    store.addEdge({ id: '2', source: '2', target: 3 })
    expect(nodes.ids()).toEqual([8, '2'])
    expect(edges.ids()).toEqual([8, '2'])
    expect(nodes.neighbors().ids()).toEqual([3, 7, 9])
    expect(nodes.incidentEdges().ids()).toEqual([7, 8, '2'])
  })

  it('keeps captured membership across clear and graph replacement', () => {
    const store = graph()
    const nodes = store.nodes()
    const edges = store.edges()
    store.clear()
    expect(nodes.size).toBe(0)
    expect(edges.size).toBe(0)
    store.loadGraph({
      nodes: [{ id: 'new' }, { id: 'b' }, { id: '1' }],
      edges: [{ id: 'loop', source: 'b', target: 'b' }]
    })
    expect(nodes.ids()).toEqual(['b', '1'])
    expect(edges.ids()).toEqual(['loop'])
  })

  it('selects and filters once, resolving fresh records on subsequent reads', () => {
    const store = graph()
    const predicate = vi.fn((node: { data?: number }) => (node.data ?? 0) >= 20)
    const selected = store
      .selectNodes(predicate)
      .filter((_node, index) => index < 2)
    expect(selected.ids()).toEqual(['b', 'c'])
    store.updateNodeData('b', 0)
    store.addNode({ id: 'new', data: 50 })
    expect(selected.ids()).toEqual(['b', 'c'])
    expect(selected.map((node, index) => [node.data, index])).toEqual([
      [0, 0],
      [30, 1]
    ])
    expect(predicate).toHaveBeenCalledTimes(4)
    expect(
      store
        .selectEdges((edge) => (edge.data ?? 0) > 2)
        .filter((_edge, index) => index !== 1)
        .ids()
    ).toEqual(['reverse', 'loop'])
  })

  it('captures coherent records before map, forEach and filter callbacks', () => {
    for (const method of ['map', 'forEach', 'filter'] as const) {
      for (const kind of ['nodes', 'edges'] as const) {
        const store = graph()
        const collection = kind === 'nodes' ? store.nodes() : store.edges()
        const seen: unknown[] = []
        const result = collection[method]((item, index) => {
          seen.push([item.id, item.data, index])
          if (index === 0) store.clear()
          return true
        })
        expect(seen).toHaveLength(kind === 'nodes' ? 4 : 5)
        expect(seen[1]).toEqual(
          kind === 'nodes' ? ['b', 20, 1] : ['parallel', 2, 1]
        )
        expect(collection.size).toBe(0)
        if (method === 'filter' && result && 'ids' in result) {
          store.loadGraph({
            nodes: [{ id: 'b' }],
            edges: [{ id: 'parallel', source: 'b', target: 'b' }]
          })
          expect(result.ids()).toEqual(kind === 'nodes' ? ['b'] : ['parallel'])
        }
      }
    }
  })

  it.each(['out', 'in', 'both'] as const)(
    'unions %s adjacency with existing selector semantics in store order',
    (direction) => {
      const store = graph()
      const seeds = [1, 'b']
      const expected = new Set(
        seeds.flatMap((id) =>
          store.getNeighbors(id, direction).map((node) => node.key)
        )
      )
      expect(store.nodes(seeds).neighbors(direction).keys()).toEqual(
        store
          .getNodes()
          .filter((node) => expected.has(node.key))
          .map((node) => node.key)
      )
      expect(store.nodes(['isolated']).neighbors(direction).size).toBe(0)
    }
  )

  it('keeps orientation for undirected edges and excludes only a node’s own self-loop', () => {
    const store = graph()
    expect(store.nodes([1]).neighbors().ids()).toEqual(['b', 'c'])
    expect(store.nodes(['b']).neighbors('out').ids()).toEqual(['c'])
    expect(store.nodes(['c']).neighbors('out').ids()).toEqual([1])
    expect(store.nodes([1, 'b']).neighbors().ids()).toEqual([1, 'b', 'c'])
    expect(() =>
      store.nodes().neighbors('invalid' as NeighborDirection)
    ).toThrow(GraphError)
  })

  it('retains parallel edges and loops once, and captures traversal membership', () => {
    const store = graph()
    const seeds = store.nodes([1, 'b'])
    expect(seeds.incidentEdges().ids()).toEqual([
      2,
      'parallel',
      'reverse',
      'undirected',
      'loop'
    ])
    expect(seeds.outgoingEdges().ids()).toEqual([
      2,
      'parallel',
      'undirected',
      'loop'
    ])
    expect(seeds.incomingEdges().ids()).toEqual([
      2,
      'parallel',
      'reverse',
      'loop'
    ])
    const neighbors = store.nodes([1]).neighbors('out')
    const edges = store.nodes([1]).outgoingEdges()
    store.addEdge({ id: 'new', source: 1, target: 'isolated' })
    expect(neighbors.ids()).toEqual(['b'])
    expect(edges.ids()).toEqual([2, 'parallel', 'loop'])
    store.removeNode(1)
    expect(store.nodes([1]).incidentEdges().size).toBe(0)
    expect(seeds.outgoingEdges().ids()).toEqual(['undirected'])
    expect(neighbors.ids()).toEqual(['b'])
    expect(edges.size).toBe(0)
  })

  it.each(['nodes', 'edges'] as const)(
    'updates %s data in one batch with captured indices',
    (kind) => {
      const store = graph()
      const collection =
        kind === 'nodes' ? store.nodes([1, 'b']) : store.edges([2, 'parallel'])
      const events: GraphEvent[] = []
      store.onAny((event) => events.push(event))
      const before = collection.map((item) => item.data)
      const result = collection.updateData(
        (item, index) => (item.data ?? 0) + index + 10
      )
      expect(result.version).toBe(2)
      expect(result.operationCount).toBe(2)
      expect(collection.map((item) => item.data)).toEqual(
        before.map((data, index) => (data ?? 0) + index + 10)
      )
      expect(events.map((event) => event.type)).toEqual([
        'graph:batch-applied',
        'graph:changed'
      ])
    }
  )

  it.each(['nodes', 'edges'] as const)(
    'supports merged and replaced %s attributes, skipping removed members',
    (kind) => {
      const store = graph()
      const collection = kind === 'nodes' ? store.nodes() : store.edges()
      collection.updateAttributes({ keep: true, count: 1 })
      collection.updateAttributes({ count: 2 })
      expect(
        collection
          .toArray()
          .every((item) => item.attributes.keep && item.attributes.count === 2)
      ).toBe(true)
      store.removeNode('c')
      const result = collection.updateAttributes({ only: true }, 'replace')
      expect(result.operationCount).toBe(3)
      expect(
        collection
          .toArray()
          .every(
            (item) =>
              Object.keys(item.attributes).length === 1 && item.attributes.only
          )
      ).toBe(true)
    }
  )

  it('makes empty collection updates no-ops', () => {
    const store = graph()
    const listener = vi.fn()
    const updater = vi.fn(() => 0)
    store.onAny(listener)
    for (const collection of [store.nodes([]), store.edges([])]) {
      expect(collection.updateData(updater).operationCount).toBe(0)
      expect(collection.updateAttributes({ ready: true }).version).toBe(1)
    }
    expect(updater).not.toHaveBeenCalled()
    expect(listener).not.toHaveBeenCalled()
    expect(store.getVersion()).toBe(1)
  })

  it.each(['nodes', 'edges'] as const)(
    'does not partially update %s when an updater throws',
    (kind) => {
      const store = graph()
      const collection = kind === 'nodes' ? store.nodes() : store.edges()
      const before = store.snapshot()
      const listener = vi.fn()
      store.onAny(listener)
      expect(() =>
        collection.updateData((_item, index) => {
          if (index === 1) throw new Error('cancel updates')
          return 99
        })
      ).toThrow('cancel updates')
      expect(store.snapshot()).toEqual(before)
      expect(listener).not.toHaveBeenCalled()
    }
  )

  it.each(['nodes', 'edges'] as const)(
    'aborts reentrant %s updaters without undoing independent mutations',
    (kind) => {
      const store = graph()
      const collection = kind === 'nodes' ? store.nodes() : store.edges()
      const before = collection.map((item) => item.data)
      const updater = vi.fn(() => {
        store.addNode({ id: 'side-effect', data: 42 })
        return 99
      })
      expect(() => collection.updateData(updater)).toThrowError(
        /Collection updater changed the graph/
      )
      expect(updater).toHaveBeenCalledTimes(1)
      expect(store.getVersion()).toBe(2)
      expect(store.getNode('side-effect')?.data).toBe(42)
      expect(collection.map((item) => item.data)).toEqual(before)
    }
  )

  it('preserves committed collection updates when a synchronous observer throws', () => {
    const store = graph()
    store.on('graph:batch-applied', () => {
      throw new Error('observer failure')
    })
    expect(() => store.nodes([1, 'b']).updateData(() => 99)).toThrow(
      'observer failure'
    )
    expect(store.nodes([1, 'b']).map((node) => node.data)).toEqual([99, 99])
    expect(store.getVersion()).toBe(2)
  })
})
