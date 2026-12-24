import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngineLayout
} from '@graphspotlight/engine'
import type { LayoutCapabilities, LayoutResult } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'

function makeEngine(layout?: GraphEngineLayout) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'API', position: { x: 0, y: 0 } },
        { id: 'b', label: 'Database', position: { x: 200, y: 0 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b', label: 'calls', directed: true }
      ]
    },
    layout,
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({ width: 400, height: 300 })
  })
  const geometry = engine.createLayoutGeometry()
  engine.setLayoutGeometry({
    ...geometry,
    labels: [
      {
        id: 'edge:ab:label',
        ownerType: 'edge',
        ownerId: 'ab',
        ownerKey: 'ab',
        size: { width: 40, height: 12 },
        padding: { left: 0, right: 0, top: 0, bottom: 0 }
      }
    ]
  })
  return engine
}

function staged(engine: ReturnType<typeof makeEngine>): LayoutResult {
  return {
    positions: [],
    bounds: engine.snapshot().bounds,
    provenance: engine.getLayoutGeometry()!.provenance,
    edgeRoutes: {
      mode: 'replace',
      items: [
        {
          id: 'ab',
          key: 'ab',
          kind: 'polyline',
          points: [
            { x: 0, y: 0 },
            { x: 0, y: 100 },
            { x: 200, y: 100 },
            { x: 200, y: 0 }
          ]
        }
      ]
    },
    labelPlacements: {
      mode: 'replace',
      items: [
        {
          id: 'edge:ab:label',
          ownerType: 'edge',
          ownerId: 'ab',
          ownerKey: 'ab',
          center: { x: 100, y: 120 }
        }
      ]
    }
  }
}

