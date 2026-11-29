import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  GraphLayoutOwnershipError
} from '@graphspotlight/engine'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from '@graphspotlight/layouts'

function result(
  snapshot: LayoutInput,
  x = 20,
  context?: LayoutRunContext
): LayoutResult {
  return {
    positions: snapshot.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      position: { x, y: 10 }
    })),
    bounds: {
      minX: -100,
      minY: -100,
      maxX: 100,
      maxY: 100,
      width: 200,
      height: 200
    },
    ...(context?.geometry ? { provenance: context.geometry.provenance } : {})
  }
}
const instant: GraphLayout = {
  name: 'instant',
  run: (snapshot, context) => result(snapshot, 20, context)
}
function delayed(cooperative = true) {
  let input!: LayoutInput
  let context: LayoutRunContext | undefined
  let resolve!: (value: LayoutResult) => void
  const promise = new Promise<LayoutResult>((done) => {
    resolve = done
  })
  const layout = {
    name: 'external-shared',
    capabilities: { abortSignal: cooperative },
    run: vi.fn((snapshot: LayoutInput, ctx?: LayoutRunContext) => {
      input = snapshot
      context = ctx
      return promise
    }),
    cancel: vi.fn(),
    dispose: vi.fn()
  }
  return {
    layout,
    get context() {
      return context
    },
    finish: (x = 20) => resolve(result(input, x, context))
  }
}
function engine() {
  return createGraphEngine({
    graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] },
    layout: instant
  })
}

