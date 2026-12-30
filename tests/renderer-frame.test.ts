import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineOptions,
  type GraphEngineRenderScheduler
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer,
  SlimCanvasGraphRenderer,
  type GraphRenderer,
  type GraphRendererFrameCapability,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const host = { clientWidth: 400, clientHeight: 300 } as HTMLElement

function createFrameEngine(options: GraphEngineOptions) {
  return createGraphEngine({ resizeObserverFactory: null, ...options })
}
function clock() {
  let next = 0
  const callbacks = new Map<number, (time?: number) => void>()
  const scheduler: GraphEngineRenderScheduler = {
    schedule(callback) {
      const id = ++next
      callbacks.set(id, callback)
      return id
    },
    cancel(handle) {
      callbacks.delete(handle as number)
    }
  }
  return {
    callbacks,
    scheduler,
    step(time = 0) {
      const [id, callback] = callbacks.entries().next().value!
      callbacks.delete(id)
      callback(time)
    }
  }
}
function renderer(frame?: GraphRendererFrameCapability) {
  return {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render: vi.fn(),
    pick: () => null,
    ...(frame === undefined ? {} : { frame })
  } satisfies GraphRenderer
}

describe('single host renderer-frame scheduling', () => {
  it('preserves the original paint error when deferred scheduling and the error hook also fail', () => {
    const scheduled = clock(),
      primary = new Error('paint primary'),
      secondary = new Error('schedule secondary')
    let calls = 0
    const target = renderer({
      needsFrame: () => true,
      onError() {
        throw new Error('hook secondary')
      }
    })
    const scheduler: GraphEngineRenderScheduler = {
      ...scheduled.scheduler,
      schedule(callback) {
        if (calls++ > 0) throw secondary
        return scheduled.scheduler.schedule(callback)
      }
    }
    const engine = createFrameEngine({
      renderer: target,
      renderScheduler: scheduler
    })
    target.render.mockImplementation(() => {
      engine.store.addNode({ id: 'published-before-failure' })
      throw primary
    })
    engine.mount(host)
    expect(() => scheduled.step()).toThrow(primary)
    expect(target.render).toHaveBeenCalledTimes(1)
    expect(engine.snapshot().nodes[0].id).toBe('published-before-failure')
    expect(scheduled.callbacks.size).toBe(0)
    engine.destroy()
  })
  it('preserves a foreign slot created reentrantly before an older scheduling request throws', () => {
    const scheduled = clock(),
      primary = new Error('old schedule failure')
    let calls = 0
    const target = renderer({
      needsFrame: () => true,
      onError() {
        throw new Error('secondary')
      }
    })
    const scheduler: GraphEngineRenderScheduler = {
      ...scheduled.scheduler,
      schedule(callback) {
        if (calls++ === 0) {
          engine.render()
          throw primary
        }
        return scheduled.scheduler.schedule(callback)
      }
    }
    const engine = createFrameEngine({
      renderer: target,
      renderScheduler: scheduler
    })
    expect(() => engine.mount(host)).toThrow(primary)
    expect(target.render).toHaveBeenCalledTimes(1)
    expect(scheduled.callbacks.size).toBe(1)
    scheduled.step(16)
    expect(target.render).toHaveBeenCalledTimes(2)
    expect(scheduled.callbacks.size).toBe(0)
    engine.destroy()
  })
  it('keeps one continuation and the same prepared snapshot until actual source/style/viewport changes', () => {
    const scheduled = clock()
    let active = true
    const target = renderer({ needsFrame: () => active, onError: vi.fn() })
    const engine = createFrameEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer: target,
      renderScheduler: scheduled.scheduler
    })
    engine.mount(host)
    expect(scheduled.callbacks.size).toBe(1)
    scheduled.step(0)
    const first = target.render.mock.calls[0][0] as RenderSnapshot
    expect(target.render.mock.calls[0][1]).toEqual({ timeMs: 0 })
    expect(scheduled.callbacks.size).toBe(1)
    scheduled.step(16)
    expect(target.render.mock.calls[1][0]).toBe(first)
    engine.setViewport({ zoom: 2 })
    expect(scheduled.callbacks.size).toBe(1)
    scheduled.step(32)
    expect(target.render.mock.calls[2][0]).not.toBe(first)
    const viewport = target.render.mock.calls[2][0]
    engine.setStyleRules({
      nodes: [{ id: 'color', appearance: { node: { fill: '#123456' } } }]
    })
    scheduled.step(48)
    expect(target.render.mock.calls[3][0]).not.toBe(viewport)
    engine.store.addNode({ id: 'b' })
    scheduled.step(64)
    expect(
      (target.render.mock.calls[4][0] as RenderSnapshot).nodes
    ).toHaveLength(2)
    active = false
    scheduled.step(80)
    expect(scheduled.callbacks.size).toBe(0)
    engine.destroy()
  })
  it.each([
    { kind: 'omitted', target: renderer() },
    {
      kind: 'explicitly undefined',
      target: { ...renderer(), frame: undefined }
    }
  ])(
    'renders once with only the snapshot when frame is $kind',
    ({ target }) => {
      const scheduled = clock()
      const engine = createFrameEngine({
        renderer: target,
        renderScheduler: scheduled.scheduler
      })
      engine.mount(host)
      scheduled.step()
      expect(target.render).toHaveBeenCalledTimes(1)
      expect(target.render.mock.calls[0]).toHaveLength(1)
      expect(scheduled.callbacks.size).toBe(0)
      engine.destroy()
    }
  )
  it.each([{ valueOf: () => true }, 'yes', 1, Promise.resolve(true)])(
    'rejects nonboolean demand without accepting truthiness: %s',
    (demand) => {
      const scheduled = clock(),
        failure = new Error('secondary hook error'),
        onError = vi.fn(() => {
          throw failure
        })
      const target = renderer({ needsFrame: () => demand as boolean, onError })
      const engine = createFrameEngine({
        renderer: target,
        renderScheduler: scheduled.scheduler
      })
      engine.mount(host)
      expect(() => scheduled.step()).toThrow('must return true or false')
      expect(onError).toHaveBeenCalledTimes(1)
      expect(scheduled.callbacks.size).toBe(0)
      engine.invalidateRender()
      scheduled.step()
      expect(scheduled.callbacks.size).toBe(0)
      expect(onError).toHaveBeenCalledTimes(1)
      engine.destroy()
    }
  )
  it.each([
    null,
    true,
    {},
    { needsFrame: true, onError() {} },
    {
      needsFrame() {
        return true
      }
    }
  ])('rejects malformed frame capabilities %j', (frame) => {
    const scheduled = clock(),
      target = { ...renderer(), frame } as unknown as GraphRenderer
    const engine = createFrameEngine({
      renderer: target,
      renderScheduler: scheduled.scheduler
    })
    expect(() => engine.mount(host)).toThrow('needsFrame and onError')
    expect(scheduled.callbacks.size).toBe(0)
    engine.destroy()
  })
  it('rejects synchronous scheduler frames without recursive renders, including throwing cancellation and hook', () => {
    const cancel = vi.fn(() => {
        throw new Error('cancel failed')
      }),
      onError = vi.fn(() => {
        throw new Error('hook failed')
      })
    const target = renderer({ needsFrame: () => true, onError })
    const engine = createFrameEngine({
      renderer: target,
      renderScheduler: {
        schedule(callback) {
          callback(0)
          return 1
        },
        cancel
      }
    })
    expect(() => engine.mount(host)).toThrow('must be asynchronous')
    expect(target.render).not.toHaveBeenCalled()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledTimes(1)
    engine.destroy()
    expect(target.unmount).toHaveBeenCalledTimes(1)
  })
  it('stops a NaN clock and does not recursively honor hook invalidation', () => {
    const scheduled = clock()
    const onError = vi.fn(() => {
      engine.invalidateRender()
      engine.render()
      throw new Error('secondary')
    })
    const target = renderer({ needsFrame: () => true, onError })
    const engine: GraphEngine = createFrameEngine({
      renderer: target,
      renderScheduler: scheduled.scheduler
    })
    engine.mount(host)
    expect(() => scheduled.step(NaN)).toThrow('must be finite')
    expect(onError).toHaveBeenCalledTimes(1)
    expect(scheduled.callbacks.size).toBe(0)
    expect(target.render).not.toHaveBeenCalled()
    engine.destroy()
  })
  it('does not lose a foreign pending source repaint when cancellation and onError both throw', () => {
    const scheduled = clock(),
      primary = new Error('primary cancel'),
      secondary = new Error('secondary hook')
    let failCancel = true
    const onError = vi.fn(() => {
      engine.store.addNode({ id: 'foreign' })
      throw secondary
    })
    const target = renderer({ needsFrame: () => true, onError })
    const scheduler: GraphEngineRenderScheduler = {
      ...scheduled.scheduler,
      cancel(handle) {
        if (failCancel) {
          failCancel = false
          throw primary
        }
        scheduled.scheduler.cancel(handle)
      }
    }
    const engine: GraphEngine = createFrameEngine({
      renderer: target,
      renderScheduler: scheduler
    })
    engine.mount(host)
    expect(() => engine.render()).toThrow(primary)
    expect(scheduled.callbacks.size).toBe(2)
    scheduled.step(0) // The uncancellable stale callback must not consume the new slot.
    expect(target.render).not.toHaveBeenCalled()
    expect(scheduled.callbacks.size).toBe(1)
    scheduled.step(16)
    expect(target.render).toHaveBeenCalledTimes(1)
    expect((target.render.mock.calls[0][0] as RenderSnapshot).nodes[0].id).toBe(
      'foreign'
    )
    expect(scheduled.callbacks.size).toBe(0)
    expect(onError).toHaveBeenCalledTimes(1)
    engine.destroy()
  })
  it('still unmounts the renderer if cancelling a pending frame throws', () => {
    const target = renderer({ needsFrame: () => true, onError() {} })
    const engine = createFrameEngine({
      renderer: target,
      renderScheduler: {
        schedule: () => 1,
        cancel() {
          throw new Error('cancel')
        }
      }
    })
    engine.mount(host)
    expect(() => engine.unmount()).toThrow('unmount cleanup failed')
    expect(target.unmount).toHaveBeenCalledTimes(1)
    engine.destroy()
  })

  it('asks for animation frames only from the renderer that animates', () => {
    const slim = new SlimCanvasGraphRenderer({ pixelRatio: () => 1 })
    const full = new CanvasGraphRenderer({
      pixelRatio: () => 1,
      edgeFlow: { activeEdgeIds: [] }
    })
    expect(slim.frame).toBeUndefined()
    expect(full.frame).toBeDefined()
  })

  it('asks for animation frames once the edge flow is loaded', async () => {
    const renderer = new OnDemandCanvasGraphRenderer({
      pixelRatio: () => 1,
      edgeFlow: { activeEdgeIds: [] }
    })
    expect(renderer).toBeInstanceOf(CanvasGraphRenderer)
    expect(renderer.frame).toBeUndefined()
    while (renderer.frame === undefined)
      await new Promise((resolve) => setTimeout(resolve, 1))
    expect(renderer.frame.needsFrame()).toBe(false)
    renderer.destroy()
  })
})
