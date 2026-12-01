import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createEdgeBundles,
  createEdgeBundlingRenderer,
  createViewport,
  freezeRenderSnapshot,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type GraphRenderFrame,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

function fixture(): RenderSnapshot {
  const nodes = Array.from({ length: 6 }, (_, i) => ({
    id: `n${i}`,
    key: `n${i}`,
    position: { x: i < 3 ? 10 : 510, y: 20 + (i % 3) * 10 },
    radius: 8,
    size: { width: 16, height: 16 },
    style: DEFAULT_RENDER_THEME.node,
    attributes: {},
    needsLayout: false
  }))
  return {
    nodes,
    edges: Array.from({ length: 3 }, (_, i) => ({
      id: `e${i}`,
      key: `e${i}`,
      sourceId: `n${i}`,
      targetId: `n${i + 3}`,
      sourceKey: `n${i}`,
      targetKey: `n${i + 3}`,
      sourcePoint: nodes[i].position,
      targetPoint: nodes[i + 3].position,
      directed: true,
      style: DEFAULT_RENDER_THEME.edge,
      attributes: {},
      ...(i === 0
        ? {
            provenance: {
              sourceEdges: [
                { id: 7, key: '7' },
                { id: 'original', key: 'original' }
              ]
            }
          }
        : {})
    })),
    labels: [],
    viewport: createViewport({
      width: 800,
      height: 300,
      center: { x: 260, y: 30 }
    }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    sourceVersion: 8,
    view: { id: 'visible', version: 3 }
  }
}
const options = { enabled: true, cellSize: 160, minLength: 80, minEdges: 2 }
function spyRenderer() {
  return {
    mount: vi.fn(),
    unmount: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn(),
    render: vi.fn(),
    pick: vi.fn<GraphRenderer['pick']>(() => null),
    setInvalidationHandler: vi.fn(),
    exportImage: vi.fn(() => ({
      dataUrl: 'data:image/png;base64,x',
      type: 'image/png' as const,
      width: 1,
      height: 1,
      displayWidth: 1,
      displayHeight: 1,
      pixelRatio: 1,
      backgroundColor: '#fff'
    })),
    customMethod() {
      return this.exportImage()
    }
  }
}
describe('bounded edge corridor bundling', () => {
  it('preserves visible/source edge identity and uses shared routes without changing the source', () => {
    const snapshot = freezeRenderSnapshot(fixture()),
      result = createEdgeBundles(snapshot, options)
    expect(result.snapshot).not.toBe(snapshot)
    expect(result.report.status).toBe('bundled')
    expect(result.report.bundles).toHaveLength(1)
    expect(result.report.bundles[0].sourceEdges.map((edge) => edge.id)).toEqual(
      [7, 'original', 'e1', 'e2']
    )
    expect(result.report.view).toEqual(snapshot.view)
    expect(result.report.sourceVersion).toBe(8)
    const routes = result.snapshot.edges.map((edge) => edge.route!)
    expect(routes[0][1]).toBe(routes[1][1])
    expect(routes[0][2]).toBe(routes[2][2])
    expect(routes[0][0]).toEqual(snapshot.edges[0].sourcePoint)
    expect(snapshot.edges.every((edge) => edge.route === undefined)).toBe(true)
    expect(result.snapshot.edges.map((edge) => edge.id)).toEqual(
      snapshot.edges.map((edge) => edge.id)
    )
    expect(Object.isFrozen(result.report.bundles[0].sourceEdges)).toBe(true)
    expect(result.report.metrics.estimatedUniqueRoutedLength).toBeLessThan(
      result.report.metrics.straightLength
    )
    expect(result.report.metrics.detourRatio).toBeGreaterThanOrEqual(1)
    expect(createEdgeBundles(snapshot).snapshot).toBe(snapshot)
  })
  it('has deterministic route geometry under input permutation and separates reverse directed flow', () => {
    const snapshot = fixture()
    const reversed = { ...snapshot, edges: [...snapshot.edges].reverse() }
    const routes = (input: RenderSnapshot) =>
      Object.fromEntries(
        createEdgeBundles(input, options).snapshot.edges.map((edge) => [
          edge.key,
          edge.route
        ])
      )
    expect(routes(reversed)).toEqual(routes(snapshot))
    const reverseEdges = snapshot.edges.map((edge) => ({
      ...edge,
      id: `reverse-${edge.id}`,
      key: `reverse-${edge.key}`,
      sourcePoint: edge.targetPoint,
      targetPoint: edge.sourcePoint,
      sourceKey: edge.targetKey,
      targetKey: edge.sourceKey,
      sourceId: edge.targetId,
      targetId: edge.sourceId
    }))
    expect(
      createEdgeBundles(
        { ...snapshot, edges: [...snapshot.edges, ...reverseEdges] },
        options
      ).report.bundles
    ).toHaveLength(2)
    const undirected = createEdgeBundles(
      {
        ...snapshot,
        edges: [...snapshot.edges, ...reverseEdges].map((edge) => ({
          ...edge,
          directed: false
        }))
      },
      options
    )
    expect(undirected.report.bundles).toHaveLength(1)
    expect(undirected.snapshot.edges[3].route![1]).toEqual(
      undirected.snapshot.edges[0].route![2]
    )
  })
  it('restores focused original geometry and preserves loops, layout routes and short connections', () => {
    const snapshot = fixture()
    const focused = createEdgeBundles(
      {
        ...snapshot,
        interaction: { ...snapshot.interaction, focusedEdgeId: 'e0' }
      },
      options
    )
    expect(focused.snapshot.edges[0].route).toBeUndefined()
    expect(focused.report.bundles[0].edges.map((edge) => edge.id)).toEqual([
      'e1',
      'e2'
    ])
    const nodeFocused = createEdgeBundles(
      {
        ...snapshot,
        interaction: { ...snapshot.interaction, selectedNodeIds: ['n0'] }
      },
      options
    )
    expect(nodeFocused.snapshot.edges[0].route).toBeUndefined()
    const sourceFocused = createEdgeBundles(
      {
        ...snapshot,
        interaction: { ...snapshot.interaction, highlightedEdgeIds: [7] }
      },
      options
    )
    expect(sourceFocused.snapshot.edges[0].route).toBeUndefined()
    expect(
      createEdgeBundles(snapshot, { ...options, excludedEdgeIds: [7] }).snapshot
        .edges[0].route
    ).toBeUndefined()
    const originals = snapshot.edges.map((edge, i) =>
      i === 0
        ? {
            ...edge,
            route: [edge.sourcePoint, { x: 250, y: 100 }, edge.targetPoint]
          }
        : i === 1
          ? { ...edge, targetKey: edge.sourceKey }
          : { ...edge, targetPoint: { x: 11, y: 20 } }
    )
    const result = createEdgeBundles({ ...snapshot, edges: originals }, options)
    expect(result.snapshot).toEqual({ ...snapshot, edges: originals })
    expect(result.report.fallbackCounts).toMatchObject({
      'layout-route': 1,
      loop: 1,
      short: 1
    })
  })
  it('invalidates zoom and filtered membership, and falls back atomically at bounded budgets', () => {
    const snapshot = fixture()
    expect(
      createEdgeBundles(
        { ...snapshot, viewport: { ...snapshot.viewport, zoom: 32 } },
        options
      ).report.bundles
    ).toHaveLength(0)
    expect(
      createEdgeBundles(
        { ...snapshot, edges: snapshot.edges.slice(0, 1) },
        options
      ).report.bundles
    ).toHaveLength(0)
    for (const [change, reason] of [
      [{ maxEdges: 2 }, 'edge-budget'],
      [{ maxNodes: 2 }, 'node-budget'],
      [{ maxSourceReferences: 1 }, 'provenance-budget']
    ] as const) {
      const result = createEdgeBundles(snapshot, { ...options, ...change })
      expect(result.snapshot).toBe(snapshot)
      expect(result.report.fallbackReason).toBe(reason)
    }
    const distinct = {
      ...snapshot,
      edges: snapshot.edges.map((edge, i) => ({
        ...edge,
        sourcePoint: { x: 10, y: i * 200 + 20 },
        targetPoint: { x: 510, y: i * 200 + 20 }
      }))
    }
    expect(
      createEdgeBundles(distinct, { ...options, maxBuckets: 1 }).report
        .fallbackReason
    ).toBe('bucket-budget')
    expect(() => createEdgeBundles(snapshot, { maxEdges: 50001 })).toThrow(
      'hard limits'
    )
    expect(() => createEdgeBundles(snapshot, { cellSize: Infinity })).toThrow(
      'cellSize'
    )
    expect(
      createEdgeBundles(
        {
          ...snapshot,
          edges: snapshot.edges.map((edge) => ({
            ...edge,
            provenance: { sourceEdges: [] }
          }))
        },
        options
      ).report.fallbackReason
    ).toBe('invalid-provenance')
  })
})
describe('renderer capability adapter', () => {
  it('allows render instrumentation to wrap the adapter without recursively replacing its base', () => {
    const base = spyRenderer()
    const adapter = createEdgeBundlingRenderer(base, options)
    const original = adapter.render
    const instrumented = vi.fn((snapshot: RenderSnapshot) => original(snapshot))
    adapter.render = instrumented
    adapter.mount({} as HTMLElement)
    adapter.render(freezeRenderSnapshot(fixture()))
    expect(instrumented).toHaveBeenCalledOnce()
    expect(base.render).toHaveBeenCalledOnce()
    expect(base.render.mock.calls[0][0].edges[0].route).toBeDefined()
    adapter.destroy()
  })
  it('forwards writable capabilities and refreshes methods replaced by their owner', () => {
    const base = {
      ...spyRenderer(),
      name: 'initial',
      readName() {
        return this.name
      }
    }
    const adapter = createEdgeBundlingRenderer(base, options)
    expect(adapter.readName()).toBe('initial')
    adapter.name = 'updated'
    expect(base.name).toBe('updated')
    base.readName = function () {
      return this.name.toUpperCase()
    }
    expect(adapter.readName()).toBe('UPDATED')
    adapter.destroy()
  })
  it('forwards presentation context on every render even when route geometry is cached', () => {
    const calls: Array<{
      snapshot: RenderSnapshot
      context?: GraphRenderFrame
    }> = []
    const base = {
      ...spyRenderer(),
      render(snapshot: RenderSnapshot, context?: GraphRenderFrame) {
        calls.push({ snapshot, context })
      }
    }
    const adapter = createEdgeBundlingRenderer(base, options),
      snapshot = freezeRenderSnapshot(fixture())
    adapter.mount({} as HTMLElement)
    adapter.render(snapshot, { timeMs: 16 })
    adapter.render(snapshot, { timeMs: 32 })
    expect(calls[0].snapshot).toBe(calls[1].snapshot)
    expect(calls.map((call) => call.context?.timeMs)).toEqual([16, 32])
    adapter.setEdgeBundling({ enabled: false })
    expect(calls.at(-1)?.context).toEqual({ timeMs: 32 })
    expect(() => createEdgeBundlingRenderer(base)).toThrow('only one')
    expect(() => createEdgeBundlingRenderer(adapter)).toThrow('only one')
    adapter.destroy()
  })
  it('caches only prepared snapshot identity and forwards renderer capabilities with correct receivers', () => {
    const base = Object.freeze(spyRenderer()),
      adapter = createEdgeBundlingRenderer(base, options),
      snapshot = freezeRenderSnapshot(fixture())
    adapter.mount({} as HTMLElement)
    adapter.render(snapshot)
    const first = base.render.mock.calls[0][0]
    adapter.render(snapshot)
    expect(base.render.mock.calls[1][0]).toBe(first)
    const pick = adapter.pickBundle({ x: 400, y: 150 })
    expect(pick?.bundle.sourceEdges).toHaveLength(4)
    adapter.pick({ x: 400, y: 150 }, snapshot)
    expect(base.pick).toHaveBeenCalledWith({ x: 400, y: 150 }, first)
    expect('customMethod' in adapter).toBe(true)
    adapter.customMethod()
    expect(base.exportImage).toHaveBeenCalledOnce()
    expect(adapter.constructor).toBe(base.constructor)
    const detail = freezeRenderSnapshot({
      ...snapshot,
      displayDetail: {
        mode: 'minimal',
        nodeLabels: 'none',
        edgeLabels: 'none',
        arrows: false
      }
    })
    adapter.render(detail)
    expect(base.render.mock.calls.at(-1)![0].displayDetail).toEqual(
      detail.displayDetail
    )
    adapter.setEdgeBundling({ enabled: false })
    expect(base.render.mock.calls.at(-1)![0]).toBe(detail)
    expect(adapter.pickBundle({ x: 400, y: 150 })).toBeNull()
    adapter.unmount()
    expect(adapter.getBundlingReport()).toBeNull()
    adapter.destroy()
    adapter.setInvalidationHandler(null)
    expect(base.destroy).toHaveBeenCalledOnce()
    expect(() => adapter.render(snapshot)).toThrow('destroyed')
  })
  it('recomputes mutable snapshots and schedules option invalidation through the engine owner', () => {
    const base = spyRenderer(),
      adapter = createEdgeBundlingRenderer(base, options),
      snapshot = fixture(),
      handler = vi.fn()
    adapter.mount({} as HTMLElement)
    adapter.render(snapshot)
    adapter.render(snapshot)
    expect(base.render.mock.calls[0][0]).not.toBe(base.render.mock.calls[1][0])
    adapter.setInvalidationHandler(handler)
    adapter.setEdgeBundling({ enabled: false })
    expect(handler).toHaveBeenCalledOnce()
    expect(base.render).toHaveBeenCalledTimes(2)
    adapter.destroy()
  })
  it('retains original grouped edge provenance through engine snapshots and teardown', () => {
    const base = spyRenderer(),
      adapter = createEdgeBundlingRenderer(base, options)
    const engine = createGraphEngine({
      renderer: adapter,
      resizeObserverFactory: null,
      graph: {
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        edges: [
          { id: 10, source: 'a', target: 'c' },
          { id: 'ac', source: 'b', target: 'c' }
        ]
      },
      viewGroups: {
        groups: [{ id: 'left', nodeIds: ['a', 'b'] }],
        collapsedGroupIds: ['left']
      },
      renderScheduler: {
        schedule(callback) {
          callback()
          return 1
        },
        cancel() {}
      }
    })
    const container = {
      nodeType: 1,
      clientWidth: 800,
      clientHeight: 300,
      getBoundingClientRect: () => ({ width: 800, height: 300 })
    } as HTMLElement
    engine.mount(container)
    const rendered = base.render.mock.calls.at(-1)![0] as RenderSnapshot
    expect(
      rendered.edges[0].provenance?.sourceEdges.map((edge) => edge.id)
    ).toEqual([10, 'ac'])
    expect(Object.isFrozen(rendered.edges[0].provenance?.sourceEdges)).toBe(
      true
    )
    engine.destroy()
    expect(base.destroy).toHaveBeenCalledOnce()
  })
})