describe('scoped layout jobs over the shared engine path', () => {
  it('keeps cancellation scoped when two engines share the same foreign layout', async () => {
    const first = engine(),
      second = engine()
    const calls: Array<{
      snapshot: LayoutInput
      context?: LayoutRunContext
      resolve(value: LayoutResult): void
    }> = []
    const shared = {
      name: 'shared',
      capabilities: { abortSignal: true },
      cancel: vi.fn(),
      dispose: vi.fn(),
      run(snapshot: LayoutInput, context?: LayoutRunContext) {
        return new Promise<LayoutResult>((resolve) =>
          calls.push({ snapshot, context, resolve })
        )
      }
    }
    const a = first.startLayout(shared),
      b = second.startLayout(shared)
    a.cancel()
    await expect(a.finished).rejects.toThrow('cancelled')
    expect(calls[0].context?.signal?.aborted).toBe(true)
    expect(calls[1].context?.signal?.aborted).toBe(false)
    calls[1].resolve(result(calls[1].snapshot, 40, calls[1].context))
    await b.finished
    calls[0].resolve(result(calls[0].snapshot, 90, calls[0].context))
    await Promise.resolve()
    expect(first.snapshot().nodes[0].position?.x).toBe(0)
    expect(second.snapshot().nodes[0].position?.x).toBe(40)
    expect(shared.cancel).not.toHaveBeenCalled()
    expect(shared.dispose).not.toHaveBeenCalled()
    first.destroy()
    second.destroy()
  })
  it.each(['source', 'view', 'geometry', 'destroy'] as const)(
    'reuses engine %s invalidation without late publication',
    async (kind) => {
      const host = engine(),
        work = delayed()
      const job = host.startLayout(work.layout)
      if (kind === 'source') host.store.updateNodePosition('a', { x: 7, y: 8 })
      if (kind === 'view')
        host.setViewFilters([
          { id: 'hide', kind: 'node-filter', predicate: () => false }
        ])
      if (kind === 'geometry')
        host.setLayoutGeometry(host.createLayoutGeometry())
      if (kind === 'destroy') host.destroy()
      await expect(job.finished).rejects.toThrow()
      expect(work.context?.signal?.aborted).toBe(true)
      work.finish(99)
      await Promise.resolve()
      expect(host.snapshot().nodes[0].position?.x).toBe(
        kind === 'source' ? 7 : 0
      )
      host.destroy()
    }
  )
  it('preserves a mounted scheduler failure and releases active job ownership', async () => {
    const failure = new Error('schedule failed')
    let fail = false
    const host = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] },
      renderer: {
        mount() {},
        unmount() {},
        destroy() {},
        resize() {},
        render() {},
        pick: () => null
      },
      renderScheduler: {
        schedule: () => {
          if (fail) throw failure
          return 1
        },
        cancel() {}
      },
      resizeObserverFactory: null
    })
    host.mount({
      nodeType: 1,
      clientWidth: 640,
      clientHeight: 480,
      getBoundingClientRect: () => ({ width: 640, height: 480 })
    } as HTMLElement)
    host.render()
    fail = true
    const job = host.startLayout(
      { ...instant, capabilities: { nodeGeometry: 'required' } },
      { measureNodes: {} }
    )
    await expect(job.finished).rejects.toBe(failure)
    expect(host.getDiagnostics().runtime.activeLayouts).toBe(0)
    expect(host.snapshot().nodes[0].position?.x).toBe(0)
    fail = false
    await host.startLayout(instant).finished
    host.destroy()
  })
  it('preserves configured runLayout and scoped own publication ownership', async () => {
    const host = engine()
    const revision = host.getPositionRevision()
    const scoped = host.startLayout(
      { name: 'other', run: (snapshot) => result(snapshot, 50) },
      { expectedPositionRevision: revision }
    )
    await scoped.finished
    expect(host.snapshot().nodes[0].position?.x).toBe(50)
    expect(host.getPositionRevision()).toBe(revision + 1)
    await host.runLayout()
    expect(host.snapshot().nodes[0].position?.x).toBe(20)
    host.destroy()
    expect(() => host.getPositionRevision()).not.toThrow()
    expect(() => scoped.cancel()).not.toThrow()
  })
  it('rejects stale expected revision before geometry work or foreign cancellation', async () => {
    const host = engine(),
      work = delayed()
    const old = host.getPositionRevision()
    const active = host.startLayout(work.layout)
    const measure = vi.spyOn(host, 'createLayoutGeometry')
    const revision = host.getPositionRevision()
    expect(() =>
      host.startLayout(instant, {
        expectedPositionRevision: old,
        measureNodes: {}
      })
    ).toThrow(GraphLayoutOwnershipError)
    expect(host.getPositionRevision()).toBe(revision)
    expect(measure).not.toHaveBeenCalled()
    expect(work.context?.signal?.aborted).toBe(false)
    work.finish()
    await active.finished
    expect(work.layout.cancel).not.toHaveBeenCalled()
    expect(work.layout.dispose).not.toHaveBeenCalled()
    host.destroy()
  })
  it('validates scoped padding before taking ownership', () => {
    const host = engine(),
      before = host.getPositionRevision()
    expect(() =>
      host.startLayout(instant, { measureNodes: { padding: -1 } })
    ).toThrow('padding')
    expect(host.getPositionRevision()).toBe(before)
    expect(() =>
      host.startLayout(instant, { fitToView: { padding: -1 } })
    ).toThrow('padding')
    expect(host.getPositionRevision()).toBe(before)
    host.destroy()
  })
  it('cancels only its own job and signals cooperative work without foreign lifetime calls', async () => {
    const host = engine(),
      work = delayed()
    const events: string[] = []
    host.onLifecycle('layout:cancelled', (event) => events.push(event.reason))
    const first = host.startLayout(work.layout)
    first.cancel()
    first.cancel()
    await expect(first.finished).rejects.toThrow('cancelled')
    expect(work.context?.signal?.aborted).toBe(true)
    expect(events).toEqual(['cancelled'])
    const successor = host.startLayout(instant)
    first.cancel()
    await successor.finished
    work.finish(90)
    await Promise.resolve()
    expect(host.snapshot().nodes[0].position?.x).toBe(20)
    expect(work.layout.cancel).not.toHaveBeenCalled()
    expect(work.layout.dispose).not.toHaveBeenCalled()
    host.destroy()
  })
  it('prevents late uncooperative results while honestly leaving their computation running', async () => {
    const host = engine(),
      work = delayed(false)
    const job = host.startLayout(work.layout)
    job.cancel()
    await expect(job.finished).rejects.toThrow('cancelled')
    expect(work.context?.signal).toBeUndefined()
    work.finish(99)
    await Promise.resolve()
    expect(host.snapshot().nodes[0].position?.x).toBe(0)
    expect(work.layout.cancel).not.toHaveBeenCalled()
    host.destroy()
  })
  it('supports cancelling a lifecycle-deferred job before the algorithm runs', async () => {
    const host = engine(),
      work = delayed()
    let nested: ReturnType<typeof host.startLayout> | undefined
    host.onLifecycle('layout:started', (event) => {
      if (event.layoutName !== 'instant') return
      nested = host.startLayout(work.layout)
      nested.cancel()
    })
    await host.runLayout()
    await expect(nested!.finished).rejects.toThrow('cancelled before')
    expect(work.layout.run).not.toHaveBeenCalled()
    host.destroy()
  })
  it('does not overwrite a newer manual owner started during geometry measurement', async () => {
    const host = engine()
    const original = host.createLayoutGeometry.bind(host)
    let manual: Promise<unknown> | undefined
    vi.spyOn(host, 'createLayoutGeometry').mockImplementation((options) => {
      const geometry = original(options)
      manual = host.runLayout()
      return geometry
    })
    const scoped = host.startLayout(
      { ...instant, capabilities: { nodeGeometry: 'optional' } },
      { measureNodes: { padding: 8 } }
    )
    await expect(scoped.finished).rejects.toThrow('measurement was superseded')
    await manual
    expect(host.getLayoutGeometry()).toBeNull()
    expect(host.snapshot().nodes[0].position?.x).toBe(20)
    host.destroy()
  })
  it('measures node geometry through the shared run path and preserves camera', async () => {
    const host = engine(),
      camera = host.getViewport()
    const scoped = host.startLayout(
      { ...instant, capabilities: { nodeGeometry: 'required' } },
      { measureNodes: { padding: 8 }, fitToView: false }
    )
    await scoped.finished
    expect(host.getLayoutGeometry()?.nodes[0].padding.left).toBe(8)
    expect(host.getLayoutGeometry()?.provenance.graphVersion).toBe(
      host.snapshot().version
    )
    expect(host.getViewport()).toEqual(camera)
    host.destroy()
  })
  it('lets drag acquisition without a position write defeat old work', async () => {
    const host = engine(),
      work = delayed()
    const scoped = host.startLayout(work.layout)
    const version = host.snapshot().version
    host.setInteractionState({
      ...host.getInteractionState(),
      draggingNodeId: 'a'
    })
    host.setInteractionState({
      ...host.getInteractionState(),
      draggingNodeId: null
    })
    await expect(scoped.finished).rejects.toThrow('superseded')
    expect(host.snapshot().version).toBe(version)
    work.finish(99)
    await Promise.resolve()
    expect(host.snapshot().nodes[0].position?.x).toBe(0)
    host.destroy()
  })
  it('updates the scalar stamp on external controlled position publications', () => {
    const host = engine(),
      revision = host.getPositionRevision()
    host.store.updateNodePosition('a', { x: 30, y: 10 })
    expect(host.getPositionRevision()).toBeGreaterThan(revision)
    const next = host.getPositionRevision()
    host.store.applyBatch([
      { type: 'update-node-position', id: 'a', position: { x: 40, y: 10 } }
    ])
    expect(host.getPositionRevision()).toBeGreaterThan(next)
    host.destroy()
  })
  it('does not rebase stale geometry after a callback acquires newer ownership', async () => {
    const host = engine()
    let once = false
    host.on('node:positions-updated', () => {
      if (once) return
      once = true
      host.setInteractionState({
        ...host.getInteractionState(),
        draggingNodeId: 'a'
      })
    })
    const scoped = host.startLayout(
      { ...instant, capabilities: { nodeGeometry: 'required' } },
      { measureNodes: {} }
    )
    const applied = await scoped.finished
    expect(applied.appliedNodeCount).toBe(1) // Already-published source positions are not rolled back.
    expect(host.getLayoutGeometry()?.provenance.graphVersion).not.toBe(
      host.snapshot().version
    )
    host.destroy()
  })
  it('does not report rollback when cancellation arrives inside an already-published position callback', async () => {
    const host = engine()
    const terminals: string[] = []
    host.onAnyLifecycle((event) => {
      if (['layout:completed', 'layout:cancelled'].includes(event.type))
        terminals.push(event.type)
    })
    host.on('graph:changed', () => job.cancel())
    const job = host.startLayout(
      { ...instant, capabilities: { nodeGeometry: 'required' } },
      { measureNodes: {} }
    )
    const applied = await job.finished
    expect(applied.appliedNodeCount).toBe(1)
    expect(host.snapshot().nodes[0].position?.x).toBe(20)
    expect(terminals).toEqual(['layout:completed'])
    const revision = host.getPositionRevision()
    job.cancel()
    expect(host.getPositionRevision()).toBe(revision)
    host.destroy()
  })
  it('preserves a newer reentrant manual commit and its geometry without falsely reacquiring old ownership', async () => {
    const host = engine()
    let once = false
    let newerRevision = -1
    host.on('graph:changed', () => {
      if (once) return
      once = true
      host.applyLayoutResult(result(host.viewSnapshot(), 77))
      newerRevision = host.getPositionRevision()
    })
    const scoped = host.startLayout(
      { ...instant, capabilities: { nodeGeometry: 'required' } },
      { measureNodes: {} }
    )
    const applied = await scoped.finished
    expect(applied.appliedVersion).toBeLessThan(host.snapshot().version)
    expect(host.snapshot().nodes[0].position?.x).toBe(77)
    expect(host.getPositionRevision()).toBe(newerRevision)
    expect(host.getLayoutGeometry()?.provenance.graphVersion).toBe(
      host.snapshot().version
    )
    host.destroy()
  })
})
