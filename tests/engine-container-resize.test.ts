import { describe, expect, it, vi } from 'vitest'

import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import { onLayoutFit } from '@graphspotlight/engine/internal'
import { createGridLayout } from '@graphspotlight/layouts'
import { createViewport, type ViewportSize } from '@graphspotlight/renderer'

/**
 * A container whose height follows CSS flow: `max(minHeight, canvas + other)`
 * where `other` is in-flow content next to the canvas (ADR 0073, #367).
 */
function flowContainer(options: {
  minHeight: number
  other: number
  fixedHeight?: number
}): {
  container: HTMLElement
  renderer: GraphEngineRenderer
  canvasHeight(): number
} {
  let canvasHeight = 0
  const height = () =>
    options.fixedHeight ??
    Math.max(options.minHeight, canvasHeight + options.other)
  const container = {
    nodeType: 1,
    clientWidth: 640,
    get clientHeight() {
      return height()
    },
    getBoundingClientRect: () => ({ width: 640, height: height() })
  } as HTMLElement
  const renderer: GraphEngineRenderer = {
    mount: vi.fn(),
    unmount: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn((size: ViewportSize) => {
      canvasHeight = size.height
    }),
    render: vi.fn(),
    pick: vi.fn(() => null)
  }
  return { container, renderer, canvasHeight: () => canvasHeight }
}

function mountWithObserver(
  container: HTMLElement,
  renderer: GraphEngineRenderer
): (size: ViewportSize) => void {
  let notify: ((size: ViewportSize) => void) | undefined
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }] },
    renderer,
    renderScheduler: { schedule: () => 1, cancel: () => undefined },
    resizeObserverFactory: (callback) => {
      notify = callback
      return { observe: () => undefined, disconnect: () => undefined }
    }
  })
  engine.mount(container)
  return (size) => notify?.(size)
}

