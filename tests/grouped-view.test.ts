import { describe, expect, it, vi } from 'vitest'
import type { RawEdge } from '@graphspotlight/core'
import {
  captureSavedView,
  restoreSavedView,
  createGraphEngine,
  groupViewNodeId,
  type GraphEngineRenderer,
  type GraphViewGrouping
} from '@graphspotlight/engine'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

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

type Reading = { value: number }

const crossingEdges: RawEdge<Reading>[] = [
  {
    id: 'one',
    source: 'a',
    target: 'c',
    data: { value: 10 },
    label: 'First reading',
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        stroke: '#be123c',
        strokeWidth: 8,
        opacity: 0.5
      },
      unit: 'sample'
    }
  },
  { id: 'missing', source: 'a', target: 'c' },
  {
    id: 'two',
    source: 'a',
    target: 'c',
    data: { value: 90 }
  },
  {
    id: 'three',
    source: 'a',
    target: 'c',
    data: { value: 50 },
    label: 'Third reading',
    attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { stroke: '#0f766e' } }
  }
]

const readingGraph = {
  nodes: graph.nodes,
  edges: [
    ...crossingEdges,
    { id: 'cc', source: 'c', target: 'c', label: 'Source loop' }
  ]
}

describe('collapsed group edge metadata', () => {
  it('keeps exact provenance and neutral metadata across source orders', () => {
    const engine = createGraphEngine<unknown, Reading>({ graph: readingGraph })
    const source = engine.snapshot()
    expect(engine.setViewGroups(groups).ok).toBe(true)
    const groupKey = groupViewNodeId('services')
    const key = JSON.stringify(['graphora', 'group-edge', groupKey, 'c', true])
    const visibleEdge = () =>
      engine.viewSnapshot().edges.find((edge) => edge.key === key)!
    const initial = visibleEdge()
    expect(initial).toMatchObject({
      id: key,
      source: groupKey,
      target: 'c',
      directed: true
    })
    expect(initial.attributes).toEqual({})
    expect(initial.data).toBeUndefined()
    expect(initial.label).toBeUndefined()
    const proof = engine
      .viewSnapshot()
      .provenance.edges.find((edge) => edge.visibleKey === key)
    expect(proof).toEqual({
      kind: 'aggregate',
      visibleKey: key,
      sourceNodeKeys: [],
      sourceEdgeKeys: ['missing', 'one', 'three', 'two']
    })
    expect(engine.viewSnapshot().edges.find((edge) => edge.key === 'cc')).toBe(
      source.edges.find((edge) => edge.key === 'cc')
    )
    expect(engine.snapshot()).toEqual(source)

    for (const edges of [
      [...readingGraph.edges].reverse(),
      [...readingGraph.edges.slice(1), readingGraph.edges[0]]
    ]) {
      engine.loadGraph({ ...readingGraph, edges })
      expect(visibleEdge()).toEqual(initial)
      expect(
        engine
          .viewSnapshot()
          .provenance.edges.find((edge) => edge.visibleKey === key)
      ).toEqual(proof)
    }
    expect(engine.setViewGroups({ ...groups, collapsedGroupIds: [] }).ok).toBe(
      true
    )
    expect(engine.viewSnapshot().edges).toEqual(engine.snapshot().edges)
    expect(engine.store.getEdge('one')).toMatchObject(crossingEdges[0])
    engine.destroy()
  })

  it('updates rendered metadata and picked provenance as filtering leaves one edge', () => {
    const render = vi.fn<GraphEngineRenderer<unknown, Reading>['render']>()
    const renderer: GraphEngineRenderer<unknown, Reading> = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render,
      pick: (point, snapshot) => {
        const edge = snapshot?.edges.find(
          (edge) => edge.sourceKey === groupViewNodeId('services')
        )
        return edge
          ? {
              type: 'edge',
              edgeId: edge.id,
              edge,
              screenPoint: point,
              worldPoint: point
            }
          : null
      }
    }
    const engine = createGraphEngine<unknown, Reading>({
      graph: readingGraph,
      viewGroups: groups,
      theme: { edge: { stroke: '#475569', strokeWidth: 2 } },
      renderer
    })
    const source = engine.snapshot()
    const key = engine
      .viewSnapshot()
      .provenance.edges.find((edge) => edge.kind === 'aggregate')!.visibleKey
    const point = { x: 50, y: 0 }
    engine.render()
    const before = render.mock.calls.at(-1)![0]
    const neutral = before.edges.find((edge) => edge.key === key)
    expect(neutral).toMatchObject({
      style: { stroke: '#475569', strokeWidth: 2 }
    })
    expect(neutral?.attributes).toEqual({})
    expect(neutral?.data).toBeUndefined()
    expect(neutral?.label).toBeUndefined()
    expect(before.labels.some((label) => label.ownerId === key)).toBe(false)
    const aggregatePick = engine.pick(point)
    expect(aggregatePick).toMatchObject({
      type: 'edge',
      edgeId: key,
      provenance: {
        kind: 'aggregate',
        sourceEdgeKeys: ['missing', 'one', 'three', 'two']
      }
    })
    if (aggregatePick?.type === 'edge') expect(aggregatePick.edge).toBe(neutral)

    engine.setInteractionState({ selectedEdgeIds: [key, 'one'] })
    engine.render()
    expect(render.mock.calls.at(-1)![0].interaction.selectedEdgeIds).toEqual([
      key
    ])

    for (const original of ['one', 'missing']) {
      expect(
        engine.setViewFilters([
          {
            id: 'one-crossing-edge',
            kind: 'edge-filter',
            predicate: (edge) => edge.key === original || edge.key === 'cc'
          }
        ]).ok
      ).toBe(true)
      const sourceEdge = engine.store.getEdge(original)!
      const singleton = engine
        .viewSnapshot()
        .edges.find((edge) => edge.key === key)
      expect(singleton).toMatchObject({
        id: key,
        source: groupViewNodeId('services'),
        target: 'c',
        attributes: sourceEdge.attributes
      })
      expect(singleton?.data).toBe(sourceEdge.data)
      expect(singleton?.label).toBe(sourceEdge.label)
      expect(engine.getInteractionState().selectedEdgeIds).toEqual(['one'])

      engine.render()
      const rendered = render.mock.calls.at(-1)![0]
      const visible = rendered.edges.find((edge) => edge.key === key)
      expect(visible).toMatchObject({
        provenance: { sourceEdges: [{ id: original, key: original }] },
        style: { opacity: original === 'one' ? 0.5 : 1 }
      })
      expect(visible?.data).toBe(sourceEdge.data)
      expect(visible?.label).toBe(sourceEdge.label)
      expect(rendered.interaction.selectedEdgeIds).toEqual(
        original === 'one' ? [key] : []
      )
      const pick = engine.pick(point)
      expect(pick).toMatchObject({
        type: 'edge',
        edgeId: key,
        provenance: { kind: 'aggregate', sourceEdgeKeys: [original] }
      })
      if (pick?.type === 'edge') expect(pick.edge).toBe(visible)
    }
    expect(engine.setViewFilters([]).ok).toBe(true)
    expect(
      engine.viewSnapshot().edges.find((edge) => edge.key === key)?.data
    ).toBeUndefined()
    expect(engine.snapshot()).toEqual(source)
    engine.destroy()
  })

  it('preserves explicit semantic summaries when switching between view modes', () => {
    const engine = createGraphEngine<unknown, Reading>({
      graph: readingGraph,
      viewGroups: groups
    })
    const key = vi.fn(() => [])
    const aggregation = {
      id: 'readings',
      key,
      weight: (edge: { data?: Reading }) => edge.data?.value ?? 0
    }
    const grouped = engine.viewSnapshot()
    const summarized = engine.setViewEdgeAggregation(aggregation)
    expect(summarized).toMatchObject({
      ok: true,
      snapshot: {
        provenance: {
          edges: expect.arrayContaining([
            expect.objectContaining({
              aggregation: expect.objectContaining({ sum: 150 })
            })
          ])
        }
      }
    })
    expect(key).not.toHaveBeenCalled()

    expect(engine.setViewGroups(undefined).ok).toBe(true)
    expect(engine.setViewEdgeAggregation(aggregation).ok).toBe(true)
    const semantic = engine.viewSnapshot()
    const proof = semantic.provenance.edges.find(
      (edge) => edge.kind === 'aggregate'
    )!
    expect(proof).toMatchObject({
      sourceEdgeKeys: ['missing', 'one', 'three', 'two'],
      aggregation: {
        id: 'readings',
        count: 4,
        sum: 150,
        contributions: [
          { edgeKey: 'missing', weight: 0 },
          { edgeKey: 'one', weight: 10 },
          { edgeKey: 'three', weight: 50 },
          { edgeKey: 'two', weight: 90 }
        ]
      }
    })
    expect(
      semantic.edges.find((edge) => edge.key === proof.visibleKey)
    ).toMatchObject({
      label: '4 relationships; sum 150',
      attributes: {
        'graphora:aggregation': { id: 'readings', count: 4, sum: 150 }
      }
    })
    expect(engine.setViewGroups(groups).ok).toBe(true)

    expect(engine.setViewEdgeAggregation(undefined).ok).toBe(true)
    expect(engine.viewSnapshot().edges).toEqual(grouped.edges)
    expect(engine.viewSnapshot().provenance).toEqual(grouped.provenance)
    expect(engine.viewSnapshot().edgeAggregationReport).toBeUndefined()
    expect(engine.setViewGroups(undefined).ok).toBe(true)
    expect(engine.viewSnapshot().edges).toEqual(engine.snapshot().edges)
    engine.destroy()
  })

  it('weights the original crossing edges while preserving grouped direction, identities and metadata', () => {
    const pairs = [
      ['a1', 'b1', 1],
      ['a2', 'b2', 2],
      ['a3', 'b3', 3],
      ['a1', 'b2', 4],
      ['b1', 'a1', 9]
    ] as const
    const engine = createGraphEngine({
      graph: {
        nodes: ['a1', 'a2', 'a3', 'b1', 'b2', 'b3'].map((id, i) => ({
          id,
          position: { x: i * 60, y: 0 }
        })),
        edges: pairs.map(([source, target, w], i) => ({
          id: 'e' + i,
          source,
          target,
          data: { w },
          label: 'Original ' + i
        }))
      }
    })
    const grouping = {
      groups: [
        { id: 'A', nodeIds: ['a1', 'a2', 'a3'] },
        { id: 'B', nodeIds: ['b1', 'b2', 'b3'] }
      ],
      collapsedGroupIds: ['A', 'B']
    }
    const source = engine.snapshot()
    const key = vi.fn((edge: (typeof source.edges)[number]) =>
      [edge.source, edge.target].sort()
    )
    const weight = vi.fn(
      (edge: (typeof source.edges)[number]) => edge.data?.w ?? 0
    )
    const config = {
      id: 'g',
      key,
      weight,
      label: (summary: { count: number; sum: number }) =>
        `${summary.count} Links: ${summary.sum}`
    }
    const result = engine.setViewConfiguration([], grouping, undefined, config)
    expect(result.ok).toBe(true)
    if (!result.ok) throw result.error
    const summaries = result.snapshot.provenance.edges
    const forward = summaries.find((p) => p.sourceEdgeKeys.includes('e0'))!
    const reverse = summaries.find((p) => p.sourceEdgeKeys.includes('e4'))!
    expect(forward).toMatchObject({
      kind: 'aggregate',
      sourceEdgeKeys: ['e0', 'e1', 'e2', 'e3'],
      aggregation: {
        id: 'g',
        key: [],
        count: 4,
        sum: 10,
        contributions: [1, 2, 3, 4].map((w, i) => ({
          edgeKey: 'e' + i,
          weight: w
        }))
      }
    })
    expect(reverse).toMatchObject({ aggregation: { count: 1, sum: 9 } })
    expect(weight.mock.calls.map(([edge]) => edge)).toEqual(source.edges)
    expect(weight.mock.calls[0][0]).toBe(source.edges[0])
    expect(key).not.toHaveBeenCalled()
    const displayed = () =>
      engine.viewSnapshot().edges.find((e) => e.key === forward.visibleKey)
    expect(displayed()?.label).toBe('4 Links: 10')
    expect(displayed()?.attributes['graphora:aggregation']).toMatchObject({
      count: 4,
      sum: 10
    })
    expect(engine.refreshView().ok).toBe(true)
    expect(engine.viewSnapshot().view).toEqual(result.snapshot.view)
    expect(
      engine.setViewFilters([
        { id: 'one', kind: 'edge-filter', predicate: (e) => e.key === 'e0' }
      ]).ok
    ).toBe(true)
    expect(displayed()).toMatchObject({
      label: '1 Links: 1',
      data: { w: 1 },
      attributes: { 'graphora:aggregation': { count: 1, sum: 1 } }
    })
    expect(
      engine.setViewGroups({ ...grouping, collapsedGroupIds: [] }).ok
    ).toBe(true)
    expect(engine.viewSnapshot().edges[0]).toBe(source.edges[0])
    expect(engine.setViewGroups(grouping).ok).toBe(true)
    expect(displayed()?.label).toBe('1 Links: 1')

    const before = engine.viewSnapshot()
    const rejected = engine.setViewEdgeAggregation({
      ...config,
      weight: () => NaN
    })
    expect(rejected).toMatchObject({
      ok: false,
      error: { kind: 'invalid', field: 'weight', edgeKey: 'e0' }
    })
    expect(engine.viewSnapshot()).toBe(before)
    expect(engine.getViewConfiguration().edgeAggregation?.weight).toBe(weight)
    expect(engine.snapshot()).toEqual(source)
    expect(engine.setViewEdgeAggregation({ ...config, label: false }).ok).toBe(
      true
    )
    expect(displayed()?.label).toBeUndefined()
    const classified = engine.setViewGroups({
      ...grouping,
      edgeTypeAttribute: 'kind'
    })
    expect(classified.ok).toBe(true)
    if (!classified.ok) throw classified.error
    expect(classified.snapshot.provenance.edges[0]).toMatchObject({
      relationship: { attribute: 'kind', value: null, count: 1 },
      aggregation: { key: [null], count: 1, sum: 1 }
    })
    expect(engine.refreshView().ok).toBe(true)
    expect(engine.viewSnapshot().view).toEqual(classified.snapshot.view)
    engine.destroy()
  })
})

