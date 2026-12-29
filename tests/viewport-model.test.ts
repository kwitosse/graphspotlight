import { describe, expect, it } from 'vitest'

import type { GraphBounds } from '@graphspotlight/core'
import {
  fitWorldRectangle,
  clampZoom,
  createViewport,
  fitBounds,
  panBy,
  screenToWorld,
  setViewport,
  worldToScreen,
  zoomAt,
  type ViewportState
} from '@graphspotlight/renderer'
import {
  DEFAULT_VIEWPORT_STATE,
  fitSceneExtents
} from '@graphspotlight/renderer/internal'

function expectPointCloseTo(
  actual: { readonly x: number; readonly y: number },
  expected: { readonly x: number; readonly y: number }
): void {
  expect(actual.x).toBeCloseTo(expected.x)
  expect(actual.y).toBeCloseTo(expected.y)
}

function createTestViewport(
  overrides: Partial<ViewportState> & {
    readonly center?: ViewportState['center']
  } = {}
): ViewportState {
  return createViewport({
    width: 800,
    height: 600,
    center: { x: 100, y: 50 },
    zoom: 2,
    minZoom: 0.5,
    maxZoom: 4,
    ...overrides
  })
}

describe('viewport model', () => {
  it('creates a frozen default viewport state', () => {
    const viewport = createViewport()

    expect(viewport).toEqual(DEFAULT_VIEWPORT_STATE)
    expect(Object.isFrozen(viewport)).toBe(true)
    expect(Object.isFrozen(viewport.center)).toBe(true)
  })

  it('clamps zoom through direct clamping and viewport updates', () => {
    const viewport = createTestViewport()

    expect(clampZoom(0.1, viewport.minZoom, viewport.maxZoom)).toBe(0.5)
    expect(clampZoom(20, viewport.minZoom, viewport.maxZoom)).toBe(4)
    expect(setViewport(viewport, { zoom: 0.1 }).zoom).toBe(0.5)
    expect(setViewport(viewport, { zoom: 20 }).zoom).toBe(4)
  })

  it('maps the viewport center to the middle of the screen', () => {
    const viewport = createTestViewport()

    expect(worldToScreen(viewport, viewport.center)).toEqual({
      x: 400,
      y: 300
    })
  })

  it('round-trips between world and screen coordinates', () => {
    const viewport = createTestViewport()
    const worldPoint = { x: 123.25, y: -42.5 }
    const screenPoint = worldToScreen(viewport, worldPoint)

    expectPointCloseTo(screenToWorld(viewport, screenPoint), worldPoint)
    expectPointCloseTo(
      worldToScreen(viewport, screenToWorld(viewport, { x: 12, y: 430 })),
      { x: 12, y: 430 }
    )
  })

  it('pans so visible world content follows the screen drag at zoom 1', () => {
    const viewport = createTestViewport({ center: { x: 0, y: 0 }, zoom: 1 })

    expect(panBy(viewport, { x: 10, y: -20 }).center).toEqual({
      x: -10,
      y: 20
    })
  })

  it('pans in world units scaled by the current zoom', () => {
    const viewport = createTestViewport({ center: { x: 0, y: 0 }, zoom: 2 })

    expect(panBy(viewport, { x: 10, y: -20 }).center).toEqual({
      x: -5,
      y: 10
    })
  })

  it('preserves the world point under the cursor when zooming', () => {
    const viewport = createTestViewport()
    const cursor = { x: 250, y: 175 }
    const worldBefore = screenToWorld(viewport, cursor)
    const nextViewport = zoomAt(viewport, cursor, 3.5)

    expect(nextViewport.zoom).toBe(3.5)
    expectPointCloseTo(screenToWorld(nextViewport, cursor), worldBefore)
  })

  it('preserves the cursor world point after zoom clamping', () => {
    const viewport = createTestViewport()
    const cursor = { x: 700, y: 90 }
    const worldBefore = screenToWorld(viewport, cursor)
    const nextViewport = zoomAt(viewport, cursor, 100)

    expect(nextViewport.zoom).toBe(4)
    expectPointCloseTo(screenToWorld(nextViewport, cursor), worldBefore)
  })

  it('leaves null bounds as a normalized no-op viewport', () => {
    const viewport = createTestViewport()
    const nextViewport = fitBounds(viewport, null)

    expect(nextViewport).toEqual(viewport)
    expect(Object.isFrozen(nextViewport)).toBe(true)
  })

  it('fits a zero-size single-node bounds to the point at max zoom', () => {
    const viewport = createTestViewport({ zoom: 1 })
    const bounds: GraphBounds = {
      minX: 25,
      minY: -10,
      maxX: 25,
      maxY: -10,
      width: 0,
      height: 0
    }
    const nextViewport = fitBounds(viewport, bounds)

    expect(nextViewport.center).toEqual({ x: 25, y: -10 })
    expect(nextViewport.zoom).toBe(4)
  })

  it('fits normal bounds into the available viewport area', () => {
    const viewport = createTestViewport({ zoom: 1 })
    const bounds: GraphBounds = {
      minX: -100,
      minY: -50,
      maxX: 100,
      maxY: 50,
      width: 200,
      height: 100
    }
    const nextViewport = fitBounds(viewport, bounds)

    expect(nextViewport.center).toEqual({ x: 0, y: 0 })
    expect(nextViewport.zoom).toBe(4)
  })

  it('fits bounds with padding before computing zoom', () => {
    const viewport = createTestViewport({ zoom: 1 })
    const bounds: GraphBounds = {
      minX: -100,
      minY: -50,
      maxX: 100,
      maxY: 50,
      width: 200,
      height: 100
    }
    const nextViewport = fitBounds(viewport, bounds, {
      padding: { left: 200, right: 200, top: 0, bottom: 0 }
    })

    expect(nextViewport.center).toEqual({ x: 0, y: 0 })
    expect(nextViewport.zoom).toBe(2)
  })

  it('clamps fitted zoom to the viewport zoom range', () => {
    const viewport = createTestViewport({ minZoom: 0.75, maxZoom: 3 })
    const tinyBounds: GraphBounds = {
      minX: 0,
      minY: 0,
      maxX: 10,
      maxY: 10,
      width: 10,
      height: 10
    }
    const hugeBounds: GraphBounds = {
      minX: -1000,
      minY: -1000,
      maxX: 1000,
      maxY: 1000,
      width: 2000,
      height: 2000
    }

    expect(fitBounds(viewport, tinyBounds).zoom).toBe(3)
    expect(
      fitBounds(viewport, hugeBounds, { belowMinZoom: 'clamp' }).zoom
    ).toBe(0.75)
  })

  it('throws clear errors for invalid viewport dimensions', () => {
    expect(() => createViewport({ width: 0 })).toThrow(
      'Viewport width and height must be greater than 0.'
    )
    expect(() => createViewport({ height: Number.NaN })).toThrow(
      'Viewport height must be a finite number.'
    )
  })

  it('throws clear errors for non-finite numeric inputs', () => {
    const viewport = createTestViewport()

    expect(() =>
      worldToScreen(viewport, { x: Number.POSITIVE_INFINITY, y: 0 })
    ).toThrow('World point x must be a finite number.')
    expect(() => panBy(viewport, { x: 0, y: Number.NaN })).toThrow(
      'Pan delta y must be a finite number.'
    )
    expect(() => zoomAt(viewport, { x: 0, y: 0 }, Number.NaN)).toThrow(
      'Viewport zoom must be a finite number.'
    )
  })

  it('throws clear errors for invalid bounds and padding', () => {
    const viewport = createTestViewport()

    expect(() =>
      fitBounds(
        viewport,
        {
          minX: 0,
          minY: 0,
          maxX: 1,
          maxY: 1,
          width: Number.NaN,
          height: 1
        },
        { padding: 0 }
      )
    ).toThrow('Bounds width must be a finite number.')
    expect(() => fitBounds(viewport, null, { padding: 400 })).toThrow(
      'Viewport padding must leave positive width and height.'
    )
  })
})