describe('engine container resize', () => {
  it('ignores the fractions of a pixel that mounting rounds away', () => {
    const { container, renderer } = flowContainer({ minHeight: 400, other: 0 })
    const notify = mountWithObserver(container, renderer)
    const mounted = vi.mocked(renderer.resize).mock.calls.length

    notify({ width: 639.65625, height: 400.4 })
    expect(renderer.resize).toHaveBeenCalledTimes(mounted)

    notify({ width: 638.9, height: 400 })
    expect(renderer.resize).toHaveBeenLastCalledWith({
      width: 638.9,
      height: 400
    })
  })

  it('disconnects a partially registered observer before a mount retry', () => {
    const { container, renderer } = flowContainer({ minHeight: 400, other: 0 })
    const observing = new Set<number>()
    const failure = new Error('observation failed after registration')
    let attempt = 0
    const engine = createGraphEngine({
      renderer,
      renderScheduler: { schedule: () => 1, cancel: () => undefined },
      resizeObserverFactory: () => {
        const id = ++attempt
        return {
          observe() {
            observing.add(id)
            if (id === 1) throw failure
          },
          disconnect() {
            observing.delete(id)
          }
        }
      }
    })

    expect(() => engine.mount(container)).toThrow(failure)
    expect([...observing]).toEqual([])
    engine.mount(container)
    expect([...observing]).toEqual([2])
    engine.destroy()
    expect([...observing]).toEqual([])
  })

  it('disconnects the observer when observe destroys the engine', () => {
    const { container, renderer } = flowContainer({ minHeight: 400, other: 0 })
    const disconnect = vi.fn()
    const engine = createGraphEngine({
      renderer,
      resizeObserverFactory: () => ({
        observe() {
          engine.destroy()
        },
        disconnect
      })
    })

    engine.mount(container)
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('retires an observer returned by a factory that destroyed its mount', () => {
    const { container, renderer } = flowContainer({ minHeight: 400, other: 0 })
    const observe = vi.fn()
    const disconnect = vi.fn()
    const engine = createGraphEngine({
      renderer,
      resizeObserverFactory: () => {
        engine.destroy()
        return { observe, disconnect }
      }
    })

    engine.mount(container)
    expect(observe).not.toHaveBeenCalled()
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('keeps the successor observation when the factory remounts the engine', () => {
    const first = flowContainer({ minHeight: 100, other: 0 })
    const second = flowContainer({ minHeight: 400, other: 0 })
    const retired = { observe: vi.fn(), disconnect: vi.fn() }
    const successor = { observe: vi.fn(), disconnect: vi.fn() }
    const callbacks: Array<(size: ViewportSize) => void> = []
    const engine = createGraphEngine({
      renderer: first.renderer,
      resizeObserverFactory: (notify) => {
        callbacks.push(notify)
        if (callbacks.length > 1) return successor
        engine.mount(second.container)
        return retired
      }
    })

    engine.mount(first.container)
    expect(retired.observe).not.toHaveBeenCalled()
    expect(retired.disconnect).toHaveBeenCalledOnce()
    expect(successor.observe).toHaveBeenCalledWith(second.container)
    expect(successor.disconnect).not.toHaveBeenCalled()
    callbacks[0]({ width: 100, height: 100 })
    expect(engine.getViewport().width).toBe(640)
    callbacks[1]({ width: 800, height: 500 })
    expect(engine.getViewport().width).toBe(800)
    engine.destroy()
    expect(successor.disconnect).toHaveBeenCalledOnce()
  })

  it('drops callbacks queued before unmount or a new mount', () => {
    const { container, renderer } = flowContainer({ minHeight: 400, other: 0 })
    const callbacks: Array<(size: ViewportSize) => void> = []
    const engine = createGraphEngine({
      renderer,
      resizeObserverFactory: (notify) => {
        callbacks.push(notify)
        return { observe: vi.fn(), disconnect: vi.fn() }
      }
    })

    engine.mount(container)
    engine.unmount()
    vi.mocked(renderer.resize).mockClear()
    callbacks[0]({ width: 100, height: 100 })
    expect(renderer.resize).not.toHaveBeenCalled()
    engine.mount(container)
    vi.mocked(renderer.resize).mockClear()
    callbacks[0]({ width: 100, height: 100 })
    expect(renderer.resize).not.toHaveBeenCalled()
    callbacks[1]({ width: 800, height: 500 })
    expect(renderer.resize).toHaveBeenCalledWith({ width: 800, height: 500 })
    engine.destroy()
  })

  it('does not compensate old-host growth after resize remounts the engine', () => {
    const oldHost = flowContainer({ minHeight: 100, other: 0 })
    const newHost = flowContainer({ minHeight: 400, other: 0 })
    const resize = vi.mocked(oldHost.renderer.resize)
    const updateFlow = resize.getMockImplementation()!
    let refreshOld: (size: ViewportSize) => void
    const engine = createGraphEngine({
      renderer: oldHost.renderer,
      resizeObserverFactory: (notify) => {
        refreshOld ??= notify
        return { observe: vi.fn(), disconnect: vi.fn() }
      }
    })

    engine.mount(oldHost.container)
    resize.mockImplementationOnce((size) => {
      updateFlow(size)
      engine.mount(newHost.container)
    })
    refreshOld!({ width: 900, height: 600 })
    expect(engine.getViewport()).toMatchObject({ width: 640, height: 400 })
    engine.destroy()
  })

  it('releases a renderer if its mount callback unmounts the engine', () => {
    const { container, renderer } = flowContainer({ minHeight: 400, other: 0 })
    const factory = vi.fn(() => null)
    const engine = createGraphEngine({
      renderer,
      resizeObserverFactory: factory
    })
    vi.mocked(renderer.mount).mockImplementation(() => engine.unmount())

    engine.mount(container)
    expect(renderer.unmount).toHaveBeenCalledOnce()
    expect(renderer.resize).not.toHaveBeenCalled()
    expect(factory).not.toHaveBeenCalled()
    engine.destroy()
  })

  it.each([false, true])(
    'detaches a renderer when its mount callback destroys the engine (destroy=%s)',
    (hasDestroy) => {
      const { container, renderer } = flowContainer({
        minHeight: 400,
        other: 0
      })
      const calls: string[] = []
      const engine = createGraphEngine({
        renderer: {
          ...renderer,
          mount() {
            calls.push('mount')
            engine.destroy()
          },
          unmount() {
            calls.push('unmount')
          },
          destroy: hasDestroy
            ? () => {
                calls.push('destroy')
              }
            : undefined
        },
        resizeObserverFactory: null
      })

      engine.mount(container)
      engine.destroy()
      expect(calls).toEqual(
        hasDestroy ? ['mount', 'unmount', 'destroy'] : ['mount', 'unmount']
      )
    }
  )

  it('keeps the successor size if measuring its predecessor remounts the engine', () => {
    const { renderer, container: successor } = flowContainer({
      minHeight: 400,
      other: 0
    })
    const predecessor = {
      get clientWidth() {
        engine.mount(successor)
        return 100
      },
      clientHeight: 100
    } as HTMLElement
    const engine = createGraphEngine({ renderer, resizeObserverFactory: null })

    engine.mount(predecessor)
    expect(engine.getViewport()).toMatchObject({ width: 640, height: 400 })
    expect(renderer.resize).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('does not grow a min-height container that also holds in-flow content', () => {
    // An embedded editor (22 px) sits in flow next to the canvas.
    const grown = flowContainer({ minHeight: 560, other: 22 })
    const notify = mountWithObserver(grown.container, grown.renderer)
    notify({ width: 640, height: grown.container.clientHeight })
    const settled = grown.container.clientHeight

    for (let frame = 0; frame < 10; frame += 1) {
      notify({ width: 640, height: grown.container.clientHeight })
    }
    expect(grown.container.clientHeight).toBe(settled)
    expect(settled).toBeLessThanOrEqual(560 + 22)
    expect(grown.canvasHeight()).toBe(settled - 22)
  })

  it('fills a container that is larger than the canvas and has no other content', () => {
    const { container, renderer, canvasHeight } = flowContainer({
      minHeight: 700,
      other: 0
    })
    const observe = mountWithObserver(container, renderer)
    observe({ width: 640, height: 700 })
    expect(canvasHeight()).toBe(700)
    expect(container.clientHeight).toBe(700)
  })

  it('keeps a definite-height container size unchanged', () => {
    const { container, renderer, canvasHeight } = flowContainer({
      minHeight: 0,
      other: 22,
      fixedHeight: 400
    })
    const observe = mountWithObserver(container, renderer)
    observe({ width: 640, height: 400 })
    expect(canvasHeight()).toBe(400)
    expect(renderer.resize).toHaveBeenLastCalledWith({
      width: 640,
      height: 400
    })
  })

  describe('with the whole graph in view', () => {
    const graph = {
      nodes: [0, 1, 2].map((id) => ({
        id,
        position: { x: id * 200, y: 0 }
      })),
      edges: []
    }
    function mountFitted() {
      const { container, renderer } = flowContainer({
        minHeight: 400,
        other: 0
      })
      let notify: ((size: ViewportSize) => void) | undefined
      const engine = createGraphEngine({
        graph,
        renderer,
        renderScheduler: { schedule: () => 1, cancel: () => undefined },
        resizeObserverFactory: (callback) => {
          notify = callback
          return { observe: () => undefined, disconnect: () => undefined }
        }
      })
      engine.mount(container)
      engine.fitToView({ padding: 20 })
      return {
        engine,
        resize: (width: number) => notify!({ width, height: 400 })
      }
    }
    const shown = (engine: GraphEngine) => {
      const { center, zoom, width } = engine.getViewport()
      return ((600 - 200) / 2) * zoom <= width / 2 && center.x === 200
    }

    it('fits it again in a narrower and a wider host', () => {
      const { engine, resize } = mountFitted()
      const { zoom } = engine.getViewport()
      resize(300)
      expect(engine.getViewport().zoom).toBeLessThan(zoom)
      expect(shown(engine)).toBe(true)
      resize(640)
      expect(engine.getViewport().zoom).toBe(zoom)
    })

    it('fits it again after the host was closed for a while', () => {
      const { engine, resize } = mountFitted()
      const { zoom } = engine.getViewport()
      resize(10)
      resize(640)
      expect(engine.getViewport().zoom).toBe(zoom)
    })

    it('keeps the zoom once a person moved the camera', () => {
      const { engine, resize } = mountFitted()
      const camera = { center: { x: 50, y: 10 }, zoom: 1.5 }
      engine.setViewport(camera)
      resize(300)
      expect(engine.getViewport()).toMatchObject(camera)
    })

    it('keeps the zoom of a graph that nothing ever fitted', () => {
      const { container, renderer } = flowContainer({
        minHeight: 400,
        other: 0
      })
      const engine = createGraphEngine({
        graph,
        renderer,
        resizeObserverFactory: () => ({
          observe: () => undefined,
          disconnect: () => undefined
        })
      })
      engine.mount(container)
      engine.resize({ width: 200, height: 200 })
      expect(engine.getViewport().zoom).toBe(1)
    })
  })

  it('finishes a layout in a host without room for the padding and fits later', async () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      viewport: createViewport({ width: 60, height: 30 })
    })
    const moves: number[] = []
    onLayoutFit(engine, ({ zoom }) => moves.push(zoom))
    const fitToView = { padding: 40 }
    await engine.startLayout(createGridLayout(), { fitToView }).finished
    expect(engine.snapshot().nodes.every(({ position }) => position)).toBe(true)
    expect(moves).toEqual([])
    engine.resize({ width: 640, height: 400 })
    const { center, zoom } = engine.getViewport()
    const { minX, maxX } = engine.snapshot().bounds!
    expect(center.x).toBe((minX + maxX) / 2)
    expect(moves).toEqual([zoom])
    engine.resize({ width: 700, height: 400 })
    expect(moves).toHaveLength(1)
    await expect(
      async () =>
        engine.startLayout(createGridLayout(), { fitToView: { padding: -1 } })
          .finished
    ).rejects.toThrow('adding')
    engine.destroy()
  })
})