describe('layout artifact stages', () => {
  it('applies route/label-only stages without moving camera or incrementing core version', () => {
    const engine = makeEngine()
    const version = engine.snapshot().version
    const viewport = engine.getViewport()
    const result = staged(engine)
    engine.applyLayoutResult(result, { fitToView: true })
    expect(engine.snapshot().version).toBe(version)
    expect(engine.getViewport()).toEqual(viewport)
    const artifacts = engine.getLayoutArtifacts()
    expect(artifacts.edgeRoutes).toHaveLength(1)
    expect(artifacts.labelPlacements).toHaveLength(1)
    expect(Object.isFrozen(artifacts.edgeRoutes![0].points[0])).toBe(true)
    if (result.edgeRoutes?.mode !== 'replace') throw new Error('fixture')
    expect(artifacts.edgeRoutes).not.toBe(result.edgeRoutes.items)
    const inputPoint = result.edgeRoutes.items[0].points[1] as {
      x: number
      y: number
    }
    inputPoint.x = 500
    expect(artifacts.edgeRoutes![0].points[1].x).toBe(0)
    // Picking follows the routed horizontal segment, not the old centerline.
    expect(
      engine.pick(worldToScreen(engine.getViewport(), { x: 100, y: 100 }))
    ).toMatchObject({ type: 'edge', edgeId: 'ab' })
    expect(
      engine.pick(worldToScreen(engine.getViewport(), { x: 100, y: 0 }))?.type
    ).not.toBe('edge')
    engine.applyLayoutResult({
      positions: [],
      bounds: engine.snapshot().bounds
    })
    expect(engine.getLayoutArtifacts()).toEqual(artifacts)
    engine.applyLayoutResult({
      ...staged(engine),
      edgeRoutes: undefined,
      labelPlacements: { mode: 'replace', items: [] }
    })
    expect(engine.getLayoutArtifacts().edgeRoutes).toEqual(artifacts.edgeRoutes)
    expect(engine.getLayoutArtifacts().labelPlacements).toEqual([])
    engine.applyLayoutResult({
      positions: [],
      bounds: engine.snapshot().bounds,
      provenance: engine.getLayoutGeometry()!.provenance,
      edgeRoutes: { mode: 'replace', items: [] }
    })
    expect(engine.getLayoutArtifacts()).toMatchObject({
      edgeRoutes: [],
      labelPlacements: null
    })
    engine.applyLayoutResult({
      positions: [],
      bounds: engine.snapshot().bounds,
      provenance: engine.getLayoutGeometry()!.provenance,
      edgeRoutes: { mode: 'clear' }
    })
    expect(engine.getLayoutArtifacts()).toEqual({
      provenance: null,
      edgeRoutes: null,
      labelPlacements: null
    })
  })

  it('rebases same-result artifacts after positions and invalidates them on later mutations', () => {
    const engine = makeEngine()
    const result = staged(engine)
    const route = result.edgeRoutes!
    if (route.mode !== 'replace') throw new Error('fixture')
    const updated = {
      ...route.items[0],
      points: [{ x: 10, y: 0 }, ...route.items[0].points.slice(1)]
    }
    engine.applyLayoutResult({
      ...result,
      positions: [{ id: 'a', key: 'a', position: { x: 10, y: 0 } }],
      edgeRoutes: { mode: 'replace', items: [updated] }
    })
    expect(engine.getLayoutArtifacts().provenance?.graphVersion).toBe(
      engine.snapshot().version
    )
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(1)
    engine.store.updateNodePosition('a', { x: 30, y: 0 })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    expect(engine.getLayoutGeometry()).toBeNull()
  })

  it('rejects invalid mixed updates before changing positions, camera or old artifacts', () => {
    const engine = makeEngine()
    engine.applyLayoutResult(staged(engine))
    const before = engine.snapshot()
    const previous = engine.getLayoutArtifacts()
    const viewport = engine.getViewport()
    const valid = staged(engine)
    const invalid: LayoutResult[] = [
      { ...valid, provenance: undefined },
      { ...valid, provenance: { ...valid.provenance!, metricsRevision: 99 } },
      {
        ...valid,
        positions: [{ id: 'wrong', key: 'a', position: { x: 0, y: 0 } }]
      },
      {
        ...valid,
        edgeRoutes: {
          mode: 'replace',
          items: [
            {
              id: 'wrong',
              key: 'ab',
              kind: 'polyline',
              points: [
                { x: 0, y: 0 },
                { x: 200, y: 0 }
              ]
            }
          ]
        }
      },
      {
        ...valid,
        edgeRoutes: {
          mode: 'replace',
          items: [
            {
              id: 'ab',
              key: 'ab',
              kind: 'polyline',
              points: [
                { x: 1, y: 0 },
                { x: 200, y: 0 }
              ]
            }
          ]
        }
      },
      {
        ...valid,
        labelPlacements: {
          mode: 'replace',
          items: [
            {
              id: 'edge:ab:label',
              ownerType: 'node',
              ownerId: 'ab',
              ownerKey: 'ab',
              center: { x: 0, y: 0 }
            }
          ]
        }
      },
      {
        ...valid,
        labelPlacements: {
          mode: 'replace',
          items: [
            {
              id: 'edge:ab:label',
              ownerType: 'edge',
              ownerId: 'ab',
              ownerKey: 'ab',
              center: { x: Infinity, y: 0 }
            }
          ]
        }
      }
    ]
    for (const result of invalid) {
      expect(() =>
        engine.applyLayoutResult(result, { fitToView: true })
      ).toThrow()
      expect(engine.snapshot()).toEqual(before)
      expect(engine.getLayoutArtifacts()).toEqual(previous)
      expect(engine.getViewport()).toEqual(viewport)
    }
  })

  it('rejects duplicate artifacts and zero-length self-loops', () => {
    const engine = makeEngine()
    const result = staged(engine)
    const edgeRoutes = result.edgeRoutes
    if (edgeRoutes?.mode !== 'replace') throw new Error('fixture')
    expect(() =>
      engine.applyLayoutResult({
        ...result,
        edgeRoutes: {
          mode: 'replace',
          items: [edgeRoutes.items[0], edgeRoutes.items[0]]
        }
      })
    ).toThrow(/Duplicate/)
    engine.store.addEdge({ id: 'loop', source: 'a', target: 'a' })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    expect(() =>
      engine.applyLayoutResult({
        positions: [],
        bounds: engine.snapshot().bounds,
        provenance: engine.getLayoutGeometry()!.provenance,
        edgeRoutes: {
          mode: 'replace',
          items: [
            {
              id: 'loop',
              key: 'loop',
              kind: 'polyline',
              points: [
                { x: 0, y: 0 },
                { x: 0, y: 0 }
              ]
            }
          ]
        }
      })
    ).toThrow(/non-zero/)
  })

  it('invalidates on geometry/view changes but preserves artifacts for camera and selection', () => {
    const engine = makeEngine()
    engine.applyLayoutResult(staged(engine))
    const old = engine.getLayoutArtifacts()
    engine.setViewport({ zoom: 2 })
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    expect(engine.getLayoutArtifacts()).toEqual(old)
    engine.setLayoutGeometry(engine.getLayoutGeometry())
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    engine.applyLayoutResult(staged(engine))
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: (node) => node.key !== 'b' }
    ])
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
  })

  it('does not restore stale artifacts after reentrant source mutation or geometry installation', () => {
    for (const action of ['mutation', 'geometry', 'destroy'] as const) {
      const engine = makeEngine()
      const result = staged(engine)
      let once = false
      engine.store.on('graph:changed', () => {
        if (once) return
        once = true
        if (action === 'mutation') engine.store.addNode({ id: 'extra' })
        if (action === 'geometry')
          engine.setLayoutGeometry(engine.createLayoutGeometry())
        if (action === 'destroy') engine.destroy()
      })
      engine.applyLayoutResult({
        ...result,
        positions: [{ id: 'a', key: 'a', position: { x: 0, y: 0 } }]
      })
      if (action === 'destroy')
        expect(() => engine.getLayoutArtifacts()).toThrow(/destroyed/)
      else expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    }
  })

  it('enforces requested capabilities and installed geometry for asynchronous runs', async () => {
    const run: GraphEngineLayout = {
      name: 'routes',
      capabilities: { edgeRoutes: true },
      run(snapshot, context) {
        return {
          positions: [],
          bounds: snapshot.bounds,
          provenance: context?.geometry?.provenance,
          ...(context?.output?.edgeRoutes === 'ignore'
            ? {}
            : { edgeRoutes: { mode: 'replace' as const, items: [] } })
        }
      }
    }
    const engine = makeEngine(run)
    await engine.runLayout({ output: { edgeRoutes: 'required' } })
    expect(engine.getLayoutArtifacts().edgeRoutes).toEqual([])
    engine.setLayoutGeometry(null)
    await expect(
      engine.runLayout({ output: { edgeRoutes: 'required' } })
    ).rejects.toThrow(/installed geometry/)
    await expect(
      engine.runLayout({ output: { edgeRoutes: 'if-supported' } })
    ).resolves.not.toBeNull()
    const omitted = makeEngine({
      ...run,
      run(snapshot, context) {
        return {
          positions: [],
          bounds: snapshot.bounds,
          provenance: context?.geometry?.provenance
        }
      }
    })
    await expect(
      omitted.runLayout({ output: { edgeRoutes: 'if-supported' } })
    ).rejects.toThrow(/omitted/)
    const unsolicited = makeEngine({
      ...run,
      run(snapshot) {
        return {
          positions: [],
          bounds: snapshot.bounds,
          edgeRoutes: { mode: 'clear' }
        }
      }
    })
    await expect(unsolicited.runLayout()).rejects.toThrow(
      /ignored or unsupported/
    )
  })

  it('discards a late async artifact result after graph changes', async () => {
    let complete: (result: LayoutResult) => void = () => {}
    const engine = makeEngine({
      name: 'late-worker',
      capabilities: { edgeRoutes: true, labelPlacements: true },
      run: () =>
        new Promise<LayoutResult>((resolve) => {
          complete = resolve
        })
    })
    const result = staged(engine)
    const running = engine.runLayout({
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    })
    const rejected = expect(running).rejects.toThrow(/graph change/)
    engine.store.addNode({ id: 'later' })
    complete(result)
    await rejected
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
  })
})

