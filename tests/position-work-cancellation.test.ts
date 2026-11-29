import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  GraphLayoutOwnershipError
} from '@graphspotlight/engine'
import type {
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from '@graphspotlight/layouts'
import { createForceSimulation } from '@graphspotlight/layouts'

function result(input: LayoutInput, x = 20): LayoutResult {
  return {
    positions: input.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      position: { x, y: 0 }
    })),
    bounds: null
  }
}
function sharedLayout() {
  const pending: Array<{
    input: LayoutInput
    context?: LayoutRunContext
    finish(value: LayoutResult): void
  }> = []
  return {
    pending,
    name: 'shared-owner',
    capabilities: { abortSignal: true },
    cancel: vi.fn(),
    dispose: vi.fn(),
    run(input: LayoutInput, context?: LayoutRunContext) {
      return new Promise<LayoutResult>((finish) =>
        pending.push({ input, context, finish })
      )
    }
  }
}
const graph = () => ({ nodes: [{ id: 0, position: { x: 1, y: 2 } }] })

describe('Engine-owned position work cancellation', () => {
  it.each(['legacy', 'scoped'] as const)(
    'yields to a %s successor requested during cancelled-event fanout',
    async (kind) => {
      const layout = sharedLayout()
      const engine = createGraphEngine({ graph: graph(), layout })
      const old = engine.runLayout()
      const rejected = expect(old).rejects.toThrow(/cancelled/)
      let successor: Promise<unknown> | undefined
      const off = engine.onLifecycle('layout:cancelled', () => {
        successor =
          kind === 'legacy'
            ? engine.runLayout()
            : engine.startLayout(layout).finished
      })
      expect(() => engine.cancelPositionWork()).toThrow(/newer layout request/)
      expect(engine.snapshot().version).toBe(1)
      await rejected
      for (let i = 0; i < 4; i++) await Promise.resolve()
      expect(layout.pending).toHaveLength(2)
      layout.pending[1].finish(result(layout.pending[1].input, 88))
      await successor
      expect(engine.store.getNode(0)?.position?.x).toBe(88)
      layout.pending[0].finish(result(layout.pending[0].input, 99))
      await Promise.resolve()
      expect(engine.store.getNode(0)?.position?.x).toBe(88)
      off()
      engine.destroy()
    }
  )
  it('cancels owned animation clocks and simulation sessions without a commit', async () => {
    const callbacks = new Map<unknown, (time: number) => void>()
    let next = 0
    const scheduler = {
      now: () => 0,
      requestFrame(callback: (time: number) => void) {
        callbacks.set(++next, callback)
        return next
      },
      cancelFrame(handle: unknown) {
        callbacks.delete(handle)
      }
    }
    const engine = createGraphEngine({ graph: graph() })
    const source = engine.snapshot(),
      camera = engine.getViewport()
    const animation = engine.animateViewport(
      { center: { x: 50, y: 60 } },
      { scheduler, reducedMotion: false }
    )
    expect(callbacks.size).toBe(1)
    engine.cancelPositionWork()
    await expect(animation.finished).resolves.toEqual({ status: 'cancelled' })
    expect(callbacks.size).toBe(0)
    const simulation = engine.startSimulation(createForceSimulation(), {
      preview: false,
      scheduler
    })
    for (let i = 0; i < 8; i++) await Promise.resolve()
    engine.cancelPositionWork()
    await expect(simulation.finished).resolves.toMatchObject({
      status: 'cancelled',
      committed: false
    })
    expect(callbacks.size).toBe(0)
    expect(engine.snapshot()).toEqual(source)
    expect(engine.getViewport()).toEqual(camera)
    engine.destroy()
  })
  it('also retires requests deferred inside lifecycle fanout before solver allocation', async () => {
    const layout = sharedLayout()
    const engine = createGraphEngine({ graph: graph(), layout })
    let deferred: Promise<unknown> | undefined
    engine.onLifecycle('layout:started', () => {
      deferred = engine.runLayout()
      void deferred.catch(() => undefined)
      engine.cancelPositionWork()
    })
    await expect(engine.runLayout()).rejects.toThrow(/cancel|supersed/)
    await expect(deferred).rejects.toThrow(/cancel/)
    expect(layout.pending).toHaveLength(0)
    expect(engine.snapshot().version).toBe(1)
    engine.destroy()
  })
  it('cancels a configured legacy run without changing canonical data or camera', async () => {
    const layout = sharedLayout()
    const engine = createGraphEngine({ graph: graph(), layout })
    const source = engine.snapshot(),
      camera = engine.getViewport()
    const job = engine.runLayout()
    const rejected = expect(job).rejects.toThrow(/cancelled/)
    const revision = engine.cancelPositionWork()
    expect(revision).toBe(engine.getPositionRevision())
    expect(layout.pending[0].context?.signal?.aborted).toBe(true)
    await rejected
    layout.pending[0].finish(result(layout.pending[0].input))
    await Promise.resolve()
    expect(engine.snapshot()).toEqual(source)
    expect(engine.getViewport()).toBe(camera)
    expect(layout.cancel).not.toHaveBeenCalled()
    expect(layout.dispose).not.toHaveBeenCalled()
    engine.destroy()
  })

  it('does not cancel another Engine sharing the same foreign solver', async () => {
    const layout = sharedLayout()
    const first = createGraphEngine({ graph: graph() }),
      second = createGraphEngine({ graph: graph() })
    const a = first.startLayout(layout),
      b = second.startLayout(layout)
    const rejected = expect(a.finished).rejects.toThrow(/cancelled/)
    first.cancelPositionWork()
    await rejected
    expect(layout.pending[1].context?.signal?.aborted).toBe(false)
    layout.pending[1].finish(result(layout.pending[1].input, 44))
    await b.finished
    expect(second.store.getNode(0)?.position?.x).toBe(44)
    expect(layout.cancel).not.toHaveBeenCalled()
    expect(layout.dispose).not.toHaveBeenCalled()
    first.destroy()
    second.destroy()
  })

  it('leaves a reentrant successor alive and reports ownership loss', async () => {
    const layout = sharedLayout()
    const engine = createGraphEngine({ graph: graph() })
    const old = engine.startLayout(layout)
    const rejected = expect(old.finished).rejects.toThrow(/cancelled/)
    let successor: ReturnType<typeof engine.startLayout> | undefined
    layout.pending[0].context?.signal?.addEventListener(
      'abort',
      () => {
        successor = engine.startLayout({
          name: 'successor',
          run: (input) => result(input, 66)
        })
      },
      { once: true }
    )
    expect(() => engine.cancelPositionWork()).toThrow(GraphLayoutOwnershipError)
    await rejected
    await successor!.finished
    expect(engine.store.getNode(0)?.position?.x).toBe(66)
    layout.pending[0].finish(result(layout.pending[0].input, 99))
    await Promise.resolve()
    expect(engine.store.getNode(0)?.position?.x).toBe(66)
    engine.destroy()
  })

  it('does not roll back already atomic published positions', async () => {
    const engine = createGraphEngine({ graph: graph() })
    let cancelled = false
    const off = engine.on('graph:changed', () => {
      if (!cancelled) {
        cancelled = true
        engine.cancelPositionWork()
      }
    })
    const job = engine.startLayout({
      name: 'publishing',
      run: (input) => result(input, 77)
    })
    await expect(job.finished).resolves.toMatchObject({
      appliedVersion: 2,
      appliedNodeCount: 1
    })
    expect(engine.store.getNode(0)?.position?.x).toBe(77)
    expect(engine.snapshot().version).toBe(2)
    off()
    engine.destroy()
  })
})
