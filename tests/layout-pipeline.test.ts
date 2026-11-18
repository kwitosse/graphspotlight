import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphora/engine'
import {
  createLayoutPipeline,
  createObstacleRouter,
  type GraphLayout,
  type LayoutInput,
  type LayoutPipelineContext,
  type LayoutPipelineOptions,
  type LayoutResult
} from '@graphora/layouts'

function host() {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
        { id: 'c', position: { x: 400, y: 0 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b', label: 'calls' }]
    }
  })
  const geometry = engine.createLayoutGeometry()
  engine.setLayoutGeometry({
    ...geometry,
    nodes: geometry.nodes.map((n) => ({
      ...n,
      size: { width: 30, height: 20 }
    })),
    labels: [
      {
        id: 'edge:ab:label',
        ownerType: 'edge',
        ownerId: 'ab',
        ownerKey: 'ab',
        size: { width: 30, height: 12 },
        padding: { left: 0, right: 0, top: 0, bottom: 0 }
      }
    ]
  })
  return engine
}
const positioner: GraphLayout = {
  name: 'partial',
  run: (s) => ({
    positions: [
      { id: s.nodes[1].id, key: s.nodes[1].key, position: { x: 250, y: 30 } }
    ],
    bounds: null
  })
}
const router: GraphLayout = {
  name: 'center-route',
  capabilities: { edgeRoutes: true, nodeGeometry: 'required' },
  run(s, c) {
    const edge = s.edges[0],
      a = s.nodes.find((n) => n.key === edge.sourceKey)!.position!,
      b = s.nodes.find((n) => n.key === edge.targetKey)!.position!
    return {
      positions: [],
      bounds: s.bounds,
      provenance: c!.geometry!.provenance,
      edgeRoutes: {
        mode: 'replace',
        items: [
          {
            id: edge.id,
            key: edge.key,
            kind: 'polyline',
            points: [a, { x: a.x, y: b.y }, b]
          }
        ]
      }
    }
  }
}
const labeler: GraphLayout = {
  name: 'route-label',
  capabilities: { labelPlacements: true, nodeGeometry: 'required' },
  run(s, c?: LayoutPipelineContext) {
    const routes = c!.edgeRoutes
    if (routes?.mode !== 'replace')
      throw new Error('Label needs candidate routes.')
    const points = routes.items[0].points,
      a = points[0],
      b = points[points.length - 1],
      label = c!.geometry!.labels[0]
    return {
      positions: [],
      bounds: s.bounds,
      provenance: c!.geometry!.provenance,
      labelPlacements: {
        mode: 'replace',
        items: [
          {
            id: label.id,
            ownerId: label.ownerId,
            ownerType: label.ownerType,
            ownerKey: label.ownerKey,
            center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          }
        ]
      }
    }
  }
}
function options(
  overrides: Partial<LayoutPipelineOptions> = {}
): LayoutPipelineOptions {
  return {
    positions: { layout: positioner },
    routing: router,
    labels: labeler,
    ...overrides
  }
}
function gate() {
  let finish!: (result: LayoutResult) => void,
    entered!: () => void,
    input!: LayoutInput
  const ready = new Promise<void>((r) => {
      entered = r
    }),
    result = new Promise<LayoutResult>((r) => {
      finish = r
    })
  const layout: GraphLayout = {
    name: 'delayed-label',
    capabilities: { labelPlacements: true },
    run(s) {
      input = s
      entered()
      return result
    }
  }
  return {
    layout,
    ready,
    finish: () =>
      finish({
        positions: [],
        bounds: input.bounds,
        labelPlacements: { mode: 'clear' }
      })
  }
}