describe('classified group boundaries', () => {
  const edges: RawEdge[] = [
    {
      id: 7,
      source: 'a',
      target: 'c',
      directed: true,
      attributes: { kind: 'call' }
    },
    {
      id: 'bc',
      source: 'b',
      target: 'c',
      directed: true,
      attributes: { kind: 'call' }
    },
    {
      id: 'message',
      source: 'a',
      target: 'c',
      directed: true,
      attributes: { kind: 'message' }
    },
    {
      id: 'reverse',
      source: 'c',
      target: 'a',
      directed: true,
      attributes: { kind: 'call' }
    },
    { id: 'absent', source: 'a', target: 'c', directed: false },
    {
      id: 'null',
      source: 'c',
      target: 'b',
      directed: false,
      attributes: { kind: null }
    }
  ]
  const grouped = { ...groups, edgeTypeAttribute: 'kind' }
  it('keeps exact IDs per relationship, direction and visible source membership across saves', () => {
    let pickKey = ''
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick(point, snapshot) {
        const edge = snapshot?.edges.find((e) => e.key === pickKey)
        return edge
          ? {
              type: 'edge',
              edgeId: edge.id,
              edge,
              screenPoint: point,
              worldPoint: point
            }
          : null
      }
    }
    const engine = createGraphEngine({
      renderer,
      graph: { nodes: graph.nodes, edges },
      viewGroups: grouped
    })
    const records = () =>
      engine
        .viewSnapshot()
        .provenance.edges.flatMap((p) =>
          p.kind === 'aggregate' && p.relationship
            ? [{ key: p.visibleKey, ...p.relationship }]
            : []
        )
        .sort((a, b) => a.key.localeCompare(b.key))
    const before = records()
    expect(before.map((r) => [r.value, r.sourceEdgeIds])).toEqual(
      expect.arrayContaining([
        ['call', [7, 'bc']],
        ['message', ['message']],
        ['call', ['reverse']],
        [null, ['absent', 'null']]
      ])
    )
    expect(before).toHaveLength(4)
    expect(before.map((r) => r.count)).toEqual(
      before.map((r) => r.sourceEdgeIds.length)
    )
    const call = before.find((r) => r.sourceEdgeIds.includes(7))!
    pickKey = call.key
    expect(engine.pick({ x: 0, y: 0 })).toMatchObject({
      type: 'edge',
      provenance: {
        relationship: { value: 'call', sourceEdgeIds: [7, 'bc'] }
      }
    })
    engine.setInteractionState({ selectedEdgeIds: [call.key] })
    const saved = JSON.parse(JSON.stringify(captureSavedView(engine)))
    engine.loadGraph({ nodes: graph.nodes, edges: [...edges].reverse() })
    const source = engine.snapshot()
    expect(records()).toEqual(before)
    expect(
      engine.setViewFilters([
        {
          id: 'hide-seven',
          kind: 'edge-filter',
          predicate: (edge) => edge.id !== 7
        }
      ]).ok
    ).toBe(true)
    expect(records().find((r) => r.key === call.key)).toMatchObject({
      value: 'call',
      sourceEdgeIds: ['bc'],
      count: 1
    })
    engine.setViewFilters([])
    engine.setViewGroups({ ...grouped, collapsedGroupIds: [] })
    expect(engine.viewSnapshot().edges.map((e) => e.id)).toEqual(
      source.edges.map((e) => e.id)
    )
    restoreSavedView(engine, saved)
    expect(records()).toEqual(before)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([call.key])
    delete saved.grouping.edgeTypeAttribute
    restoreSavedView(engine, saved)
    expect(records()).toEqual([])
    expect(engine.viewSnapshot().edges).toHaveLength(3)
    expect(engine.snapshot()).toEqual(source)
    engine.destroy()
  })

  it('rejects non-string classified values atomically and recovers after filtering', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: graph.nodes,
        edges: [
          ...edges,
          {
            id: 'invalid',
            source: 'b',
            target: 'c',
            attributes: { kind: { nested: true } }
          }
        ]
      },
      viewGroups: groups
    })
    const before = engine.viewSnapshot()
    expect(engine.setViewGroups(grouped).ok).toBe(false)
    expect(engine.viewSnapshot()).toBe(before)
    engine.setViewFilters([
      {
        id: 'valid',
        kind: 'edge-filter',
        predicate: (e) => e.key !== 'invalid'
      }
    ])
    expect(engine.setViewGroups(grouped).ok).toBe(true)
    engine.destroy()
  })

  it('places a closed group once its members have positions', () => {
    const grouping = { groups: [{ id: 'g', nodeIds: ['a', 'b'] }] }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      viewGroups: { ...grouping, collapsedGroupIds: ['g'] }
    })
    const position = () =>
      engine
        .viewSnapshot()
        .nodes.find(({ key }) => key === groupViewNodeId('g'))?.position
    expect(position()).toBeNull()
    engine.setViewGroups(grouping)
    engine.store.updateNodePositions([
      { id: 'a', position: { x: 0, y: 10 } },
      { id: 'b', position: { x: 40, y: 10 } }
    ])
    engine.setViewGroups({ ...grouping, collapsedGroupIds: ['g'] })
    expect(position()).toEqual({ x: 20, y: 10 })
    engine.destroy()
  })
})
