import { describe, expect, it, vi } from 'vitest'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult
} from '@graphspotlight/layouts'
import {
  createAccessorLaneLayout,
  createMeasuredLaneLayout,
  createAsyncMeasuredLaneLayout,
  type LaneLayoutOptions
} from '../examples/shared/custom-layouts.js'

interface Deployment {
  lane: string
  order: number
}
const options: LaneLayoutOptions<Deployment> = {
  lane: (node) => node.data!.lane,
  order: (node) => node.data!.order,
  rowGap: 20,
  laneGap: 50,
  fixedNodeKeys: ['ops']
}
function engineFor(layout?: GraphLayout<Deployment>) {
  const engine = createGraphEngine<Deployment>({
    graph: {
      nodes: [
        { id: 7, data: { lane: 'prod', order: 2 } },
        { id: '', data: { lane: 'prod', order: 1 } },
        {
          id: 'ops',
          data: { lane: 'stage', order: 0 },
          position: { x: -300, y: 500 }
        }
      ]
    },
    layout
  })
  engine.updateNodeMeasurements([
    { id: 7, width: 200, height: 40 },
    { id: '', width: 80, height: 100 },
    { id: 'ops', width: 20, height: 30 }
  ])
  engine.setLayoutGeometry(
    engine.createLayoutGeometry({
      padding: { top: 7, right: 5, bottom: 3, left: 11 }
    })
  )
  return engine
}
function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('public custom-layout author modules', () => {
  it('supports legacy one-argument layouts and typed optional views without any Engine import in author code', () => {
    const legacy: GraphLayout<Deployment> = {
      name: 'legacy',
      run(snapshot: GraphSnapshot<Deployment>) {
        return { positions: [], bounds: snapshot.bounds }
      }
    }
    const core = createGraphStore<Deployment>({ nodes: [] }).snapshot()
    expect(legacy.run(core)).toEqual({ positions: [], bounds: null })
    const visible: LayoutInput<Deployment> = {
      ...core,
      view: { id: 'visible', version: 1 }
    }
    expect(visible.view?.id).toBe('visible')
    const preset = createAccessorLaneLayout(options)
    const engine = engineFor()
    const before = JSON.stringify(engine.snapshot())
    const result = preset.run(engine.snapshot()) as LayoutResult
    expect(result.positions.map((node) => node.id)).toEqual(['', 7])
    expect(result.provenance).toBeUndefined()
    expect(JSON.stringify(engine.snapshot())).toBe(before)
    engine.destroy()
  })
  it('uses actual body dimensions, asymmetric padding and domain order with complete bounds over a retained pin', async () => {
    const layout = createMeasuredLaneLayout(options),
      engine = engineFor(layout)
    const source = engine.snapshot(),
      original = JSON.stringify(source),
      camera = engine.getViewport(),
      geometry = engine.getLayoutGeometry()!
    const result = layout.run(source, { geometry }) as LayoutResult
    expect(result.positions).toEqual([
      { id: '', key: '', position: { x: 51, y: 57 } },
      { id: 7, key: '7', position: { x: 111, y: 157 } }
    ])
    expect(result.bounds).toEqual({
      minX: -321,
      maxX: 216,
      minY: 0,
      maxY: 518,
      width: 537,
      height: 518
    })
    expect(result.provenance).toEqual(geometry.provenance)
    expect(Object.isFrozen(result.positions[0].position)).toBe(true)
    expect(JSON.stringify(source)).toBe(original)
    const writes = vi.spyOn(engine.store, 'updateNodePositions')
    await engine.runLayout()
    expect(writes).toHaveBeenCalledTimes(1)
    expect(engine.store.getNode('ops')!.position).toEqual({ x: -300, y: 500 })
    expect(engine.getViewport()).toBe(camera)
    expect(JSON.stringify(source)).toBe(original)
    engine.destroy()
  })
  it('keeps controlled coordinates, cloned pin options and stable normalized-key ties', () => {
    const fixed = ['ops'],
      controlled = ['7']
    const layout = createMeasuredLaneLayout({
      ...options,
      fixedNodeKeys: fixed,
      controlledNodeKeys: controlled
    })
    fixed.length = 0
    controlled.length = 0
    const engine = engineFor()
    engine.store.updateNodePosition(7, { x: 800, y: -400 })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const result = layout.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    }) as LayoutResult
    expect(result.positions.map((node) => node.id)).toEqual([''])
    expect(result.bounds!.maxX).toBe(900)
    engine.destroy()
    const graph = createGraphStore<Deployment>({
      nodes: [
        { id: 'z', data: { lane: '', order: 0 } },
        { id: '', data: { lane: '', order: 0 } }
      ]
    }).snapshot()
    const ties = createAccessorLaneLayout({
      ...options,
      fixedNodeKeys: []
    }).run(graph) as LayoutResult
    expect(ties.positions.map((node) => node.id)).toEqual(['', 'z'])
  })
  it('validates direct-call geometry owner/view/version and current Engine view input', async () => {
    const layout = createMeasuredLaneLayout(options),
      engine = engineFor(layout),
      geometry = engine.getLayoutGeometry()!,
      snapshot = engine.snapshot()
    expect(() => layout.run(snapshot)).toThrow('requires node geometry')
    expect(() =>
      layout.run(snapshot, {
        geometry: {
          ...geometry,
          provenance: {
            ...geometry.provenance,
            graphVersion: snapshot.version + 1
          }
        }
      })
    ).toThrow('another graph/view')
    expect(() =>
      layout.run(
        { ...snapshot, view: { id: 'changed', version: 1 } },
        { geometry }
      )
    ).toThrow('another graph/view')
    expect(() =>
      layout.run(snapshot, {
        geometry: {
          ...geometry,
          nodes: geometry.nodes.map((node, index) =>
            index ? node : { ...node, id: 'wrong' }
          )
        }
      })
    ).toThrow('unknown owner')
    engine.setViewFilters([
      { id: 'visible', kind: 'node-filter', predicate: () => true }
    ])
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const applied = await engine.runLayout()
    expect(applied!.result.provenance!.view).toEqual(engine.viewSnapshot().view)
    engine.destroy()
  })
  it('rejects bounded input, invalid accessors, missing pin positions and overflow before publishing a result', () => {
    const engine = engineFor(),
      snapshot = engine.snapshot(),
      geometry = engine.getLayoutGeometry()!
    expect(() =>
      createMeasuredLaneLayout({ ...options, maxNodes: 1 }).run(snapshot, {
        geometry
      })
    ).toThrow('node input budget')
    expect(() =>
      createAccessorLaneLayout({ ...options, order: () => NaN }).run(snapshot)
    ).toThrow('finite order')
    expect(() =>
      createAccessorLaneLayout({ ...options, fixedNodeKeys: ['7'] }).run(
        snapshot
      )
    ).toThrow('requires a position')
    expect(() =>
      createAccessorLaneLayout({ ...options, fixedNodeKeys: [''] }).run(
        snapshot
      )
    ).toThrow('requires a position')
    expect(() =>
      createMeasuredLaneLayout(options).run(snapshot, {
        geometry: { ...geometry, labels: Array(100001).fill(null) }
      })
    ).toThrow('coverage/input budget')
    expect(() =>
      createMeasuredLaneLayout({
        ...options,
        origin: { x: Number.MAX_VALUE, y: Number.MAX_VALUE },
        rowGap: Number.MAX_VALUE
      }).run(snapshot, { geometry })
    ).toThrow('remain finite')
    expect(() =>
      createAccessorLaneLayout({ ...options, maxNodes: 100001 })
    ).toThrow('100000')
    expect(() =>
      createAccessorLaneLayout({
        ...options,
        fixedNodeKeys: Array(100001).fill('')
      })
    ).toThrow('pin input budget')
    expect(engine.snapshot()).toStrictEqual(snapshot)
    engine.destroy()
  })
  it('returns an empty measured result with exact current provenance and no fabricated artifacts', async () => {
    const engine = createGraphEngine({ graph: { nodes: [] } }),
      geometry = engine.createLayoutGeometry()
    const result = await createAsyncMeasuredLaneLayout(
      { lane: () => '', order: () => 0 },
      async () => {}
    ).run(engine.snapshot(), { geometry })
    expect(result).toEqual({
      positions: [],
      bounds: null,
      provenance: geometry.provenance
    })
    engine.destroy()
  })
  it('arranges the current synthetic owner without moving its hidden source members', async () => {
    const author = createMeasuredLaneLayout<Deployment>({
      ...options,
      lane: (node) => node.data?.lane ?? 'group',
      order: (node) => node.data?.order ?? 0
    })
    const engine = engineFor(author),
      source = engine.snapshot()
    engine.setViewGroups({
      groups: [{ id: 'deployments', nodeIds: [7, ''] }],
      collapsedGroupIds: ['deployments']
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const group = engine.viewSnapshot().nodes.find((node) => node.id !== 'ops')!
    const applied = await engine.runLayout()
    expect(applied!.result.positions.map((node) => node.id)).toEqual([group.id])
    expect(engine.snapshot()).toStrictEqual(source)
    expect(
      engine.viewSnapshot().nodes.find((node) => node.id === group.id)!.position
    ).toEqual(applied!.result.positions[0].position)
    engine.destroy()
  })
})