describe('fit maxZoom', () => {
  const viewport = createViewport({
    width: 800,
    height: 600,
    zoom: 2,
    maxZoom: 4
  })
  const bounds: GraphBounds = {
    minX: 10,
    minY: 20,
    maxX: 30,
    maxY: 40,
    width: 20,
    height: 20
  }
  const items = [{ center: { x: 20, y: 30 }, halfWidth: 10, halfHeight: 10 }]

  it('limits the fit without limiting later zoom', () => {
    for (const fitted of [
      fitBounds(viewport, bounds, { maxZoom: 1.25 }),
      fitWorldRectangle(viewport, bounds, { maxZoom: 1.25 }),
      fitSceneExtents(viewport, items, { maxZoom: 1.25 })
    ]) {
      expect(fitted.zoom).toBe(1.25)
      expect(fitted.maxZoom).toBe(4)
      expect(fitted.center.x).toBeCloseTo(20)
      expect(fitted.center.y).toBeCloseTo(30)
    }
  })

  it('leaves large scenes and empty scenes alone', () => {
    const large = { ...bounds, maxX: 2010, width: 2000 }
    expect(fitBounds(viewport, large, { maxZoom: 1.25 })).toEqual(
      fitBounds(viewport, large)
    )
    expect(fitBounds(viewport, null, { maxZoom: 1.25 }).zoom).toBe(2)
    expect(fitSceneExtents(viewport, [], { maxZoom: 1.25 }).zoom).toBe(2)
    expect(() => fitBounds(viewport, bounds, { maxZoom: 0 })).toThrow(
      'Fit maxZoom'
    )
  })
})

describe('fit below minZoom (#383)', () => {
  const bounds = {
    minX: -12500,
    minY: -12500,
    maxX: 12500,
    maxY: 12500,
    width: 25000,
    height: 25000
  }
  const base = createViewport({ width: 800, height: 600 })

  it('lowers minZoom so the whole bounds are visible by default', () => {
    const fitted = fitBounds(base, bounds)
    expect(fitted.zoom).toBeCloseTo(600 / 25000, 6)
    expect(fitted.minZoom).toBe(fitted.zoom)
    expect(fitted.center).toEqual({ x: 0, y: 0 })
  })

  it('keeps the floor when asked to clamp', () => {
    const fitted = fitBounds(base, bounds, { belowMinZoom: 'clamp' })
    expect(fitted.zoom).toBe(base.minZoom)
    expect(fitted.minZoom).toBe(base.minZoom)
  })

  it('extends the floor for rendered scene extents too', () => {
    const items = [
      { center: { x: -12000, y: 0 }, halfWidth: 10, halfHeight: 10 },
      { center: { x: 12000, y: 0 }, halfWidth: 10, halfHeight: 10 }
    ]
    const fitted = fitSceneExtents(base, items)
    expect(fitted.zoom).toBeLessThan(base.minZoom)
    expect(fitted.minZoom).toBe(fitted.zoom)
    expect(24020 * fitted.zoom).toBeLessThanOrEqual(800 + 1e-6)
  })

  it('rejects an unknown mode', () => {
    expect(() =>
      fitBounds(base, bounds, { belowMinZoom: 'nope' as 'clamp' })
    ).toThrow(/belowMinZoom/)
  })
})
