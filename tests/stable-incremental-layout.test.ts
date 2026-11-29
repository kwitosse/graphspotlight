import { describe, expect, it } from 'vitest'
import { createGraphStore, type Point } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createIncrementalLayout,
  createStableIncrementalLayout,
  StableIncrementalFailure,
  type LayoutInput,
  type StableIncrementalLayoutOptions
} from '@graphspotlight/layouts'

const fixture = () =>
  createGraphStore({
    nodes: [
      { id: 'pin', position: { x: -0, y: 30 } },
      { id: 'controlled', position: { x: 40, y: 260 } },
      { id: 'move', position: { x: 360, y: 80 } }
    ],
    edges: [
      { id: 'pm', source: 'pin', target: 'move' },
      { id: 'cm', source: 'controlled', target: 'move' }
    ]
  }).snapshot()
const opts = {
  iterations: 16,
  movableNodeKeys: ['pin', 'controlled', 'move'],
  fixedNodeKeys: ['pin'],
  controlledNodeKeys: ['controlled']
} as const
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const positions = (snapshot: LayoutInput) =>
  snapshot.nodes.map((n) => ({
    id: n.id,
    key: n.key,
    position: { ...n.position! }
  }))
const box = (minX: number, minY: number, maxX: number, maxY: number) => ({
  minX,
  minY,
  maxX,
  maxY,
  width: maxX - minX,
  height: maxY - minY
})

