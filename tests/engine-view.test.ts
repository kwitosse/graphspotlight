import { describe, expect, it, vi } from 'vitest'

import {
  createGraphEngine,
  GraphViewUnavailableError,
  type GraphEngineLifecycleEvent,
  type GraphEngineLayout,
  type GraphEngineRenderer,
  type GraphViewFilter
} from '@graphspotlight/engine'
import type { LayoutResult, LayoutRunContext } from '@graphspotlight/layouts'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  type PickResult,
  type RenderSnapshot
} from '@graphspotlight/renderer'

function deferred<T>(): {
  readonly promise: Promise<T>
  resolve(value: T): void
} {
  let resolvePromise: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve
  })
  return { promise, resolve: resolvePromise }
}

function testRenderer(
  pick?: (snapshot: RenderSnapshot) => PickResult
): GraphEngineRenderer {
  return {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render: vi.fn(),
    pick: vi.fn(
      (_point, snapshot) =>
        pick?.(snapshot as RenderSnapshot) ?? {
          type: 'miss',
          screenPoint: { x: 0, y: 0 },
          worldPoint: { x: 0, y: 0 }
        }
    )
  }
}

const graph = {
  nodes: [
    { id: 'a', data: { visible: true }, position: { x: 0, y: 0 } },
    { id: 'b', data: { visible: true }, position: { x: 20, y: 0 } },
    { id: 'c', data: { visible: false }, position: { x: 40, y: 0 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b', data: { visible: true } },
    { id: 'bc', source: 'b', target: 'c', data: { visible: true } },
    { id: 'ac', source: 'a', target: 'c', data: { visible: false } }
  ]
}

describe('GraphEngine visible views', () => {
  it('keeps the source snapshot API and caches a clone-safe pass-through view', () => {
    const renderer = testRenderer()
    const engine = createGraphEngine({ graph, renderer })
    const source = engine.snapshot()
    const first = engine.viewSnapshot()
    const second = engine.viewSnapshot()

    expect(second).toBe(first)
    expect(first.nodes).toBe(source.nodes)
    expect(first.edges).toBe(source.edges)
    expect(first.view).toBeUndefined()
    expect(first.sourceVersion).toBe(source.version)
    expect(first.provenance.nodes[0]).toEqual({
      kind: 'source',
      visibleKey: 'a',
      sourceNodeKeys: ['a'],
      sourceEdgeKeys: []
    })
    expect(first.viewAdjacency.outgoing).toEqual([
      { nodeKey: 'a', edgeKeys: ['ab', 'ac'] },
      { nodeKey: 'b', edgeKeys: ['bc'] },
      { nodeKey: 'c', edgeKeys: [] }
    ])
    expect(structuredClone(first)).toMatchObject({
      sourceVersion: source.version,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [{ id: 'ab' }, { id: 'bc' }, { id: 'ac' }]
    })

    engine.pick({ x: 0, y: 0 })
    engine.pick({ x: 0, y: 0 })
    expect(vi.mocked(renderer.pick).mock.calls[1]?.[1]).toBe(
      vi.mocked(renderer.pick).mock.calls[0]?.[1]
    )
  })

  it('composes node and edge filters in caller order with coherent adjacency', () => {
    const engine = createGraphEngine({ graph })
    const seenNodeCounts: number[] = []
    const filters: GraphViewFilter<(typeof graph.nodes)[number]['data']>[] = [
      {
        id: 'nodes',
        kind: 'node-filter',
        predicate: (node) => node.data?.visible === true
      },
      {
        id: 'edges',
        kind: 'edge-filter',
        predicate: (edge, context) => {
          seenNodeCounts.push(context.nodes.length)
          return edge.data?.visible === true
        }
      }
    ]

    expect(engine.setViewFilters(filters).ok).toBe(true)
    const view = engine.viewSnapshot()
    expect(view.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(view.edges.map((edge) => edge.id)).toEqual(['ab'])
    expect(seenNodeCounts).toEqual([2])
    expect(view.viewAdjacency.incident).toEqual([
      { nodeKey: 'a', edgeKeys: ['ab'] },
      { nodeKey: 'b', edgeKeys: ['ab'] }
    ])

    seenNodeCounts.length = 0
    engine.setViewFilters([filters[1], filters[0]])
    expect(seenNodeCounts).toEqual([3, 3, 3])
  })

  it('preserves source-only interaction state without projection work', () => {
    const renderer = testRenderer()
    const engine = createGraphEngine({
      graph,
      renderer,
      interaction: {
        selectedNodeIds: ['absent'],
        highlightedEdgeIds: ['absent-edge'],
        focusedNodeId: 'absent'
      }
    })

    engine.pick({ x: 0, y: 0 })

    const passedSnapshot = vi.mocked(renderer.pick).mock.calls[0]?.[1]
    expect(passedSnapshot?.interaction).toBe(engine.getInteractionState())
    expect(passedSnapshot?.interaction).toMatchObject({
      selectedNodeIds: ['absent'],
      highlightedEdgeIds: ['absent-edge'],
      focusedNodeId: 'absent'
    })
  })

  it('rebuilds prepared render styles after explicit invalidation', () => {
    const mutableStyle = { fill: '#0ea5e9' }
    const renderer = testRenderer()
    const engine = createGraphEngine({
      graph: {
        nodes: [
          {
            id: 'styled',
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: mutableStyle }
          }
        ]
      },
      renderer
    })

    engine.pick({ x: 0, y: 0 })
    const before = vi.mocked(renderer.pick).mock.calls[0]?.[1]
    mutableStyle.fill = '#f97316'
    engine.invalidateRender()
    engine.pick({ x: 0, y: 0 })
    const after = vi.mocked(renderer.pick).mock.calls[1]?.[1]

    expect(before?.nodes[0]?.style.fill).toBe('#0ea5e9')
    expect(after?.nodes[0]?.style.fill).toBe('#f97316')
    expect(after).not.toBe(before)
  })

  it('rebases source records without changing membership version', () => {
    const engine = createGraphEngine({
      graph,
      viewFilters: [
        {
          id: 'visible',
          kind: 'node-filter',
          predicate: (node) => node.data?.visible === true
        }
      ]
    })
    const before = engine.viewSnapshot()

    engine.store.updateNodePosition('a', { x: 5, y: 7 })
    const after = engine.viewSnapshot()

    expect(after.sourceVersion).toBe(before.sourceVersion + 1)
    expect(after.view).toEqual(before.view)
    expect(after.nodes[0].position).toEqual({ x: 5, y: 7 })
  })

  it('preserves a failed source refresh as stale and recovers explicitly', async () => {
    let fail = false
    const viewEvents: GraphEngineLifecycleEvent[] = []
    const renderer = testRenderer()
    const layout: GraphEngineLayout = {
      name: 'test',
      run: vi.fn((): LayoutResult => ({ positions: [], bounds: null }))
    }
    const engine = createGraphEngine({
      graph,
      renderer,
      layout,
      viewFilters: [
        {
          id: 'unstable',
          kind: 'node-filter',
          predicate: (node) => {
            if (fail && node.id === 'a') throw new Error('predicate failed')
            return true
          }
        }
      ]
    })
    const committed = engine.viewSnapshot()
    engine.onLifecycle('view:error', (event) => viewEvents.push(event))
    engine.onLifecycle('view:changed', (event) => viewEvents.push(event))
    fail = true

    engine.store.addNode({ id: 'd' })

    expect(engine.getViewState()).toMatchObject({
      status: 'stale',
      lastCommittedSnapshot: committed,
      attemptedSourceVersion: engine.snapshot().version,
      error: { message: 'predicate failed' }
    })
    expect(() => engine.viewSnapshot()).toThrow(GraphViewUnavailableError)
    expect(engine.pick({ x: 0, y: 0 })).toBeNull()
    expect(() => engine.render()).toThrow(GraphViewUnavailableError)
    expect(renderer.render).not.toHaveBeenCalled()
    await expect(engine.runLayout()).rejects.toThrow(GraphViewUnavailableError)
    expect(layout.run).not.toHaveBeenCalled()
    expect(viewEvents).toEqual([
      expect.objectContaining({
        type: 'view:error',
        reason: 'source',
        attemptedSourceVersion: engine.snapshot().version,
        lastCommittedSourceVersion: committed.sourceVersion
      })
    ])

    fail = false
    expect(engine.refreshView().ok).toBe(true)
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
    expect(viewEvents.at(-1)).toMatchObject({
      type: 'view:changed',
      reason: 'refresh',
      sourceVersion: engine.snapshot().version,
      nodeCount: 4,
      edgeCount: 3
    })
  })

  it('does not publish an outer result when a candidate predicate mutates the store', () => {
    const engine = createGraphEngine({ graph })
    const before = engine.viewSnapshot()
    let mutated = false

    const result = engine.setViewFilters([
      {
        id: 'reentrant',
        kind: 'node-filter',
        predicate: () => {
          if (!mutated) {
            mutated = true
            engine.store.addNode({ id: 'side-effect' })
          }
          return true
        }
      }
    ])

    expect(result).toMatchObject({
      ok: false,
      lastCommittedSnapshot: before,
      attemptedSourceVersion: engine.snapshot().version
    })
    expect(engine.snapshot().nodes.at(-1)?.id).toBe('side-effect')
    expect(engine.getViewState().status).toBe('stale')
    expect(() => engine.viewSnapshot()).toThrow(GraphViewUnavailableError)
  })

  it('rejects reentrant filter configuration without overwriting installed filters', () => {
    const engine = createGraphEngine({
      graph,
      viewFilters: [
        {
          id: 'installed',
          kind: 'node-filter',
          predicate: (node) => node.data?.visible === true
        }
      ]
    })
    const before = engine.viewSnapshot()
    let nestedResult: ReturnType<typeof engine.setViewFilters> | undefined

    const result = engine.setViewFilters([
      {
        id: 'candidate',
        kind: 'node-filter',
        predicate: () => {
          nestedResult ??= engine.setViewFilters([])
          return true
        }
      }
    ])

    expect(result.ok).toBe(false)
    expect(nestedResult?.ok).toBe(false)
    expect(engine.getViewState()).toEqual({
      status: 'current',
      snapshot: before
    })
    expect(engine.refreshView()).toMatchObject({ ok: true })
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([
      'a',
      'b'
    ])
  })

  it('keeps hidden interaction IDs recoverable and picks the current view with provenance', () => {
    const renderer = testRenderer((snapshot) => ({
      type: 'node',
      nodeId: snapshot.nodes[0].id,
      node: snapshot.nodes[0],
      screenPoint: { x: 0, y: 0 },
      worldPoint: { x: 0, y: 0 }
    }))
    const engine = createGraphEngine({
      graph,
      renderer,
      interaction: {
        selectedNodeIds: ['c'],
        focusedNodeId: 'c'
      }
    })
    engine.render()
    engine.setViewFilters([
      {
        id: 'hide-c',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'c'
      }
    ])

    const picked = engine.pick({ x: 0, y: 0 })
    expect(picked).toMatchObject({
      type: 'node',
      nodeId: 'a',
      provenance: {
        kind: 'source',
        sourceNodeKeys: ['a']
      }
    })
    const passedSnapshot = vi.mocked(renderer.pick).mock.calls.at(-1)?.[1]
    expect(passedSnapshot?.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(passedSnapshot?.interaction).toMatchObject({
      selectedNodeIds: [],
      focusedNodeId: null
    })
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: ['c'],
      focusedNodeId: 'c'
    })
  })

  it('lays out only visible nodes and invalidates async work on view changes', async () => {
    const pending = deferred<LayoutResult>()
    const layout: GraphEngineLayout = {
      name: 'deferred',
      run: vi.fn(() => pending.promise)
    }
    const engine = createGraphEngine({
      graph,
      layout,
      viewFilters: [
        {
          id: 'hide-c',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'c'
        }
      ]
    })
    const run = engine.runLayout()
    expect(
      vi.mocked(layout.run).mock.calls[0][0].nodes.map((node) => node.id)
    ).toEqual(['a', 'b'])

    engine.setViewFilterEnabled('hide-c', false)
    await expect(run).rejects.toThrow('graph view change')
    pending.resolve({ positions: [], bounds: null })

    expect(() =>
      engine.applyLayoutResult({
        positions: [
          { id: 'missing', key: 'missing', position: { x: 1, y: 1 } }
        ],
        bounds: null
      })
    ).toThrow('unknown node')
  })

  it('carries view provenance through geometry and rebases an own layout commit', async () => {
    let observedContext: LayoutRunContext | undefined
    const layout: GraphEngineLayout = {
      name: 'geometry-aware-view',
      capabilities: { nodeGeometry: 'optional' },
      run(snapshot, context): LayoutResult {
        observedContext = context
        const node = snapshot.nodes[0]
        const geometry = context?.geometry?.nodes[0]
        const provenance = context?.geometry?.provenance
        if (
          node === undefined ||
          geometry === undefined ||
          provenance === undefined
        ) {
          throw new Error('Expected one visible node with geometry.')
        }
        const position = { x: 12, y: 18 }
        const minX =
          position.x - geometry.size.width / 2 - geometry.padding.left
        const maxX =
          position.x + geometry.size.width / 2 + geometry.padding.right
        const minY =
          position.y - geometry.size.height / 2 - geometry.padding.top
        const maxY =
          position.y + geometry.size.height / 2 + geometry.padding.bottom
        return {
          positions: [{ id: node.id, key: node.key, position }],
          bounds: {
            minX,
            minY,
            maxX,
            maxY,
            width: maxX - minX,
            height: maxY - minY
          },
          provenance
        }
      }
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout,
      viewFilters: [
        {
          id: 'only-a',
          kind: 'node-filter',
          predicate: (node) => node.id === 'a'
        }
      ]
    })
    const viewBefore = engine.viewSnapshot()
    const geometry = engine.createLayoutGeometry({ metricsRevision: 'test' })
    engine.setLayoutGeometry(geometry)

    const application = await engine.runLayout()

    expect(observedContext?.geometry?.provenance).toMatchObject({
      graphVersion: viewBefore.sourceVersion,
      view: viewBefore.view
    })
    expect(application?.appliedVersion).toBe(engine.snapshot().version)
    expect(engine.viewSnapshot().view).toEqual(viewBefore.view)
    expect(engine.getLayoutGeometry()?.provenance).toMatchObject({
      graphVersion: application?.appliedVersion,
      view: viewBefore.view
    })

    engine.setViewFilters([
      {
        id: 'only-b',
        kind: 'node-filter',
        predicate: (node) => node.id === 'b'
      }
    ])
    expect(engine.getLayoutGeometry()).toBeNull()
  })

  it('does not masquerade clone-safe view adjacency as layout Map adjacency', async () => {
    const observedOutgoing: Array<readonly string[] | undefined> = []
    const layout: GraphEngineLayout = {
      name: 'structural-adjacency-consumer',
      run: vi.fn((snapshot): LayoutResult => {
        if ('adjacency' in snapshot) {
          observedOutgoing.push(snapshot.adjacency.outgoing.get('a'))
        } else {
          observedOutgoing.push(undefined)
        }
        return { positions: [], bounds: null }
      })
    }
    const engine = createGraphEngine({
      graph,
      layout,
      viewFilters: [
        {
          id: 'visible',
          kind: 'node-filter',
          predicate: (node) => node.data?.visible === true
        }
      ]
    })

    await engine.runLayout()

    expect(observedOutgoing).toEqual([undefined])
    expect(engine.viewSnapshot().viewAdjacency.outgoing).toEqual([
      { nodeKey: 'a', edgeKeys: ['ab'] },
      { nodeKey: 'b', edgeKeys: [] }
    ])
  })

  it('makes visible runtime APIs terminal after destroy', () => {
    const engine = createGraphEngine({
      graph,
      viewFilters: [
        {
          id: 'visible',
          kind: 'node-filter',
          predicate: (node) => node.data?.visible === true
        }
      ]
    })

    engine.destroy()

    expect(() => engine.viewSnapshot()).toThrow('destroyed')
    expect(() => engine.getViewState()).toThrow('destroyed')
    expect(() => engine.refreshView()).toThrow('destroyed')
    expect(() => engine.pick({ x: 0, y: 0 })).toThrow('destroyed')
  })

  it('returns a failed refresh when its error observer destroys the engine', () => {
    const engine = createGraphEngine({ graph })
    const committed = engine.viewSnapshot()
    const events: GraphEngineLifecycleEvent[] = []
    engine.onLifecycle('view:error', (event) => {
      events.push(event)
      engine.destroy()
    })
    engine.onLifecycle('engine:destroyed', (event) => events.push(event))

    const result = engine.setViewFilters([
      {
        id: 'fails',
        kind: 'node-filter',
        predicate: () => {
          throw new Error('intentional')
        }
      }
    ])

    expect(result).toMatchObject({
      ok: false,
      lastCommittedSnapshot: committed,
      error: { message: 'intentional' }
    })
    expect(events.map((event) => event.type)).toEqual([
      'view:error',
      'engine:destroyed'
    ])
    expect(() => engine.getViewState()).toThrow('destroyed')
  })

  it('stops source refresh when a stale-layout observer destroys the engine', async () => {
    const pending = deferred<LayoutResult>()
    const layout: GraphEngineLayout = {
      name: 'pending',
      run: () => pending.promise
    }
    const engine = createGraphEngine({ graph, layout })
    const run = engine.runLayout()
    engine.onLifecycle('layout:stale', () => engine.destroy())

    expect(() => engine.store.addNode({ id: 'late' })).not.toThrow()
    await expect(run).rejects.toThrow('graph change')
    expect(() => engine.viewSnapshot()).toThrow('destroyed')

    pending.resolve({ positions: [], bounds: null })
  })
})

