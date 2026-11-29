import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphViewGrouping
} from '@graphspotlight/engine'

const groups: GraphViewGrouping = {
  groups: [
    { id: 'company' },
    { id: 'team', parentId: 'company' },
    { id: 'services', parentId: 'team', nodeIds: ['a', 'b'] },
    { id: 'empty', parentId: 'team' }
  ],
  collapsedGroupIds: ['services']
}
const graph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 20, y: 0 } },
    { id: 'c', position: { x: 100, y: 0 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'ac', source: 'a', target: 'c' },
    { id: 'bc', source: 'b', target: 'c' },
    { id: 'cc', source: 'c', target: 'c' }
  ]
}

describe('nested grouped engine views', () => {
  it('rejects in-flight layout results when collapse configuration changes', async () => {
    let resolve!: (result: { positions: []; bounds: null }) => void
    const pending = new Promise<{ positions: []; bounds: null }>((done) => {
      resolve = done
    })
    const engine = createGraphEngine({
      graph,
      viewGroups: groups,
      layout: { name: 'deferred', run: () => pending }
    })
    const run = engine.runLayout()
    const failed = expect(run).rejects.toThrow(/stale|view|changed/i)
    engine.setViewGroups({ ...groups, collapsedGroupIds: [] })
    resolve({ positions: [], bounds: null })
    await failed
    expect(engine.viewSnapshot().nodes).toHaveLength(3)
  })
  it('retires synthetic selections after source membership changes and splits mixed layout patches', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    const key = groupViewNodeId('services')
    engine.setInteractionState({ selectedNodeIds: [key] })
    engine.applyLayoutResult({
      positions: [
        { id: key, key, position: { x: 40, y: 20 } },
        { id: 'c', key: 'c', position: { x: 90, y: 10 } }
      ],
      bounds: null
    })
    expect(engine.store.getNode('c')?.position).toEqual({ x: 90, y: 10 })
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    expect(
      engine.viewSnapshot().nodes.find((n) => n.key === key)?.position
    ).toEqual({ x: 40, y: 20 })
    engine.store.removeNode('b')
    expect(engine.getInteractionState().selectedNodeIds).toEqual([])
    expect(
      engine.viewSnapshot().provenance.nodes.find((p) => p.kind === 'group')
        ?.sourceNodeKeys
    ).toEqual(['a'])
  })
  it('retains group positions and provenance across a small filtered update', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    engine.setViewFilters([
      {
        id: 'show-active',
        kind: 'node-filter',
        predicate: (node) => node.label !== 'hidden'
      }
    ])
    const before = engine.viewSnapshot()
    const key = groupViewNodeId('services')
    const initialPosition = before.nodes.find(
      (node) => node.key === key
    )?.position
    engine.store.applyBatch([
      { type: 'update-node-label', id: 'c', label: 'renamed' }
    ])
    const renamed = engine.viewSnapshot()
    expect(renamed.view).toEqual(before.view)
    expect(renamed.provenance).toEqual(before.provenance)
    expect(renamed.nodes.find((node) => node.key === key)?.position).toEqual(
      initialPosition
    )
    expect(before.nodes.find((node) => node.key === 'c')?.label).toBeUndefined()
    engine.store.applyBatch([
      { type: 'update-node-label', id: 'a', label: 'hidden' }
    ])
    const hidden = engine.viewSnapshot()
    expect(hidden.view!.version).toBe(renamed.view!.version + 1)
    expect(
      hidden.provenance.nodes.find((item) => item.visibleKey === key)
        ?.sourceNodeKeys
    ).toEqual(['b'])
    expect(
      before.provenance.nodes.find((item) => item.visibleKey === key)
        ?.sourceNodeKeys
    ).toEqual(['a', 'b'])
    expect(hidden.nodes.find((node) => node.key === key)?.position).toEqual(
      initialPosition
    )
    engine.destroy()
  })

  it('aggregates undirected crossing edges independent of orientation and preserves directed pairs', () => {
    const engine = createGraphEngine({
      graph: {
        ...graph,
        edges: [
          { id: 'one', source: 'a', target: 'c', directed: false },
          { id: 'two', source: 'c', target: 'b', directed: false },
          { id: 'out', source: 'a', target: 'c', directed: true },
          { id: 'in', source: 'c', target: 'b', directed: true }
        ]
      },
      viewGroups: groups
    })
    const view = engine.viewSnapshot()
    expect(view.edges).toHaveLength(3)
    expect(
      view.provenance.edges.find((p) => p.sourceEdgeKeys.length === 2)
        ?.sourceEdgeKeys
    ).toEqual(['one', 'two'])
  })
  it('composes three levels, preserves source loops and authoritative original-edge provenance', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    const view = engine.viewSnapshot()
    expect(view.nodes.map((n) => n.id)).toEqual([
      'c',
      groupViewNodeId('services')
    ])
    expect(view.edges).toHaveLength(2)
    expect(view.edges.some((e) => e.id === 'cc')).toBe(true)
    expect(view.provenance.nodes.find((p) => p.kind === 'group')).toMatchObject(
      { sourceNodeKeys: ['a', 'b'], sourceEdgeKeys: ['ab'] }
    )
    expect(
      view.provenance.edges.find((p) => p.kind === 'aggregate')
    ).toMatchObject({ sourceEdgeKeys: ['ac', 'bc'] })
    expect(view.groups?.find((g) => g.id === 'empty')?.visibleNodeKeys).toEqual(
      []
    )
    expect(
      view.groups?.find((g) => g.id === 'company')?.visibleNodeKeys
    ).toEqual([groupViewNodeId('services')])
    expect(structuredClone(view)).toEqual(view)
    expect(engine.snapshot().nodes).toHaveLength(3)
  })
  it('lets the highest collapsed ancestor represent descendants and restores source selection/positions', () => {
    const engine = createGraphEngine({ graph })
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    engine.setViewGroups({
      ...groups,
      collapsedGroupIds: ['company', 'services']
    })
    expect(engine.viewSnapshot().nodes.map((n) => n.id)).toEqual([
      'c',
      groupViewNodeId('company')
    ])
    const before = engine.snapshot()
    const key = groupViewNodeId('company')
    engine.applyLayoutResult({
      positions: [{ id: key, key, position: { x: 50, y: 50 } }],
      bounds: null
    })
    expect(engine.snapshot()).toEqual(before)
    expect(
      engine.viewSnapshot().nodes.find((n) => n.key === key)?.position
    ).toEqual({ x: 50, y: 50 })
    engine.setViewGroups({ ...groups, collapsedGroupIds: [] })
    expect(engine.viewSnapshot().nodes.map((n) => n.id)).toEqual([
      'a',
      'b',
      'c'
    ])
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(engine.snapshot().nodes[0]?.position).toEqual({ x: 0, y: 0 })
    engine.setViewGroups({ ...groups, collapsedGroupIds: ['company'] })
    expect(
      engine.viewSnapshot().nodes.find((n) => n.key === key)?.position
    ).toEqual({ x: 50, y: 50 })
  })
  it('filters source membership first and keeps stable aggregation identity across input reorder', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    const edge = engine.viewSnapshot().edges.find((e) => e.id !== 'cc')!.id
    engine.loadGraph({
      ...graph,
      nodes: [...graph.nodes].reverse(),
      edges: [...graph.edges].reverse()
    })
    expect(engine.viewSnapshot().edges.find((e) => e.id !== 'cc')!.id).toBe(
      edge
    )
    engine.setViewFilters([
      { id: 'a-only', kind: 'node-filter', predicate: (n) => n.id !== 'b' }
    ])
    expect(
      engine.viewSnapshot().provenance.nodes.find((p) => p.kind === 'group')
        ?.sourceNodeKeys
    ).toEqual(['a'])
    expect(engine.snapshot().nodes).toHaveLength(3)
  })
  it('rejects invalid forests and numeric/string membership aliases atomically', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    const before = engine.viewSnapshot()
    for (const bad of [
      { groups: [{ id: 'x', parentId: 'missing' }] },
      {
        groups: [
          { id: 'x', parentId: 'y' },
          { id: 'y', parentId: 'x' }
        ]
      },
      {
        groups: [
          { id: 'x', nodeIds: [1] },
          { id: 'y', nodeIds: ['1'] }
        ]
      },
      { groups: [{ id: 'x' }, { id: 'x' }] }
    ])
      expect(() => engine.setViewGroups(bad)).toThrow()
    expect(engine.viewSnapshot()).toBe(before)
  })
  it('rejects hidden and later source collisions, then recovers without a stale pick', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    engine.store.addNode({ id: groupViewNodeId('services') })
    expect(engine.getViewState().status).toBe('stale')
    expect(engine.pick({ x: 0, y: 0 })).toBeNull()
    engine.store.removeNode(groupViewNodeId('services'))
    expect(engine.getViewState().status).toBe('current')
    const hidden = createGraphEngine({
      graph: { nodes: [{ id: groupViewNodeId('services') }] },
      viewFilters: [{ id: 'hide', kind: 'node-filter', predicate: () => false }]
    })
    const result = hidden.setViewGroups(groups)
    expect(result.ok).toBe(false)
    expect(hidden.viewSnapshot().nodes).toEqual([])
  })
  it('does not implicitly select members and retires group selection when expanded', () => {
    const engine = createGraphEngine({ graph, viewGroups: groups })
    engine.setInteractionState({
      selectedNodeIds: [groupViewNodeId('services')]
    })
    expect(engine.getInteractionState().selectedNodeIds).toEqual([
      groupViewNodeId('services')
    ])
    engine.setViewGroups({ ...groups, collapsedGroupIds: [] })
    expect(engine.getInteractionState().selectedNodeIds).toEqual([])
  })
})