describe('existing Engine conformance boundary', () => {
  const valid: LayoutResult = {
    positions: [{ id: 'a', key: 'a', position: { x: 5, y: 6 } }],
    bounds: { minX: 5, maxX: 5, minY: 6, maxY: 6, width: 0, height: 0 }
  }
  it.each([
    [
      'finite',
      {
        ...valid,
        positions: [{ ...valid.positions[0], position: { x: NaN, y: 0 } }]
      }
    ],
    [
      'duplicate',
      { ...valid, positions: [valid.positions[0], valid.positions[0]] }
    ],
    [
      'unknown',
      { ...valid, positions: [{ ...valid.positions[0], id: 'unknown' }] }
    ],
    ['inconsistent', { ...valid, bounds: { ...valid.bounds!, width: 99 } }],
    [
      'provenance',
      {
        ...valid,
        provenance: { graphVersion: 999, styleRevision: 0, metricsRevision: 0 }
      }
    ]
  ] as const)(
    'rejects %s results atomically using the real application validator',
    async (message, result) => {
      const engine = createGraphEngine({
        graph: { nodes: [{ id: 'a' }] },
        layout: { name: 'bad-author', run: () => result }
      })
      const snapshot = engine.snapshot(),
        viewport = engine.getViewport()
      await expect(engine.runLayout({ fitToView: true })).rejects.toThrow(
        message
      )
      expect(engine.snapshot()).toStrictEqual(snapshot)
      expect(engine.getViewport()).toBe(viewport)
      engine.destroy()
    }
  )
  it('requires the exact numeric ID representation and rejects unsupported requested stages before author work', async () => {
    const author = vi.fn(() => ({
      positions: [{ id: '7', key: '7', position: { x: 0, y: 0 } }],
      bounds: null
    }))
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 7 }] },
      layout: { name: 'wrong-representation', run: author }
    })
    await expect(engine.runLayout()).rejects.toThrow('unknown node')
    expect(author).toHaveBeenCalledTimes(1)
    await expect(
      engine.runLayout({ output: { edgeRoutes: 'required' } })
    ).rejects.toThrow('required edge routes')
    expect(author).toHaveBeenCalledTimes(1)
    engine.destroy()
  })
})

