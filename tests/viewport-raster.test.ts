import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type RenderNode,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { CanvasViewportRaster } from '../packages/renderer/src/viewport-raster.js'

function fixture(count = 50_000) {
  const bitmapContext = { drawImage: vi.fn() }
  const bitmap = { width: 0, height: 0, getContext: () => bitmapContext }
  const surface = {
    width: 400,
    height: 200,
    ownerDocument: { createElement: vi.fn(() => bitmap) }
  } as unknown as HTMLCanvasElement
  const drawImage = vi.fn()
  const context = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage,
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn()
  } as unknown as CanvasRenderingContext2D
  const snapshot: RenderSnapshot = {
    viewport: createViewport({ width: 200, height: 100, zoom: 1 }),
    nodes: new Array<RenderNode>(count),
    edges: [],
    labels: [],
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    version: 1
  }
  return { bitmap, bitmapContext, surface, context, drawImage, snapshot }
}

afterEach(() => vi.useRealTimers())

describe('dense Canvas viewport preview', () => {
  it('copies one native frame, transforms it at backing resolution, then requests an exact repaint', () => {
    vi.useFakeTimers()
    const raster = new CanvasViewportRaster()
    const repaint = vi.fn()
    const { bitmap, bitmapContext, surface, context, drawImage, snapshot } =
      fixture()
    const pan = {
      ...snapshot,
      viewport: { ...snapshot.viewport, center: { x: 10, y: 5 } }
    }
    const zoom = {
      ...pan,
      viewport: { ...pan.viewport, zoom: 1.25 }
    }
    expect(raster.preview(surface, context, snapshot, pan, repaint)).toBe(true)
    expect(drawImage).toHaveBeenLastCalledWith(bitmap, -20, -10, 400, 200)
    vi.advanceTimersByTime(32)
    expect(raster.preview(surface, context, snapshot, zoom, repaint)).toBe(true)
    expect(drawImage).toHaveBeenLastCalledWith(bitmap, -75, -37.5, 500, 250)
    expect(bitmapContext.drawImage).toHaveBeenCalledTimes(1)
    expect(bitmapContext.drawImage).toHaveBeenCalledWith(surface, 0, 0)
    vi.advanceTimersByTime(32)
    expect(repaint).not.toHaveBeenCalled()
    vi.advanceTimersByTime(32)
    expect(repaint).toHaveBeenCalledTimes(1)
    expect(raster.preview(surface, context, snapshot, zoom, repaint)).toBe(
      false
    )
    raster.clear()
    expect(bitmap.width * bitmap.height).toBe(0)
  })

  it('keeps native paint for small graphs and changed content, and cancels settle on teardown', () => {
    vi.useFakeTimers()
    const raster = new CanvasViewportRaster()
    const repaint = vi.fn()
    const { surface, context, snapshot } = fixture(5_000)
    const viewport = { ...snapshot.viewport, center: { x: 10, y: 0 } }
    expect(
      raster.preview(
        surface,
        context,
        snapshot,
        { ...snapshot, viewport },
        repaint
      )
    ).toBe(false)
    const dense = { ...snapshot, nodes: new Array<RenderNode>(50_000) }
    expect(
      raster.preview(
        surface,
        context,
        dense,
        { ...dense, viewport, edges: [] },
        repaint
      )
    ).toBe(false)
    expect(
      raster.preview(surface, context, dense, { ...dense, viewport }, repaint)
    ).toBe(true)
    raster.clear()
    vi.runAllTimers()
    expect(repaint).not.toHaveBeenCalled()
  })

  it('moves the picture of few items when they are slow to draw', () => {
    vi.useFakeTimers()
    const raster = new CanvasViewportRaster()
    const { surface, context, snapshot } = fixture(1_000)
    const viewport = { ...snapshot.viewport, center: { x: 10, y: 0 } }
    const next = { ...snapshot, viewport }
    expect(raster.preview(surface, context, snapshot, next, vi.fn())).toBe(
      false
    )
    expect(
      raster.preview(surface, context, snapshot, next, vi.fn(), true)
    ).toBe(true)
    raster.clear()
  })
})
