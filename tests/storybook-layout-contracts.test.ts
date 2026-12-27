import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine, frameInitialGraph } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createForceSimulation,
  createConcentricLayout,
  createConstrainedDagLayout,
  createHierarchicalLayout,
  createLocalInsertionLayout,
  createObstacleRouter,
  createRadialLayout,
  createStableHierarchyLayout,
  createStableIncrementalLayout,
  createTreeLayout,
  createGridLayout,
  LayoutPipeline,
  DEFAULT_LOCAL_INSERTION_LIMITS,
  DEFAULT_STABLE_INCREMENTAL_LIMITS,
  createIncrementalLayout,
  type HierarchicalLayoutEdgeRouting,
  type LayoutCapabilities,
  type LayoutGeometrySnapshot,
  type LayoutResult,
  type LayoutRunContext
} from '@graphspotlight/layouts'

describe('measure and reconfigure layout sessions', () => {
  it('separates measured bodies while keeping an application pin fixed', async () => {
    const graph = createGraphStore({
      nodes: [
        { id: 'entry', position: { x: 0, y: 0 } },
        { id: 'relay', position: { x: 0, y: 0 } }
      ]
    }).snapshot()
    const fixedNodes = [{ id: 'entry', key: 'entry', position: { x: 0, y: 0 } }]
    const geometry: LayoutGeometrySnapshot = {
      units: 'world',
      provenance: {
        graphVersion: graph.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: graph.nodes.map(({ id, key }) => ({
        id,
        key,
        size: { width: 100, height: 20 },
        padding: { top: 2, right: 2, bottom: 2, left: 2 }
      })),
      labels: []
    }
    const source = createForceSimulation({
      measuredCollision: true,
      chargeStrength: 0,
      centerStrength: 0,
      accessors: { nodeCollisionRadius: () => 0 }
    })
    const session = await source.createSession(graph, { geometry, fixedNodes })
    try {
      const { positions } = await session.step({
        sequence: 1,
        ticks: 40,
        pins: fixedNodes,
        positionUpdates: []
      })
      expect(positions.find(({ id }) => id === 'entry')?.position).toEqual({
        x: 0,
        y: 0
      })
      const moved = positions.find(({ id }) => id === 'relay')?.position
      expect(Math.hypot(moved?.x ?? 0, moved?.y ?? 0)).toBeGreaterThan(90)
    } finally {
      session.dispose()
    }
  })

  it('applies changed incremental options after superseding the old run', async () => {
    const graph = createGraphStore({ nodes: [{ id: 'service' }] }).snapshot()
    const layout = createIncrementalLayout({ iterations: 40 })
    try {
      const old = layout.run(graph)
      const cancelled = expect(old).rejects.toThrow(/superseded/)
      layout.setOptions({ iterations: 8 })
      expect((await layout.run(graph)).positions).toHaveLength(1)
      await cancelled
    } finally {
      layout.dispose()
    }
  })
  it('checks which layout kernels accept measurements and emit routing artifacts', () => {
    expect(createConcentricLayout().capabilities).toMatchObject({
      measuresNodes: true,
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createConstrainedDagLayout().capabilities).toMatchObject({
      measuresNodes: true,
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createHierarchicalLayout().capabilities).toMatchObject({
      measuresNodes: true,
      labelRoom: true,
      nodeGeometry: 'optional',
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      labelPlacements: false
    })
    expect(createRadialLayout().capabilities).toMatchObject({
      measuresNodes: true,
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createTreeLayout().capabilities).toMatchObject({
      measuresNodes: true,
      labelRoom: true,
      nodeGeometry: 'optional',
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      labelPlacements: false
    })
    expect(createGridLayout().capabilities).toEqual({
      nodeGeometry: 'optional',
      measuresNodes: true
    })
    expect(createCircularLayout().capabilities).toEqual({
      nodeGeometry: 'optional',
      measuresNodes: true
    })
    expect(createStableHierarchyLayout().capabilities).toMatchObject({
      measuresNodes: true,
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createObstacleRouter().capabilities).toMatchObject({
      nodeGeometry: 'required',
      edgeRoutesByDefault: true,
      labelPlacements: false
    })
    const routed = new LayoutPipeline({
      positions: { layout: createGridLayout() },
      routing: createObstacleRouter()
    })
    expect(routed.capabilities.edgeRoutesByDefault).toBe(true)
    const pipeline = new LayoutPipeline({
      positions: { layout: createGridLayout() }
    })
    expect(pipeline.capabilities).toMatchObject({
      measuresNodes: true,
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(pipeline.capabilities.labelRoom).toBeUndefined()
    const incremental = createIncrementalLayout()
    expect(incremental.capabilities.nodeGeometry).toBe('optional')
    incremental.dispose()
    const stable = createStableIncrementalLayout()
    expect(stable.capabilities.nodeGeometry).toBe('optional')
    const insertion = createLocalInsertionLayout({ addedNodeKeys: ['queued'] })
    expect(insertion.capabilities.abortSignal).toBe(true)
  })

  it('reserves room for an edge label and draws right angles on request', () => {
    const capabilities: LayoutCapabilities =
      createHierarchicalLayout().capabilities
    expect(capabilities.measuresNodes).toBe(true)
    expect(capabilities.labelRoom).toBe(true)
    const snapshot = createGraphStore({
      nodes: [{ id: 'entry' }, { id: 'left' }, { id: 'right' }],
      edges: [
        { id: 'one', source: 'entry', target: 'left' },
        { id: 'two', source: 'entry', target: 'right' }
      ]
    }).snapshot()
    const run = (
      edgeRouting: HierarchicalLayoutEdgeRouting,
      context: LayoutRunContext = {}
    ) => createHierarchicalLayout({ edgeRouting }).run(snapshot, context)
    const height = ({ bounds }: LayoutResult) => bounds!.maxY - bounds!.minY
    const labelSizes: LayoutRunContext['labelSizes'] = [
      {
        id: 'one',
        ownerType: 'edge',
        ownerId: 'one',
        ownerKey: snapshot.edges[0]!.key,
        size: { width: 60, height: 90 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      }
    ]
    expect(height(run('direct', { labelSizes }))).toBeGreaterThan(
      height(run('direct'))
    )
    const { edgeRoutes } = run('orthogonal', {
      output: { edgeRoutes: 'required' }
    })
    const routes = edgeRoutes?.mode === 'replace' ? edgeRoutes.items : []
    expect(routes).toHaveLength(2)
    for (const route of routes) {
      const points = 'points' in route ? route.points : []
      expect(points.length).toBeGreaterThan(1)
      for (const [index, point] of points.slice(1).entries())
        expect(
          point.x === points[index]!.x || point.y === points[index]!.y
        ).toBe(true)
    }
  })

  it('frames the first layout result that does not fit the view', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: Array.from({ length: 40 }, (_, index) => ({ id: `n${index}` }))
      },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render() {},
        pick: () => null
      },
      resizeObserverFactory: null
    })
    engine.mount({
      clientWidth: 300,
      clientHeight: 200
    } as unknown as HTMLElement)
    const framing = frameInitialGraph(engine, { afterLayout: true })
    expect(framing.pending).toBe(true)
    await engine.startLayout(createGridLayout()).finished
    expect(framing.pending).toBe(false)
    expect(engine.getViewport().zoom).toBeLessThan(1)
    engine.destroy()
  })

  it('checks the default work limits before choosing an incremental layout', () => {
    expect(DEFAULT_LOCAL_INSERTION_LIMITS).toMatchObject({
      edges: 6000,
      movableNodes: 256,
      components: 256,
      candidatesPerComponent: 129,
      candidates: 1024,
      repairRounds: 8,
      pairChecks: 100000,
      stationaryPairChecks: 4096
    })
    expect(DEFAULT_STABLE_INCREMENTAL_LIMITS).toEqual({
      nodes: 2000,
      edges: 6000,
      movableNodes: 256
    })
  })
})
