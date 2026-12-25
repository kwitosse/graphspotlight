import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  captureSavedView,
  restoreSavedView,
  type GraphAnimationScheduler
} from '@graphspotlight/engine'
import { createEdgeAutoPan } from '@graphspotlight/renderer/internal'
import {
  createViewport,
  createViewportConstraints,
  fitWorldRectangle,
  constrainViewportToBounds,
  worldToScreen
} from '@graphspotlight/renderer'

const extent = { minX: -100, minY: -100, maxX: 100, maxY: 100 }
function clock(onCancel = () => {}) {
  let now = 0,
    sequence = 0
  const frames = new Map<number, (time: number) => void>()
  const scheduler: GraphAnimationScheduler = {
    now: () => now,
    requestFrame(callback) {
      frames.set(++sequence, callback)
      return sequence
    },
    cancelFrame(handle) {
      frames.delete(handle as number)
      onCancel()
    }
  }
  return {
    scheduler,
    tick(time: number) {
      now = time
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach((callback) => callback(time))
    },
    pending: () => frames.size
  }
}

describe('rectangle focus and bounded navigation', () => {
  it('places target center in the actual asymmetric padded screen area', () => {
    const viewport = fitWorldRectangle(
      createViewport({ width: 800, height: 600 }),
      { minX: 0, minY: 0, maxX: 100, maxY: 100 },
      { padding: { left: 200, top: 20, bottom: 100 } }
    )
    expect(viewport.zoom).toBeCloseTo(4.8)
    expect(worldToScreen(viewport, { x: 50, y: 50 })).toEqual({
      x: 500,
      y: 260
    })
    const first = worldToScreen(viewport, { x: 0, y: 0 }),
      last = worldToScreen(viewport, { x: 100, y: 100 })
    expect(first.x).toBeGreaterThanOrEqual(200)
    expect(first.y).toBeCloseTo(20)
    expect(last.x).toBeLessThanOrEqual(800)
    expect(last.y).toBeCloseTo(500)
    expect(Object.isFrozen(viewport.center)).toBe(true)
  })
  it('supports line/point targets and honors existing zoom limits', () => {
    const viewport = createViewport({
      width: 100,
      height: 100,
      minZoom: 2,
      maxZoom: 5
    })
    expect(
      fitWorldRectangle(viewport, { minX: 2, maxX: 2, minY: 4, maxY: 4 })
    ).toMatchObject({ center: { x: 2, y: 4 }, zoom: 5 })
    expect(
      fitWorldRectangle(viewport, { minX: 0, maxX: 0, minY: 0, maxY: 1000 })
        .zoom
    ).toBe(2)
  })
  it('contains footprints, centers oversized axes and preserves zoom', () => {
    const viewport = createViewport({
      width: 100,
      height: 80,
      center: { x: 1000, y: -1000 },
      zoom: 1
    })
    expect(constrainViewportToBounds(viewport, extent)).toMatchObject({
      center: { x: 50, y: -60 },
      zoom: 1
    })
    expect(
      constrainViewportToBounds(
        createViewport({ ...viewport, width: 400 }),
        extent
      )
    ).toMatchObject({ center: { x: 0, y: -60 }, zoom: 1 })
    expect(
      constrainViewportToBounds(viewport, {
        minX: 2,
        maxX: 2,
        minY: 4,
        maxY: 4
      }).center
    ).toEqual({ x: 2, y: 4 })
  })
  it('rejects invalid/overflowing bounds and copies data-only policy without coercion', () => {
    const viewport = createViewport()
    for (const rectangle of [
      { ...extent, minX: NaN },
      { ...extent, minX: 101 },
      { ...extent, minX: -Number.MAX_VALUE, maxX: Number.MAX_VALUE }
    ]) {
      expect(() => fitWorldRectangle(viewport, rectangle)).toThrow()
      expect(() => constrainViewportToBounds(viewport, rectangle)).toThrow()
    }
    const input = { panExtent: { ...extent } },
      copied = createViewportConstraints(input)
    input.panExtent.minX = -999
    expect(copied.panExtent.minX).toBe(-100)
    expect(Object.isFrozen(copied.panExtent)).toBe(true)
    let calls = 0
    const invalid = {
      ...extent,
      minX: {
        valueOf() {
          calls++
          return 0
        }
      }
    }
    expect(() =>
      createViewportConstraints({ panExtent: invalid } as never)
    ).toThrow()
    expect(calls).toBe(0)
    expect(() =>
      createViewportConstraints({ panExtent: extent, elastic: true } as never)
    ).toThrow()
  })
  it('enforces constructor, set, resize and rectangle camera paths without source writes', () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }], edges: [] },
      viewport: createViewport({
        width: 100,
        height: 80,
        center: { x: 1000, y: 1000 }
      }),
      viewportConstraints: { panExtent: extent }
    })
    const source = engine.snapshot()
    expect(engine.getViewport().center).toEqual({ x: 50, y: 60 })
    expect(engine.setViewport({ center: { x: -999, y: -999 } }).center).toEqual(
      { x: -50, y: -60 }
    )
    expect(engine.resize({ width: 400, height: 300 }).center).toEqual({
      x: 0,
      y: 0
    })
    engine.zoomToRectangle(
      { minX: 10, maxX: 30, minY: 10, maxY: 30 },
      { padding: 10 }
    )
    expect(engine.getViewport().zoom).toBe(8)
    expect(engine.snapshot()).toEqual(source)
    engine.setViewportConstraints(undefined)
    expect(engine.setViewport({ center: { x: 999, y: 999 } }).center).toEqual({
      x: 999,
      y: 999
    })
    engine.destroy()
  })
  it('clamps actual intermediate animation samples and completes at an accepted camera', async () => {
    const frame = clock()
    const engine = createGraphEngine({
      viewport: createViewport({ width: 100, height: 100, zoom: 0.1 }),
      viewportConstraints: { panExtent: extent }
    })
    const animation = engine.animateViewport(
      { center: { x: 1000, y: 0 }, zoom: 2 },
      { durationMs: 100, easing: 'linear', scheduler: frame.scheduler }
    )
    frame.tick(10)
    expect(engine.getViewport().zoom).toBeCloseTo(0.29)
    expect(engine.getViewport().center.x).toBe(0)
    frame.tick(100)
    expect(engine.getViewport().center.x).toBe(75)
    expect(await animation.finished).toEqual({ status: 'completed' })
    engine.destroy()
  })
  it('keeps layout-fit camera policy authoritative while committing original node positions', () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] },
      viewport: createViewport({ width: 100, height: 100 }),
      viewportConstraints: { panExtent: extent }
    })
    engine.applyLayoutResult(
      {
        positions: [
          { id: 'a', key: 'a', position: { x: 1000, y: 1000 } },
          { id: 'b', key: 'b', position: { x: 1100, y: 1100 } }
        ],
        bounds: {
          minX: 1000,
          minY: 1000,
          maxX: 1100,
          maxY: 1100,
          width: 100,
          height: 100
        }
      },
      { fitToView: { padding: 0 } }
    )
    expect(engine.getViewport().center).toEqual({ x: 50, y: 50 })
    expect(engine.snapshot().nodes.map((node) => node.position)).toEqual([
      { x: 1000, y: 1000 },
      { x: 1100, y: 1100 }
    ])
    engine.destroy()
  })
  it('reports reentrant policy replacement during restore after honest position publication', () => {
    const source = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 10, y: 20 } }], edges: [] }
    })
    const target = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] },
      viewportConstraints: { panExtent: extent }
    })
    const state = captureSavedView(source)
    target.on('graph:changed', () =>
      target.setViewportConstraints({
        panExtent: { minX: -200, minY: -200, maxX: 200, maxY: 200 }
      })
    )
    expect(() => restoreSavedView(target, state)).toThrow(/positions/)
    expect(target.snapshot().nodes[0].position).toEqual({ x: 10, y: 20 })
    expect(target.getViewportConstraints()!.panExtent.minX).toBe(-200)
    source.destroy()
    target.destroy()
  })
  it('does not cancel on invalid policy and preserves a reentrant newer camera owner', async () => {
    const frame = clock(() => engine.setViewport({ center: { x: 7, y: 8 } }))
    const engine = createGraphEngine({
      viewport: createViewport({ width: 100, height: 100 })
    })
    const animation = engine.animateViewport(
      { center: { x: 10, y: 20 } },
      { durationMs: 100, scheduler: frame.scheduler }
    )
    expect(frame.pending()).toBe(1)
    expect(() =>
      engine.setViewportConstraints({ panExtent: { ...extent, minX: 200 } })
    ).toThrow()
    expect(frame.pending()).toBe(1)
    expect(() => engine.setViewportConstraints({ panExtent: extent })).toThrow(
      /superseded/
    )
    expect(engine.getViewportConstraints()).toBeUndefined()
    expect(engine.getViewport().center).toEqual({ x: 7, y: 8 })
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    engine.destroy()
  })
  it('reports the effective constrained Saved View camera instead of claiming exact restore', () => {
    const source = createGraphEngine({
      viewport: createViewport({
        width: 100,
        height: 100,
        center: { x: 999, y: 999 }
      })
    })
    const saved = captureSavedView(source)
    const target = createGraphEngine({
      viewport: createViewport({ width: 100, height: 100 }),
      viewportConstraints: { panExtent: extent }
    })
    const restored = restoreSavedView(target, saved)
    expect(restored.centerClamped).toBe(true)
    expect(restored.state.camera.center).toEqual({ x: 50, y: 50 })
    expect(target.getViewport().center).toEqual(restored.state.camera.center)
    source.destroy()
    target.destroy()
  })
})

describe('edge auto-pan velocity', () => {
  it.each([0.5, 1, 2])(
    'covers every side and corner with a CSS-pixel speed cap at zoom %s',
    (zoom) => {
      const time = clock()
      vi.stubGlobal('requestAnimationFrame', time.scheduler.requestFrame)
      vi.stubGlobal('cancelAnimationFrame', time.scheduler.cancelFrame)
      try {
        for (const x of [-1, 0, 1]) {
          for (const y of [-1, 0, 1]) {
            let viewport = createViewport({ zoom, width: 400, height: 200 })
            const pan = createEdgeAutoPan(
              () => viewport,
              (next) => {
                viewport = next
                return true
              }
            )
            pan.update(
              { x: (x + 1) * 200, y: (y + 1) * 100 },
              { speedPxPerSecond: 600 }
            )
            time.tick(16)
            const length = Math.max(1, Math.hypot(x, y))
            expect(viewport.center.x * zoom).toBeCloseTo((10 * x) / length)
            expect(viewport.center.y * zoom).toBeCloseTo((10 * y) / length)
            const stopped = viewport
            pan.stop()
            time.tick(20)
            expect(viewport).toBe(stopped)
          }
        }
      } finally {
        vi.unstubAllGlobals()
      }
    }
  )
})