describe('opt-in stable incremental profile', () => {
  it('reports zero ticks when all input nodes are protected', async () => {
    const layout = createStableIncrementalLayout({ iterations: 48 })
    const source = createGraphStore({
      nodes: [{ id: 'protected', position: { x: 1, y: 2 } }]
    }).snapshot()
    await expect(layout.run(source)).resolves.toMatchObject({ positions: [] })
    expect(layout.getReport()).toMatchObject({
      status: 'completed',
      movableCount: 0,
      iterationsCompleted: 0,
      iterationBudget: 48,
      budgetEnded: false
    })
  })
  it('uses useful soft relaxation while retaining authoritative pins and the coordinate frame', async () => {
    const source = fixture(),
      engine = createGraphEngine({
        store: createGraphStore({
          nodes: source.nodes.map((n) => ({ id: n.id, position: n.position! })),
          edges: [
            { source: 'pin', target: 'move' },
            { source: 'controlled', target: 'move' }
          ]
        })
      })
    const layout = createStableIncrementalLayout({
      ...opts,
      maxDisplacement: 35
    })
    const before = engine.snapshot(),
      result = await layout.run(source)
    engine.applyLayoutResult(result)
    expect(result.positions.map((n) => n.id)).toEqual(['move'])
    const old = source.nodes.find((n) => n.id === 'move')!.position!,
      moved = result.positions[0].position
    expect(distance(old, moved)).toBeGreaterThan(10)
    expect(distance(old, moved)).toBeLessThanOrEqual(35)
    expect(distance(moved, source.nodes[0].position!)).toBeLessThan(
      distance(old, source.nodes[0].position!)
    )
    expect(Object.is(engine.store.getNode('pin')!.position!.x, -0)).toBe(true)
    expect(engine.store.getNode('controlled')!.position).toEqual(
      before.nodes[1].position
    )
    expect(source.nodes.find((n) => n.id === 'move')!.position).toEqual(old)
    expect(layout.getReport()).toMatchObject({
      status: 'completed',
      baselineScope: 'job',
      movableCount: 1,
      positionedMovableCount: 1,
      iterationBudget: 16,
      iterationsCompleted: 16,
      budgetEnded: true,
      verificationChecks: 3,
      regionGeometry: 'fallback',
      displacement: { checked: 1, violations: 1, complete: true }
    })
    expect(layout.getReport().displacement!.max).toBeLessThanOrEqual(35)
    expect(Object.isFrozen(layout.getReport().displacement)).toBe(true)
    engine.destroy()
  })
  it.each(['x', 'y', 'none'] as const)(
    'verifies exact %s axes and radial drift together',
    async (allowedAxes) => {
      const source = fixture(),
        layout = createStableIncrementalLayout({
          ...opts,
          allowedAxes,
          maxDisplacement: 7
        })
      const result = await layout.run(source),
        anchor = source.nodes[2].position!,
        point = result.positions[0].position
      if (allowedAxes !== 'x') expect(Object.is(point.x, anchor.x)).toBe(true)
      if (allowedAxes !== 'y') expect(Object.is(point.y, anchor.y)).toBe(true)
      expect(distance(point, anchor)).toBeLessThanOrEqual(7)
    }
  )
  it('keeps zero drift including signed-zero anchors exact', async () => {
    const source = createGraphStore({
      nodes: [
        { id: 'a', position: { x: -0, y: -0 } },
        { id: 'b', position: { x: 100, y: 50 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    }).snapshot()
    const result = await createStableIncrementalLayout({
      iterations: 8,
      movableNodeKeys: ['a'],
      maxDisplacement: 0
    }).run(source)
    expect(Object.is(result.positions[0].position.x, -0)).toBe(true)
    expect(Object.is(result.positions[0].position.y, -0)).toBe(true)
  })
  it('does not represent a soft force as a drift guarantee or change legacy defaults', async () => {
    const source = fixture()
    const weak = await createStableIncrementalLayout({
      ...opts,
      stabilityStrength: 0
    }).run(source)
    const strong = await createStableIncrementalLayout({
      ...opts,
      stabilityStrength: 1
    }).run(source)
    const anchor = source.nodes[2].position!
    expect(distance(strong.positions[0].position, anchor)).toBeGreaterThan(0)
    expect(distance(strong.positions[0].position, anchor)).toBeLessThan(
      distance(weak.positions[0].position, anchor)
    )
    const legacy = await createIncrementalLayout({
      ...opts,
      stabilityStrength: 0
    }).run(source)
    expect(
      await createIncrementalLayout({ ...opts, stabilityStrength: 0 }).run(
        source
      )
    ).toEqual(legacy)
    expect(legacy.positions[0].position).not.toEqual(weak.positions[0].position)
  })
  it('rejects a projected region miss before any engine position commit', async () => {
    const source = fixture(),
      baseline = positions(source).map((n) =>
        n.id === 'move' ? { ...n, position: { x: 600, y: 80 } } : n
      )
    const layout = createStableIncrementalLayout({
      ...opts,
      baseline: { positions: baseline },
      maxDisplacement: 1,
      regions: [{ nodeKeys: ['move'], bounds: box(280, 0, 420, 180) }]
    })
    const engine = createGraphEngine({
      store: createGraphStore({
        nodes: source.nodes.map((n) => ({ id: n.id, position: n.position! })),
        edges: [{ source: 'pin', target: 'move' }]
      })
    })
    const before = engine.snapshot()
    await expect(engine.startLayout(layout).finished).rejects.toMatchObject({
      report: {
        status: 'conflict',
        reason: 'candidate-region-intersection-unresolved',
        budgetEnded: true
      }
    })
    expect(engine.snapshot()).toEqual(before)
    engine.destroy()
  })
  it('checks asymmetric measured bodies and preserves consumed provenance', async () => {
    const source = createGraphStore({
      nodes: [{ id: 'a', position: { x: 50, y: 50 } }]
    }).snapshot()
    const geometry = {
      units: 'world' as const,
      provenance: {
        graphVersion: source.version,
        styleRevision: 2,
        metricsRevision: 3
      },
      nodes: [
        {
          id: 'a',
          key: 'a',
          size: { width: 20, height: 10 },
          padding: { left: 30, right: 1, top: 3, bottom: 4 }
        }
      ],
      labels: []
    }
    const layout = createStableIncrementalLayout({
      iterations: 8,
      movableNodeKeys: ['a'],
      allowedAxes: 'none',
      regions: [{ nodeKeys: ['a'], bounds: box(10, 0, 100, 100) }]
    })
    expect((await layout.run(source, { geometry })).provenance).toEqual(
      geometry.provenance
    )
    expect(layout.getReport().regionGeometry).toBe('measured')
    const conflict = createStableIncrementalLayout({
      iterations: 8,
      movableNodeKeys: ['a'],
      allowedAxes: 'none',
      regions: [{ nodeKeys: ['a'], bounds: box(20, 0, 100, 100) }]
    })
    await expect(conflict.run(source, { geometry })).rejects.toBeInstanceOf(
      StableIncrementalFailure
    )
  })
  it('counts new nodes separately from guaranteed positioned displacement', async () => {
    const source = createGraphStore({
      nodes: [{ id: 'anchor', position: { x: 0, y: 0 } }, { id: 'new' }],
      edges: [{ source: 'anchor', target: 'new' }]
    }).snapshot()
    const layout = createStableIncrementalLayout({
      iterations: 8,
      maxDisplacement: 0,
      allowedAxes: 'none'
    })
    expect((await layout.run(source)).positions[0].position).not.toEqual({
      x: 0,
      y: 0
    })
    expect(layout.getReport()).toMatchObject({
      movableCount: 1,
      positionedMovableCount: 0,
      newlyPositionedCount: 1,
      displacement: { max: 0, median: 0, checked: 0 }
    })
  })
  it('copies retained baselines/options and rejects missing/foreign identities and view stamps', async () => {
    const source = fixture(),
      baseline = positions(source),
      keys = ['move']
    const layout = createStableIncrementalLayout({
      iterations: 8,
      movableNodeKeys: keys,
      baseline: { positions: baseline },
      maxDisplacement: 4
    })
    baseline[2].position.x = 999
    keys.push('pin')
    const result = await layout.run(fixture())
    expect(result.positions).toHaveLength(1)
    expect(
      distance(result.positions[0].position, fixture().nodes[2].position!)
    ).toBeLessThanOrEqual(4)
    await expect(
      createStableIncrementalLayout({
        ...opts,
        baseline: { positions: [] }
      }).run(source)
    ).rejects.toMatchObject({ report: { reason: 'missing-baseline' } })
    await expect(
      createStableIncrementalLayout({
        ...opts,
        baseline: {
          positions: [{ id: 'other', key: 'move', position: { x: 0, y: 0 } }]
        }
      }).run(source)
    ).rejects.toMatchObject({ report: { reason: 'baseline-identity' } })
    await expect(
      createStableIncrementalLayout({
        ...opts,
        baseline: {
          positions: positions(source),
          view: { id: 'foreign', version: 1 }
        }
      }).run(source)
    ).rejects.toMatchObject({ report: { reason: 'baseline-view' } })
  })
  it('rejects oversized inputs before inspecting their nodes, bounds movable work and validates options', async () => {
    const source = fixture(),
      layout = createStableIncrementalLayout({ limits: { nodes: 1 } })
    const uninspected = new Proxy(source.nodes, {
      get(target, key, receiver) {
        if (key === '0') throw Error('inspected')
        return Reflect.get(target, key, receiver)
      }
    })
    await expect(
      layout.run({ ...source, nodes: uninspected })
    ).rejects.toMatchObject({
      report: {
        status: 'limited',
        reason: 'input-capacity',
        iterationsCompleted: null,
        budgetEnded: false
      }
    })
    await expect(
      createStableIncrementalLayout({
        ...opts,
        limits: { movableNodes: 0 }
      }).run(source)
    ).rejects.toMatchObject({ report: { reason: 'movable-capacity' } })
    for (const options of [
      { iterations: 257 },
      { maxDisplacement: Infinity },
      { maxDisplacement: -1 },
      { limits: { nodes: 2001 } },
      { allowedAxes: 'z' },
      {
        baseline: {
          positions: [{ id: 'a', key: 'a', position: { x: NaN, y: 0 } }]
        }
      }
    ])
      expect(() =>
        createStableIncrementalLayout(options as StableIncrementalLayoutOptions)
      ).toThrow()
  })
  it('reports fixed/controlled missing coordinates as a conflict and rejects stale measured geometry', async () => {
    const source = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const layout = createStableIncrementalLayout({
      iterations: 8,
      controlledNodeKeys: ['a']
    })
    await expect(layout.run(source)).rejects.toMatchObject({
      report: {
        status: 'conflict',
        reason: 'solver-constraint-conflict',
        budgetEnded: false
      }
    })
    const measured = createStableIncrementalLayout({ iterations: 8 })
    await expect(
      measured.run(source, {
        geometry: {
          units: 'world',
          provenance: {
            graphVersion: source.version + 1,
            styleRevision: 0,
            metricsRevision: 0
          },
          nodes: [
            {
              id: 'a',
              key: 'a',
              size: { width: 20, height: 20 },
              padding: { left: 0, right: 0, top: 0, bottom: 0 }
            }
          ],
          labels: []
        }
      })
    ).rejects.toThrow(/version/)
    expect(measured.getReport().status).toBe('error')
  })
  it('distinguishes partial measurements from complete measured-body verification', async () => {
    const source = fixture(),
      layout = createStableIncrementalLayout({ ...opts, iterations: 8 })
    await layout.run(source, {
      geometry: {
        units: 'world',
        provenance: {
          graphVersion: source.version,
          styleRevision: 0,
          metricsRevision: 0
        },
        nodes: [],
        labels: []
      }
    })
    expect(layout.getReport().regionGeometry).toBe('fallback')
  })
  it('cancels, aborts and supersedes owned work with truthful incomplete budget diagnostics', async () => {
    const layout = createStableIncrementalLayout({ ...opts, iterations: 64 })
    const old = layout.run(fixture()),
      failed = expect(old).rejects.toMatchObject({
        report: {
          status: 'cancelled',
          iterationsCompleted: null,
          budgetEnded: false
        }
      })
    layout.cancel()
    await failed
    expect(layout.getReport().status).toBe('cancelled')
    const first = layout.run(fixture()),
      rejected = expect(first).rejects.toBeInstanceOf(StableIncrementalFailure)
    const second = layout.run(fixture())
    await rejected
    await second
    expect(layout.getReport().status).toBe('completed')
    const controller = new AbortController(),
      aborted = layout.run(fixture(), { signal: controller.signal }),
      stopped = expect(aborted).rejects.toMatchObject({
        report: { status: 'cancelled' }
      })
    controller.abort()
    await stopped
    layout.dispose()
    await expect(layout.run(fixture())).rejects.toThrow(/disposed/)
  })

  it('allows explicit observable pin replacement to defeat an in-flight scoped profile job', async () => {
    const source = fixture(),
      engine = createGraphEngine({
        graph: {
          nodes: source.nodes.map((n) => ({ id: n.id, position: n.position! })),
          edges: [{ source: 'pin', target: 'move' }]
        }
      })
    const oldLayout = createStableIncrementalLayout({
        ...opts,
        iterations: 64
      }),
      oldJob = engine.startLayout(oldLayout),
      oldFailed = expect(oldJob.finished).rejects.toThrow()
    // Pin owners must cancel the old scoped handle, then request with the updated constraints.
    oldJob.cancel()
    const pinned = createStableIncrementalLayout({
      ...opts,
      fixedNodeKeys: ['pin', 'move'],
      iterations: 8
    })
    await engine.startLayout(pinned).finished
    await oldFailed
    expect(engine.store.getNode('move')!.position).toEqual(
      source.nodes[2].position
    )
    expect(pinned.getReport()).toMatchObject({
      movableCount: 0,
      displacement: { checked: 0, violations: 0 }
    })
    oldLayout.dispose()
    pinned.dispose()
    engine.destroy()
  })
  it.each(['drag-no-move', 'controlled-position', 'newer-manual'] as const)(
    'lets actual Engine %s ownership defeat pending profile work',
    async (kind) => {
      const source = fixture(),
        engine = createGraphEngine({
          graph: {
            nodes: source.nodes.map((n) => ({
              id: n.id,
              position: n.position!
            })),
            edges: [{ source: 'pin', target: 'move' }]
          }
        })
      const layout = createStableIncrementalLayout({
          ...opts,
          iterations: 64,
          maxDisplacement: 5
        }),
        before = engine.snapshot()
      const job = engine.startLayout(layout, { fitToView: false }),
        failed = expect(job.finished).rejects.toThrow()
      if (kind === 'drag-no-move')
        engine.setInteractionState({
          ...engine.getInteractionState(),
          draggingNodeId: 'move'
        })
      if (kind === 'controlled-position')
        engine.store.updateNodePosition('move', { x: 777, y: 222 })
      if (kind === 'newer-manual')
        engine.applyLayoutResult({ positions: [], bounds: null })
      await failed
      expect(engine.store.getNode('move')!.position).toEqual(
        kind === 'controlled-position'
          ? { x: 777, y: 222 }
          : before.nodes[2].position
      )
      engine.destroy()
    }
  )
})