describe('atomic opt-in layout pipeline', () => {
  it('publishes candidate positions, routes and dependent labels once through the existing Engine', async () => {
    const engine = host(),
      source = engine.snapshot(),
      geometry = engine.getLayoutGeometry()!,
      camera = engine.getViewport(),
      publications = vi.fn()
    const off = engine.store.on('node:positions-updated', publications)
    const observed: Array<{
      revision: number
      version: number
      routes: boolean
    }> = []
    const pipeline = createLayoutPipeline(
      options({
        labels: {
          ...labeler,
          run(s, c?: LayoutPipelineContext) {
            observed.push({
              revision: c!.candidateRevision,
              version: s.version,
              routes: !!c!.edgeRoutes
            })
            expect(Object.isFrozen(s.nodes[0].position)).toBe(true)
            return labeler.run(s, c)
          }
        }
      })
    )
    const result = await pipeline.run(source, { geometry })
    expect(engine.snapshot()).toEqual(source)
    expect(result.positions).toHaveLength(3)
    expect(result.positions[0].position).toEqual(source.nodes[0].position)
    expect(result.positions[2].position).toEqual(source.nodes[2].position)
    expect(result.provenance).toEqual(geometry.provenance)
    expect(result.pipeline.map((s) => [s.stage, s.candidateRevision])).toEqual([
      ['positions', 1],
      ['routing', 2],
      ['labels', 2]
    ])
    expect(observed).toEqual([
      { revision: 2, version: source.version, routes: true }
    ])
    await engine.startLayout(pipeline, {
      fitToView: false,
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    expect(publications).toHaveBeenCalledTimes(1)
    const artifacts = engine.getLayoutArtifacts()
    expect(artifacts.edgeRoutes![0].points.at(-1)).toEqual(
      engine.snapshot().nodes[1].position
    )
    expect(artifacts.labelPlacements![0].center).toEqual({ x: 125, y: 15 })
    expect(artifacts.provenance!.graphVersion).toBe(engine.snapshot().version)
    expect(engine.getViewport()).toEqual(camera)
    off()
    engine.destroy()
  })
  it('composes measured repair and packing before the real obstacle router and dependent labels', async () => {
    const engine = host()
    const positions: GraphLayout = {
      name: 'overlapping',
      run: (s) => ({
        positions: s.nodes.map((n) => ({
          id: n.id,
          key: n.key,
          position: { x: 0, y: 0 }
        })),
        bounds: null
      })
    }
    const pipeline = createLayoutPipeline(
      options({
        positions: {
          layout: positions,
          supportsConstraints: ['fixed', 'movable']
        },
        constraints: { fixedNodeKeys: ['a'], movableNodeKeys: ['b', 'c'] },
        repair: { maxIterations: 100 },
        packing: { gap: 80 },
        routing: createObstacleRouter()
      })
    )
    const result = await pipeline.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    expect(result.pipeline.map((s) => s.stage)).toEqual([
      'positions',
      'repair',
      'packing',
      'routing',
      'labels'
    ])
    expect(result.positions[0].position).toEqual({ x: 0, y: 0 })
    await engine.startLayout(pipeline, {
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(1)
    expect(engine.getLayoutArtifacts().labelPlacements).toHaveLength(1)
    engine.destroy()
  })
  it('late label failure publishes no positions or earlier successful routes', async () => {
    const engine = host()
    const prior = await createLayoutPipeline(options()).run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    engine.applyLayoutResult({
      ...prior
    })
    const before = engine.snapshot(),
      artifacts = engine.getLayoutArtifacts()
    const pipeline = createLayoutPipeline(
      options({
        positions: {
          layout: {
            ...positioner,
            run(s) {
              return {
                positions: [
                  {
                    id: s.nodes[1].id,
                    key: s.nodes[1].key,
                    position: { x: 350, y: 30 }
                  }
                ],
                bounds: null
              }
            }
          }
        },
        labels: {
          ...labeler,
          run() {
            throw new Error('label solver failed')
          }
        }
      })
    )
    await expect(
      engine.startLayout(pipeline, {
        output: { edgeRoutes: 'required', labelPlacements: 'required' }
      }).finished
    ).rejects.toMatchObject({
      stage: 'labels',
      completed: [
        { stage: 'positions', candidateRevision: 1 },
        { stage: 'routing', candidateRevision: 2 }
      ]
    })
    expect(engine.snapshot()).toEqual(before)
    expect(engine.getLayoutArtifacts()).toEqual(artifacts)
    engine.destroy()
  })
  it.each([
    'cancel',
    'source',
    'geometry',
    'drag',
    'newer-job',
    'view',
    'destroy'
  ] as const)(
    'lets %s defeat delayed final output after positions/routes completed',
    async (kind) => {
      const engine = host(),
        before = engine.snapshot(),
        delayed = gate(),
        pipeline = createLayoutPipeline(options({ labels: delayed.layout }))
      const job = engine.startLayout(pipeline, {
          output: { edgeRoutes: 'required', labelPlacements: 'required' }
        }),
        rejected = expect(job.finished).rejects.toThrow()
      await delayed.ready
      expect(engine.snapshot()).toEqual(before)
      if (kind === 'cancel') job.cancel()
      if (kind === 'source')
        engine.store.updateNodePosition('a', { x: 12, y: 34 })
      if (kind === 'geometry')
        engine.setLayoutGeometry(engine.createLayoutGeometry())
      if (kind === 'drag') {
        engine.setInteractionState({
          ...engine.getInteractionState(),
          draggingNodeId: 'a'
        })
        engine.setInteractionState({
          ...engine.getInteractionState(),
          draggingNodeId: null
        })
      }
      if (kind === 'newer-job')
        await engine.startLayout({
          name: 'newer',
          run: (s) => ({
            positions: [{ id: 'a', key: 'a', position: { x: 33, y: 44 } }],
            bounds: s.bounds
          })
        }).finished
      if (kind === 'view')
        engine.setViewFilters([
          { id: 'hide', kind: 'node-filter', predicate: (n) => n.id !== 'c' }
        ])
      if (kind === 'destroy') engine.destroy()
      await rejected
      delayed.finish()
      await Promise.resolve()
      await Promise.resolve()
      expect(
        engine.snapshot().nodes.find((n) => n.id === 'a')!.position
      ).toEqual(
        kind === 'source'
          ? { x: 12, y: 34 }
          : kind === 'newer-job'
            ? { x: 33, y: 44 }
            : before.nodes[0].position
      )
      expect(
        engine.snapshot().nodes.find((n) => n.id === 'b')!.position
      ).toEqual(before.nodes[1].position)
      if (kind !== 'destroy')
        expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
      engine.destroy()
    }
  )
  it('checks direct-run AbortSignal after an uncooperative late stage', async () => {
    const engine = host(),
      delayed = gate(),
      controller = new AbortController()
    const work = createLayoutPipeline(options({ labels: delayed.layout })).run(
      engine.snapshot(),
      { geometry: engine.getLayoutGeometry()!, signal: controller.signal }
    )
    const rejected = expect(work).rejects.toMatchObject({
      name: 'AbortError',
      stage: 'labels'
    })
    await delayed.ready
    controller.abort()
    delayed.finish()
    await rejected
    engine.destroy()
  })
  it.each([
    'region-repair',
    'rank-packing',
    'undeclared',
    'missing-geometry',
    'required-missing'
  ] as const)(
    'rejects unsupported %s before running position solver',
    async (kind) => {
      const engine = host(),
        run = vi.fn(positioner.run)
      let configuration: LayoutPipelineOptions = {
        positions: {
          layout: { ...positioner, run },
          supportsConstraints: ['fixed', 'regions', 'ranks']
        }
      }
      if (kind === 'region-repair')
        configuration = {
          ...configuration,
          repair: {},
          constraints: {
            regions: [
              {
                nodeKeys: ['b'],
                bounds: {
                  minX: 0,
                  minY: 0,
                  maxX: 500,
                  maxY: 500,
                  width: 500,
                  height: 500
                }
              }
            ]
          }
        }
      if (kind === 'rank-packing')
        configuration = {
          ...configuration,
          packing: {},
          constraints: {
            ranks: [{ before: 'a', after: 'b', axis: 'y', minimumDistance: 50 }]
          }
        }
      if (kind === 'undeclared')
        configuration = {
          ...configuration,
          positions: { layout: { ...positioner, run } },
          constraints: { fixedNodeKeys: ['a'] }
        }
      if (kind === 'missing-geometry')
        configuration = { ...configuration, repair: {} }
      await expect(
        createLayoutPipeline(configuration).run(engine.snapshot(), {
          geometry:
            kind === 'missing-geometry'
              ? undefined
              : engine.getLayoutGeometry()!,
          output:
            kind === 'required-missing' ? { edgeRoutes: 'required' } : undefined
        })
      ).rejects.toMatchObject({ stage: 'preflight' })
      expect(run).not.toHaveBeenCalled()
      engine.destroy()
    }
  )
  it.each(['fixed', 'controlled', 'movable', 'region', 'rank'] as const)(
    'verifies advertised %s support against the actual position result',
    async (kind) => {
      const engine = host()
      const configuration: LayoutPipelineOptions = {
        positions: {
          layout: positioner,
          supportsConstraints: ['fixed', 'movable', 'regions', 'ranks']
        },
        constraints:
          kind === 'fixed'
            ? { fixedNodeKeys: ['b'] }
            : kind === 'controlled'
              ? { controlledNodeKeys: ['b'] }
              : kind === 'movable'
                ? { movableNodeKeys: ['a'] }
                : kind === 'region'
                  ? {
                      regions: [
                        {
                          nodeKeys: ['b'],
                          bounds: {
                            minX: 0,
                            minY: 0,
                            maxX: 100,
                            maxY: 100,
                            width: 100,
                            height: 100
                          }
                        }
                      ]
                    }
                  : {
                      ranks: [
                        {
                          before: 'a',
                          after: 'b',
                          axis: 'y',
                          minimumDistance: 100
                        }
                      ]
                    }
      }
      await expect(
        engine.startLayout(createLayoutPipeline(configuration)).finished
      ).rejects.toMatchObject({ stage: 'positions' })
      expect(engine.snapshot().nodes[1].position).toEqual({ x: 200, y: 0 })
      engine.destroy()
    }
  )
  it.each([
    'missing-position',
    'duplicate',
    'typed-id',
    'nan',
    'bounds',
    'position-artifact',
    'stale-provenance',
    'bad-route',
    'route-position',
    'bad-label'
  ] as const)(
    'validates %s before dependent execution and source application',
    async (kind) => {
      const engine = host(),
        next = vi.fn(router.run),
        labels = vi.fn(labeler.run)
      let positions: GraphLayout = positioner
      if (
        [
          'duplicate',
          'typed-id',
          'nan',
          'bounds',
          'position-artifact',
          'stale-provenance',
          'missing-position'
        ].includes(kind)
      )
        positions = {
          name: 'invalid',
          run: (s) => {
            const r = positioner.run(s) as LayoutResult
            return kind === 'duplicate'
              ? { ...r, positions: [...r.positions, ...r.positions] }
              : kind === 'typed-id'
                ? { ...r, positions: [{ ...r.positions[0], id: 1 }] }
                : kind === 'nan'
                  ? {
                      ...r,
                      positions: [
                        { ...r.positions[0], position: { x: NaN, y: 0 } }
                      ]
                    }
                  : kind === 'bounds'
                    ? {
                        ...r,
                        bounds: {
                          minX: 0,
                          minY: 0,
                          maxX: 1,
                          maxY: 1,
                          width: 99,
                          height: 1
                        }
                      }
                    : kind === 'position-artifact'
                      ? { ...r, edgeRoutes: { mode: 'clear' } }
                      : kind === 'stale-provenance'
                        ? {
                            ...r,
                            provenance: {
                              graphVersion: 999,
                              styleRevision: 0,
                              metricsRevision: 0
                            }
                          }
                        : { positions: [], bounds: null }
          }
        }
      if (kind === 'missing-position') {
        engine.store.updateNodePosition('c', null)
        engine.setLayoutGeometry(engine.createLayoutGeometry())
      }
      const baseline = engine.snapshot()
      const badRouter: GraphLayout = {
        ...router,
        run:
          kind === 'bad-route'
            ? (s) => ({
                positions: [],
                bounds: s.bounds,
                edgeRoutes: {
                  mode: 'replace',
                  items: [
                    {
                      id: 'ab',
                      key: 'ab',
                      kind: 'polyline',
                      points: [
                        { x: 0, y: 0 },
                        { x: 999, y: 0 }
                      ]
                    }
                  ]
                }
              })
            : kind === 'route-position'
              ? (s) => ({
                  positions: [{ id: 'a', key: 'a', position: { x: 9, y: 9 } }],
                  bounds: s.bounds,
                  edgeRoutes: { mode: 'clear' }
                })
              : next
      }
      const pipeline = createLayoutPipeline(
        options({
          positions: { layout: positions },
          routing: badRouter,
          labels: {
            ...labeler,
            run:
              kind === 'bad-label'
                ? (s) => ({
                    positions: [],
                    bounds: s.bounds,
                    labelPlacements: {
                      mode: 'replace',
                      items: [
                        {
                          id: 'unknown',
                          ownerType: 'node',
                          ownerId: 'a',
                          ownerKey: 'a',
                          center: { x: 0, y: 0 }
                        }
                      ]
                    }
                  })
                : labels
          }
        })
      )
      await expect(
        engine.startLayout(pipeline, {
          output: { edgeRoutes: 'required', labelPlacements: 'required' }
        }).finished
      ).rejects.toThrow()
      expect(engine.snapshot()).toEqual(baseline)
      if (!['bad-route', 'route-position', 'bad-label'].includes(kind))
        expect(next).not.toHaveBeenCalled()
      if (['bad-route', 'route-position'].includes(kind))
        expect(labels).not.toHaveBeenCalled()
      engine.destroy()
    }
  )
  it('rejects repair residual conflicts and work limits atomically', async () => {
    for (const repair of [{ maxPairChecks: 0 }, { maxIterations: 0 }]) {
      const engine = host(),
        before = engine.snapshot()
      const positions: GraphLayout = {
        name: 'overlap',
        run: (s) => ({
          positions: s.nodes.map((n) => ({
            id: n.id,
            key: n.key,
            position: { x: 0, y: 0 }
          })),
          bounds: null
        })
      }
      await expect(
        engine.startLayout(
          createLayoutPipeline({ positions: { layout: positions }, repair })
        ).finished
      ).rejects.toMatchObject({ stage: 'repair' })
      expect(engine.snapshot()).toEqual(before)
      engine.destroy()
    }
  })
  it('honors artifact ignores and keeps legacy single-layout use available', async () => {
    const engine = host(),
      routes = vi.fn(router.run),
      labels = vi.fn(labeler.run)
    const result = await createLayoutPipeline(
      options({
        routing: { ...router, run: routes },
        labels: { ...labeler, run: labels }
      })
    ).run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!,
      output: { edgeRoutes: 'ignore', labelPlacements: 'ignore' }
    })
    expect(result.edgeRoutes).toBeUndefined()
    expect(result.labelPlacements).toBeUndefined()
    expect(routes).not.toHaveBeenCalled()
    expect(labels).not.toHaveBeenCalled()
    await engine.startLayout(positioner).finished
    expect(engine.snapshot().nodes[1].position).toEqual({ x: 250, y: 30 })
    engine.destroy()
  })
  it('captures direct caller view and topology before await, and isolates later stages from earlier stage maps', async () => {
    const engine = host(),
      base = engine.snapshot()
    const view = { id: 'direct-view', version: 2 }
    const outgoing = new Map([['a', ['ab']]])
    const input = {
      ...base,
      view,
      adjacency: {
        outgoing,
        incoming: new Map([['b', ['ab']]]),
        incident: new Map([
          ['a', ['ab']],
          ['b', ['ab']]
        ])
      }
    }
    const geometry = {
      ...engine.getLayoutGeometry()!,
      provenance: {
        ...engine.getLayoutGeometry()!.provenance,
        view: { ...view }
      }
    }
    let release!: () => void, entered!: () => void
    const ready = new Promise<void>((r) => {
        entered = r
      }),
      wait = new Promise<void>((r) => {
        release = r
      })
    let captured: LayoutInput | undefined
    const layout: GraphLayout = {
      name: 'paused-positioner',
      async run(s) {
        captured = s
        entered()
        await wait
        return { positions: [], bounds: s.bounds }
      }
    }
    const observed: Array<{
      version: number | undefined
      outgoing: readonly string[] | undefined
    }> = []
    const routing: GraphLayout = {
      ...router,
      run(s, c) {
        expect('adjacency' in s).toBe(true)
        if (!('adjacency' in s)) throw new Error('adjacency missing')
        observed.push({
          version: s.view?.version,
          outgoing: s.adjacency.outgoing.get('a')
        })
        // A consumer casting away ReadonlyMap cannot alter the next stage.
        ;(s.adjacency.outgoing as Map<string, readonly string[]>).set('a', [])
        return router.run(s, c)
      }
    }
    const labels: GraphLayout = {
      ...labeler,
      run(s, c) {
        if (!('adjacency' in s)) throw new Error('adjacency missing')
        observed.push({
          version: s.view?.version,
          outgoing: s.adjacency.outgoing.get('a')
        })
        return labeler.run(s, c)
      }
    }
    const result = createLayoutPipeline(
      options({ positions: { layout }, routing, labels })
    ).run(input, { geometry })
    await ready
    view.version = 99
    outgoing.get('a')!.pop()
    outgoing.clear()
    expect(Object.isFrozen(captured!.view)).toBe(true)
    expect('adjacency' in captured!).toBe(true)
    if ('adjacency' in captured!) {
      expect(Object.isFrozen(captured.adjacency.outgoing.get('a'))).toBe(true)
      ;(captured.adjacency.outgoing as Map<string, readonly string[]>).set(
        'a',
        []
      )
      // The copied public Core convention remains structured-cloneable.
      expect(structuredClone(captured.adjacency).outgoing.get('a')).toEqual([])
    }
    release()
    const final = await result
    expect(observed).toEqual([
      { version: 2, outgoing: ['ab'] },
      { version: 2, outgoing: ['ab'] }
    ])
    expect(final.provenance!.view!.version).toBe(2)
    engine.destroy()
  })
  it('recomputes complete measured body and asymmetric padding bounds after a partial patch', async () => {
    const engine = host(),
      geometry = engine.getLayoutGeometry()!
    const measured = {
      ...geometry,
      nodes: geometry.nodes.map((n) => ({
        ...n,
        size: { width: 30, height: 20 },
        padding: { left: 11, right: 5, top: 7, bottom: 3 }
      }))
    }
    const result = await createLayoutPipeline({
      positions: { layout: positioner }
    }).run(engine.snapshot(), { geometry: measured })
    expect(result.bounds).toEqual({
      minX: -26,
      minY: -17,
      maxX: 420,
      maxY: 43,
      width: 446,
      height: 60
    })
    engine.setLayoutGeometry(measured)
    const applied = await engine.startLayout(
      createLayoutPipeline({ positions: { layout: positioner } }),
      { fitToView: true }
    ).finished
    expect(applied!.bounds).toEqual(result.bounds)
    engine.destroy()
  })
  it('preserves signed-zero hard pins exactly and isolates mutable direct input points', async () => {
    const engine = host(),
      input = {
        ...engine.snapshot(),
        nodes: engine
          .snapshot()
          .nodes.map((n) => ({
            ...n,
            position: { ...n.position!, x: n.key === 'a' ? -0 : n.position!.x }
          }))
      }
    const layout: GraphLayout = {
      name: 'signed-zero-change',
      run(s) {
        expect(Object.isFrozen(s.nodes[0].position)).toBe(true)
        return {
          positions: [{ id: 'a', key: 'a', position: { x: 0, y: 0 } }],
          bounds: null
        }
      }
    }
    await expect(
      createLayoutPipeline({
        positions: { layout, supportsConstraints: ['fixed'] },
        constraints: { fixedNodeKeys: ['a'] }
      }).run(input)
    ).rejects.toThrow('Fixed/controlled node moved')
    expect(Object.is(input.nodes[0].position.x, -0)).toBe(true)
    engine.destroy()
  })
})