it('preserves the newer synthetic interaction when a stale layout observer changes the view', async () => {
  const pending = deferred<LayoutResult>()
  const engine = createGraphEngine({
    graph,
    viewport: createViewport({ width: 300, height: 200 }),
    layout: { name: 'pending', run: () => pending.promise }
  })
  const first = {
    groups: [{ id: 'first', nodeIds: ['a', 'b'] }],
    collapsedGroupIds: ['first']
  }
  const second = {
    groups: [{ id: 'second', nodeIds: ['a', 'b'] }],
    collapsedGroupIds: ['second']
  }
  const viewChanged = vi.fn()
  engine.onLifecycle('view:changed', viewChanged)
  let capture: ReturnType<typeof engine.captureRegionSelection> | undefined
  let selected: string | number | undefined
  engine.onLifecycle('layout:stale', () => {
    const result = engine.setViewGroups(second)
    if (!result.ok) throw result.error
    selected = result.snapshot.nodes.find((node) => node.id !== 'c')?.id
    if (selected !== undefined)
      engine.setInteractionState({ selectedNodeIds: [selected] })
    capture = engine.captureRegionSelection()
  })

  const run = engine.runLayout()
  const stale = expect(run).rejects.toThrow(/view|stale/i)
  const old = engine.setViewGroups(first)
  pending.resolve({ positions: [], bounds: null })
  await stale

  expect(old.ok).toBe(true)
  expect(viewChanged).toHaveBeenCalledTimes(2)
  expect(capture?.ok && capture.context.isCurrent()).toBe(true)
  expect(selected).toBeDefined()
  expect(engine.getInteractionState().selectedNodeIds).toEqual([selected])
  expect(engine.viewSnapshot().nodes.map((node) => node.id)).toContain(selected)
  engine.destroy()
})