describe('layouts that ask for their routes by default', () => {
  it('draws the routes without an output request', async () => {
    const run = async (capabilities: LayoutCapabilities) => {
      const requests: unknown[] = []
      const engine = makeEngine({
        name: 'detour',
        capabilities,
        run: (snapshot, context) => {
          requests.push(context?.output?.edgeRoutes)
          return {
            positions: snapshot.nodes.map(({ id, key }, index) => ({
              id,
              key,
              position: { x: index * 200, y: 0 }
            })),
            bounds: {
              minX: 0,
              minY: 0,
              maxX: 200,
              maxY: 0,
              width: 200,
              height: 0
            },
            ...(context?.output?.edgeRoutes !== 'ignore' && {
              edgeRoutes: {
                mode: 'replace' as const,
                items: snapshot.edges.map(({ id, key }) => ({
                  id,
                  key,
                  kind: 'polyline' as const,
                  points: [
                    { x: 0, y: 0 },
                    { x: 100, y: 80 },
                    { x: 200, y: 0 }
                  ]
                }))
              }
            }),
            ...(context?.geometry && {
              provenance: context.geometry.provenance
            })
          }
        }
      })
      await engine.runLayout()
      return requests
    }
    const asked: LayoutCapabilities = {
      edgeRoutes: true,
      edgeRoutesByDefault: true
    }
    expect(asked.edgeRoutesByDefault).toBe(true)
    expect(await run(asked)).toEqual(['if-supported'])
    expect(await run({ edgeRoutes: true })).not.toEqual(['if-supported'])
  })
})