describe('real cooperative async author work and app-owned cancellation', () => {
  it('matches measured sync output and allows independent concurrent runs on the same author instance', async () => {
    const engine = engineFor(),
      snapshot = engine.snapshot(),
      context = { geometry: engine.getLayoutGeometry()! },
      before = JSON.stringify(snapshot)
    const yielding = vi.fn(() => Promise.resolve())
    const author = createAsyncMeasuredLaneLayout(options, yielding)
    const expected = createMeasuredLaneLayout(options).run(snapshot, context)
    const results = await Promise.all([
      author.run(snapshot, context),
      author.run(snapshot, context)
    ])
    expect(results).toEqual([expected, expected])
    expect(yielding).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(engine.snapshot())).toBe(before)
    engine.destroy()
  })
  it.each(['source', 'view', 'geometry'] as const)(
    'rejects held work after %s changes and does not apply a late patch',
    async (change) => {
      const gate = deferred(),
        yielding = vi.fn(() => gate.promise),
        author = createAsyncMeasuredLaneLayout(options, yielding)
      let work!: Promise<LayoutResult>, signal!: AbortSignal
      const engine = engineFor({
        ...author,
        run(snapshot, context) {
          signal = context!.signal!
          return (work = Promise.resolve(author.run(snapshot, context)))
        }
      })
      const before = engine.snapshot().nodes.map((node) => node.position)
      const running = engine.runLayout().then(
        () => null,
        (error: unknown) => error
      )
      expect(yielding).toHaveBeenCalledTimes(1)
      expect(signal.aborted).toBe(false)
      if (change === 'source') engine.store.addNode({ id: 'later' })
      if (change === 'view')
        engine.setViewFilters([
          { id: 'same-nodes', kind: 'node-filter', predicate: () => true }
        ])
      if (change === 'geometry')
        engine.setLayoutGeometry(
          engine.createLayoutGeometry({ metricsRevision: 'new' })
        )
      expect(await running).toBeInstanceOf(Error)
      expect(signal.aborted).toBe(true)
      gate.resolve()
      await expect(work).rejects.toThrow('aborted')
      expect(
        engine
          .snapshot()
          .nodes.slice(0, 3)
          .map((node) => node.position)
      ).toEqual(before)
      engine.destroy()
    }
  )
  it('applies a newer successful run once while an older, genuinely pending run loses ownership', async () => {
    const gate = deferred()
    let calls = 0,
      firstWork!: Promise<LayoutResult>
    const author = createAsyncMeasuredLaneLayout(options, () =>
      ++calls === 1 ? gate.promise : Promise.resolve()
    )
    const engine = engineFor({
      ...author,
      run(snapshot, context) {
        const next = Promise.resolve(author.run(snapshot, context))
        if (!firstWork) firstWork = next
        return next
      }
    })
    const apply = vi.spyOn(engine, 'applyLayoutResult')
    const first = engine.runLayout().then(
      () => null,
      (error: unknown) => error
    )
    expect(calls).toBe(1)
    const newer = await engine.runLayout()
    expect(newer!.appliedNodeCount).toBe(2)
    expect(apply).toHaveBeenCalledTimes(1)
    expect(await first).toBeInstanceOf(Error)
    const accepted = engine.snapshot()
    gate.resolve()
    await expect(firstWork).rejects.toThrow('aborted')
    expect(engine.snapshot()).toStrictEqual(accepted)
    engine.destroy()
  })
  it('allows an explicit app signal to retire old pin configuration without inventing an Engine pin policy', async () => {
    const gate = deferred(),
      signal = new AbortController(),
      lane = vi.fn(options.lane)
    const engine = engineFor(),
      snapshot = engine.snapshot(),
      geometry = engine.getLayoutGeometry()!
    const author = createAsyncMeasuredLaneLayout(
      { ...options, lane },
      () => gate.promise
    )
    const work = Promise.resolve(
      author.run(snapshot, { geometry, signal: signal.signal })
    )
    expect(lane).toHaveBeenCalledTimes(1)
    signal.abort()
    gate.resolve()
    await expect(work).rejects.toThrow('aborted')
    expect(lane).toHaveBeenCalledTimes(1)
    expect(engine.snapshot()).toStrictEqual(snapshot)
    const current = createMeasuredLaneLayout({
      ...options,
      fixedNodeKeys: ['ops'],
      controlledNodeKeys: []
    }).run(snapshot, { geometry }) as LayoutResult
    expect(current.positions).toHaveLength(2)
    engine.destroy()
  })
})
