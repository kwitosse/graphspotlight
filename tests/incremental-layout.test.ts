import { describe, expect, it, vi } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine, groupViewNodeId } from '@graphspotlight/engine'
import {
  createIncrementalLayout,
  createWorkerLayout,
  type LayoutResult
} from '@graphspotlight/layouts'

const graph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 120, y: 0 } },
    { id: 'c' }
  ],
  edges: [{ id: 'ac', source: 'a', target: 'c' }]
}
const snapshot = () => createGraphStore(graph).snapshot()

describe('incremental layout', () => {
  it('retains stronger soft positional stability without treating it as a hard pin', async () => {
    const source = createGraphStore({
      nodes: [
        { id: 'anchor', position: { x: 0, y: 0 } },
        { id: 'move', position: { x: 300, y: 0 } }
      ],
      edges: [{ source: 'anchor', target: 'move' }]
    }).snapshot()
    const weak = await createIncrementalLayout({
      movableNodeKeys: ['move'],
      iterations: 40,
      stabilityStrength: 0
    }).run(source)
    const strong = await createIncrementalLayout({
      movableNodeKeys: ['move'],
      iterations: 40,
      stabilityStrength: 1
    }).run(source)
    const weakDistance = Math.abs(weak.positions[0].position.x - 300)
    const strongDistance = Math.abs(strong.positions[0].position.x - 300)
    expect(strongDistance).toBeLessThan(weakDistance)
    expect(strongDistance).toBeGreaterThan(0)
  })
  it('moves only new nodes near anchored neighbors without mutating source', async () => {
    const source = snapshot(),
      before = structuredClone(source)
    const result = await createIncrementalLayout({ iterations: 16 }).run(source)
    expect(result.positions.map((p) => p.id)).toEqual(['c'])
    expect(
      Math.hypot(result.positions[0].position.x, result.positions[0].position.y)
    ).toBeLessThan(120)
    expect(source).toEqual(before)
    expect(Object.isFrozen(result.positions[0].position)).toBe(true)
    expect(result.bounds!.maxX).toBeGreaterThanOrEqual(120)
  })
  it('releases explicit nodes while fixed and controlled coordinates remain exact', async () => {
    const source = createGraphStore({
      ...graph,
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 500, y: 0 } },
        { id: 'c', position: { x: 1000, y: 0 } }
      ],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' }
      ]
    }).snapshot()
    const result = await createIncrementalLayout({
      iterations: 16,
      movableNodeKeys: ['a', 'b', 'c'],
      fixedNodeKeys: ['a'],
      controlledNodeKeys: ['c']
    }).run(source)
    expect(result.positions.map((p) => p.id)).toEqual(['b'])
    const engine = createGraphEngine({
      store: createGraphStore({
        ...graph,
        nodes: source.nodes.map((n) => ({ id: n.id, position: n.position! }))
      })
    })
    engine.applyLayoutResult(result)
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    expect(engine.store.getNode('c')?.position).toEqual({ x: 1000, y: 0 })
  })
  it.each(['complete', 'abort'] as const)(
    'retains one cancellable yield for a fully fixed graph on %s',
    async (outcome) => {
      const originalSchedule = globalThis.setTimeout
      const originalClear = globalThis.clearTimeout
      const chunks: Array<ReturnType<typeof setTimeout>> = []
      const pending = new Map<ReturnType<typeof setTimeout>, () => void>()
      vi.stubGlobal('setTimeout', (callback: () => void, delay?: number) => {
        if (delay !== 0) return originalSchedule(callback, delay)
        const handle = {} as ReturnType<typeof setTimeout>
        chunks.push(handle)
        pending.set(handle, callback)
        return handle
      })
      vi.stubGlobal('clearTimeout', (handle: ReturnType<typeof setTimeout>) => {
        if (!pending.delete(handle)) originalClear(handle)
      })
      const layout = createIncrementalLayout({ iterations: 80 })
      try {
        const source = createGraphStore({
          nodes: graph.nodes.slice(0, 2),
          edges: [{ source: 'a', target: 'b' }]
        }).snapshot()
        const controller = new AbortController()
        const work = layout.run(source, { signal: controller.signal })
        let settled = false
        void work.then(
          () => {
            settled = true
          },
          () => {
            settled = true
          }
        )
        await Promise.resolve()
        expect(settled).toBe(false)
        expect(chunks).toHaveLength(1)
        const pendingChunk = chunks[0]
        expect(pending.has(pendingChunk)).toBe(true)

        if (outcome === 'abort') {
          const failedWork = expect(work).rejects.toThrow(
            /cancelled or superseded/
          )
          controller.abort()
          await failedWork
        } else {
          pending.get(pendingChunk)!()
          await expect(work).resolves.toEqual({
            positions: [],
            bounds: {
              minX: -14,
              minY: -14,
              maxX: 134,
              maxY: 14,
              width: 148,
              height: 28
            }
          })
        }
        expect(pending.has(pendingChunk)).toBe(false)
        expect(chunks).toHaveLength(1)
      } finally {
        layout.dispose()
        vi.unstubAllGlobals()
      }
    }
  )
  it('uses deterministic seeds for disconnected/coincident nodes and neighbor chains', async () => {
    const source = createGraphStore({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 0, y: 0 } },
        { id: 'c' },
        { id: 'd' },
        { id: 'isolate' }
      ],
      edges: [
        { source: 'a', target: 'c' },
        { source: 'c', target: 'd' }
      ]
    }).snapshot()
    const options = {
      iterations: 8,
      movableNodeKeys: ['a', 'b', 'c', 'd', 'isolate']
    }
    const first = await createIncrementalLayout(options).run(source)
    expect(await createIncrementalLayout(options).run(source)).toEqual(first)
    expect(
      first.positions.every(
        (p) => Number.isFinite(p.position.x) && Number.isFinite(p.position.y)
      )
    ).toBe(true)
  })
  it('keeps movable nodes within intersecting measured regions and rejects infeasible constraints', async () => {
    const source = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const region = {
      nodeKeys: ['a'],
      bounds: {
        minX: 0,
        minY: 0,
        maxX: 100,
        maxY: 100,
        width: 100,
        height: 100
      }
    }
    const context = {
      geometry: {
        units: 'world' as const,
        provenance: {
          graphVersion: source.version,
          styleRevision: 0,
          metricsRevision: 0
        },
        nodes: [
          {
            id: 'a',
            key: 'a',
            size: { width: 40, height: 20 },
            padding: { left: 5, right: 5, top: 5, bottom: 5 }
          }
        ],
        labels: []
      }
    }
    const result = await createIncrementalLayout({
      iterations: 8,
      regions: [
        region,
        {
          ...region,
          bounds: {
            minX: 0,
            minY: 0,
            maxX: 80,
            maxY: 80,
            width: 80,
            height: 80
          }
        }
      ]
    }).run(source, context)
    expect(result.positions[0].position.x).toBeGreaterThanOrEqual(25)
    expect(result.positions[0].position.x).toBeLessThanOrEqual(55)
    expect(result.positions[0].position.y).toBeGreaterThanOrEqual(15)
    expect(result.provenance).toEqual(context.geometry.provenance)
    await expect(
      createIncrementalLayout().run(source, {
        geometry: {
          ...context.geometry,
          provenance: {
            ...context.geometry.provenance,
            graphVersion: source.version + 1
          }
        }
      })
    ).rejects.toThrow(/version/)
    await expect(
      createIncrementalLayout().run(source, {
        geometry: {
          ...context.geometry,
          provenance: {
            ...context.geometry.provenance,
            view: { id: 'other', version: 1 }
          }
        }
      })
    ).rejects.toThrow(/view/)
    await expect(
      createIncrementalLayout({
        regions: [
          {
            ...region,
            bounds: {
              minX: 0,
              minY: 0,
              maxX: 10,
              maxY: 10,
              width: 10,
              height: 10
            }
          }
        ]
      }).run(source, context)
    ).rejects.toThrow(/cannot contain/)
  })
  it('rejects fixed missing positions, invalid options and fixed-region conflicts', async () => {
    await expect(
      createIncrementalLayout({ fixedNodeKeys: ['c'] }).run(snapshot())
    ).rejects.toThrow(/requires/)
    await expect(
      createIncrementalLayout({
        regions: [
          {
            nodeKeys: ['b'],
            bounds: {
              minX: 0,
              minY: 0,
              maxX: 50,
              maxY: 50,
              width: 50,
              height: 50
            }
          }
        ]
      }).run(snapshot())
    ).rejects.toThrow(/outside/)
    expect(() => createIncrementalLayout({ iterations: Infinity })).toThrow()
    expect(() => createIncrementalLayout({ stabilityStrength: 2 })).toThrow()
    expect(() => createIncrementalLayout({ collisionRadius: -1 })).toThrow()
  })
  it('cancels, supersedes and disposes without publishing partial positions', async () => {
    const layout = createIncrementalLayout({ iterations: 40 })
    const cancelled = layout.run(snapshot())
    layout.cancel()
    await expect(cancelled).rejects.toThrow(/cancelled/)
    const old = layout.run(snapshot())
    layout.setOptions({ iterations: 8 })
    const newer = layout.run(snapshot())
    await expect(old).rejects.toThrow(/superseded/)
    expect((await newer).positions).toHaveLength(1)
    const disposed = layout.run(snapshot())
    layout.dispose()
    await expect(disposed).rejects.toThrow(/cancelled/)
    await expect(layout.run(snapshot())).rejects.toThrow(/disposed/)
  })
  it.each(['cancel', 'source', 'view', 'supersession', 'destroy'] as const)(
    'stops the actual pending solver on engine %s without advancing a timer',
    async (change) => {
      const originalSchedule = globalThis.setTimeout
      const originalClear = globalThis.clearTimeout
      const chunks: Array<ReturnType<typeof setTimeout>> = []
      const pending = new Map<ReturnType<typeof setTimeout>, () => void>()
      vi.stubGlobal('setTimeout', (callback: () => void, delay?: number) => {
        if (delay !== 0) return originalSchedule(callback, delay)
        const handle = {} as ReturnType<typeof setTimeout>
        chunks.push(handle)
        pending.set(handle, callback)
        return handle
      })
      vi.stubGlobal('clearTimeout', (handle: ReturnType<typeof setTimeout>) => {
        if (!pending.delete(handle)) originalClear(handle)
      })
      const engine = createGraphEngine({ graph })
      try {
        const layout = createIncrementalLayout({ iterations: 80 })
        const solver = vi.spyOn(layout, 'run')
        const job = engine.startLayout(layout)
        const work = solver.mock.results[0].value as Promise<LayoutResult>
        const failedJob = expect(job.finished).rejects.toThrow()
        const failedWork = expect(work).rejects.toThrow(
          /cancelled or superseded/
        )
        expect(chunks).toHaveLength(1)
        pending.get(chunks[0])!()
        await Promise.resolve()
        expect(chunks).toHaveLength(2)
        const pendingChunk = chunks[1]
        expect(pending.has(pendingChunk)).toBe(true)

        if (change === 'cancel') job.cancel()
        if (change === 'source')
          engine.store.updateNodePosition('a', { x: 7, y: 8 })
        if (change === 'view')
          engine.setViewFilters([
            { id: 'hide', kind: 'node-filter', predicate: (n) => n.id !== 'c' }
          ])
        if (change === 'supersession')
          await engine.startLayout({
            name: 'empty',
            run: () => ({ positions: [], bounds: null })
          }).finished
        if (change === 'destroy') engine.destroy()

        await Promise.all([failedJob, failedWork])
        expect(pending.has(pendingChunk)).toBe(false)
        expect(chunks).toHaveLength(2)
        expect(engine.store.getNode('c')?.position).toBeNull()
        expect(engine.store.getNode('a')?.position).toEqual(
          change === 'source' ? { x: 7, y: 8 } : { x: 0, y: 0 }
        )
      } finally {
        engine.destroy()
        vi.unstubAllGlobals()
      }
    }
  )
  it('copies key/region configuration and ignores keys hidden by a filter', async () => {
    const keys = ['c'],
      options = { iterations: 8, movableNodeKeys: keys }
    const layout = createIncrementalLayout(options)
    keys.push('a')
    expect((await layout.run(snapshot())).positions.map((p) => p.id)).toEqual([
      'c'
    ])
    const engine = createGraphEngine({
      graph,
      layout,
      viewFilters: [
        { id: 'hide', kind: 'node-filter', predicate: (n) => n.id !== 'c' }
      ]
    })
    expect((await engine.runLayout())?.appliedNodeCount).toBe(0)
  })
  it('preserves group source coordinates on collapse and releases expanded members explicitly', async () => {
    const layout = createIncrementalLayout({ iterations: 8 })
    const groups = [{ id: 'team', nodeIds: ['a', 'b'] }]
    const engine = createGraphEngine({
      graph: {
        ...graph,
        edges: [...graph.edges, { id: 'ab', source: 'a', target: 'b' }]
      },
      layout,
      viewGroups: { groups, collapsedGroupIds: ['team'] }
    })
    const before = engine
      .snapshot()
      .nodes.slice(0, 2)
      .map((n) => n.position)
    layout.setOptions({
      iterations: 8,
      movableNodeKeys: [groupViewNodeId('team'), 'c']
    })
    await engine.runLayout()
    expect(
      engine
        .snapshot()
        .nodes.slice(0, 2)
        .map((n) => n.position)
    ).toEqual(before)
    engine.setViewGroups({ groups, collapsedGroupIds: [] })
    layout.setOptions({
      iterations: 8,
      movableNodeKeys: ['a', 'b'],
      controlledNodeKeys: ['a']
    })
    await engine.runLayout()
    expect(engine.store.getNode('a')?.position).toEqual(before[0])
    expect(engine.store.getNode('b')?.position).not.toEqual(before[1])
  })
  it('rejects late Worker results after data or filter changes', async () => {
    for (const change of ['data', 'filter'] as const) {
      let resolve!: (result: LayoutResult) => void
      const pending = new Promise<LayoutResult>((done) => {
        resolve = done
      })
      const engine = createGraphEngine({
        graph,
        layout: createWorkerLayout({ transport: { run: () => pending } })
      })
      const run = engine.runLayout(),
        failed = expect(run).rejects.toThrow(/stale|change|superseded/)
      if (change === 'data') engine.store.addNode({ id: 'later' })
      else
        engine.setViewFilters([
          { id: 'hide', kind: 'node-filter', predicate: (n) => n.id !== 'c' }
        ])
      resolve(await createIncrementalLayout({ iterations: 8 }).run(snapshot()))
      await failed
      expect(engine.store.getNode('c')?.position).toBeNull()
    }
  })
})
