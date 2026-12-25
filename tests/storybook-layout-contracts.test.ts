import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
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
  type LayoutGeometrySnapshot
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
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createConstrainedDagLayout().capabilities).toMatchObject({
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createHierarchicalLayout().capabilities).toMatchObject({
      nodeGeometry: 'optional',
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      labelPlacements: false
    })
    expect(createRadialLayout().capabilities).toMatchObject({
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createTreeLayout().capabilities).toMatchObject({
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    expect(createGridLayout().capabilities).toEqual({
      nodeGeometry: 'optional'
    })
    expect(createCircularLayout().capabilities).toEqual({
      nodeGeometry: 'optional'
    })
    expect(createStableHierarchyLayout().capabilities).toMatchObject({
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
      nodeGeometry: 'optional',
      edgeRoutes: false,
      labelPlacements: false
    })
    const incremental = createIncrementalLayout()
    expect(incremental.capabilities.nodeGeometry).toBe('optional')
    incremental.dispose()
    const stable = createStableIncrementalLayout()
    expect(stable.capabilities.nodeGeometry).toBe('optional')
    const insertion = createLocalInsertionLayout({ addedNodeKeys: ['queued'] })
    expect(insertion.capabilities.abortSignal).toBe(true)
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
