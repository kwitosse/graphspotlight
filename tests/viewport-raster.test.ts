import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type RenderNode,
  type RenderSnapshot,
  type ViewportState,
  worldToScreen
} from '@graphspotlight/renderer'
import {
  CanvasViewportRaster,
  type PicturePart
} from '../packages/renderer/src/viewport-raster.js'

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

describe('a picture that moves with the elements of an app', () => {
  const setup = () => {
    vi.useFakeTimers()
    const element = (tag: string) => ({
      isFrame: tag === 'div',
      style: {} as Record<string, string>,
      width: 0,
      height: 0,
      parentNode: null as unknown,
      setAttribute() {},
      append() {},
      remove() {
        this.parentNode = null
      },
      getContext() {
        return { fillRect() {}, fillStyle: '', canvas: this }
      }
    })
    const made: ReturnType<typeof element>[] = []
    const surface = {
      width: 400,
      height: 200,
      style: {} as Record<string, string>,
      ownerDocument: {
        createElement: (tag: string) => {
          made.push(element(tag))
          return made.at(-1)
        }
      },
      after(frame: { parentNode: unknown }) {
        frame.parentNode = this
      }
    }
    const { snapshot } = fixture(200)
    const raster = new CanvasViewportRaster()
    /** The camera and the painted share of each canvas. */
    const pictures = new Map<
      unknown,
      { viewport: ViewportState; done: number; steps: number }
    >()
    let starts = 0
    const paint = vi.fn(
      (
        { canvas }: CanvasRenderingContext2D,
        viewport: ViewportState,
        _ratio: number,
        _calm?: RenderSnapshot,
        part?: PicturePart
      ) => {
        const { from, to } = part!
        if (from === 0) starts++
        const picture =
          from === 0 ? { viewport, done: 0, steps: 0 } : pictures.get(canvas)!
        expect(from).toBe(picture.done)
        expect(to).toBeGreaterThan(from)
        picture.done = to
        picture.steps++
        pictures.set(canvas, picture)
      }
    )
    const started = () => starts
    /** What the page shows: a complete picture, and where it is. */
    const shown = () => {
      const visible = made.filter(
        ({ isFrame, style }) =>
          !isFrame && style.opacity === '' && style.display !== 'none'
      )
      expect(visible).toHaveLength(1)
      const picture = pictures.get(visible[0])!
      expect(picture.done).toBe(1)
      const [scale, , , , left, top] = visible[0].style.transform
        .slice('matrix('.length, -1)
        .split(',')
        .map(Number)
      return { ...picture, scale, left, top }
    }
    /** No side of the page is empty, and every point is where it belongs. */
    const expectRight = (viewport: ViewportState) => {
      const { viewport: picture, scale, left, top } = shown()
      for (const point of [
        { x: 0, y: 0 },
        { x: 37.5, y: -21.25 }
      ]) {
        const inPicture = worldToScreen(picture, point)
        const onPage = worldToScreen(viewport, point)
        expect(inPicture.x * scale + left).toBeCloseTo(onPage.x, 9)
        expect(inPicture.y * scale + top).toBeCloseTo(onPage.y, 9)
      }
      expect(left).toBeLessThanOrEqual(0)
      expect(top).toBeLessThanOrEqual(0)
      expect(left + picture.width * scale).toBeGreaterThanOrEqual(200)
      expect(top + picture.height * scale).toBeGreaterThanOrEqual(100)
    }
    const repaint = vi.fn()
    const move = (x: number, y: number, zoom: number, optional = false) => {
      const viewport = { ...snapshot.viewport, center: { x, y }, zoom }
      const moved = raster.move(
        surface as unknown as HTMLCanvasElement,
        snapshot,
        { ...snapshot, viewport },
        2,
        paint,
        repaint,
        { optional }
      )
      return { moved, viewport }
    }
    return {
      surface,
      frame: () => made.find((part) => part.isFrame)!,
      picture: () => made.find((part) => !part.isFrame)!,
      raster,
      started,
      repaint,
      move,
      shown,
      expectRight
    }
  }

  it('puts every point where the camera shows it', () => {
    const { started, move, expectRight } = setup()
    for (const [x, y, zoom] of [
      [3.3, 1.7, 1],
      [8.4, -4.9, 1],
      [7.2, 1.1, 1.083],
      [260, 40, 0.5]
    ]) {
      const { moved, viewport } = move(x, y, zoom)
      expect(moved).toBe(true)
      expectRight(viewport)
    }
    // Only the jump at the end leaves the first picture.
    expect(started()).toBe(2)
  })

  it.each([
    ['zooming in', (n: number) => [0, 0, 1.012 ** n]],
    ['zooming out', (n: number) => [0, 0, 1.012 ** -n]],
    ['panning', (n: number) => [n * 1.5, n * -0.4, 1]]
  ])('paints the next picture in small parts while %s', (_, camera) => {
    const { started, move, shown, expectRight } = setup()
    for (let frame = 1; frame < 150; frame++) {
      const [x, y, zoom] = camera(frame)
      const { moved, viewport } = move(x, y, zoom)
      expect(moved).toBe(true)
      expectRight(viewport)
      // All but the first, which nothing announced.
      if (started() > 2) expect(shown().steps).toBeGreaterThanOrEqual(6)
    }
    expect(started()).toBeGreaterThan(3)
  })

  it('stays right when the camera turns around or jumps', () => {
    const { move, expectRight } = setup()
    for (let frame = 0; frame < 200; frame++) {
      const { moved, viewport } = move(
        70 * Math.sin(frame / 9) + (frame === 120 ? 900 : 0),
        30 * Math.cos(frame / 7),
        1.9 ** Math.sin(frame / 11)
      )
      expect(moved).toBe(true)
      expectRight(viewport)
    }
  })

  it('gives way to an exact picture at rest', () => {
    const { surface, frame, picture, raster, repaint, move } = setup()
    move(5, 0, 1)
    expect(surface.style.opacity).toBe('0')
    vi.advanceTimersByTime(100)
    move(9, 0, 1)
    vi.advanceTimersByTime(100)
    expect(repaint).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(repaint).toHaveBeenCalledTimes(1)
    expect(move(9, 0, 1).moved).toBe(false)
    raster.clear()
    expect(surface.style.opacity).toBe('')
    expect(frame().parentNode).toBeNull()
    expect(picture().width).toBe(0)
  })
  it('paints only the page for a while when the camera leaves pictures at once', () => {
    const { raster, started, move: tryMove } = setup()
    const move = (x: number) => {
      const { moved } = tryMove(x, 0, 1, true)
      // The renderer paints the page itself then.
      if (!moved) raster.clear()
      return moved
    }
    expect(move(5)).toBe(true)
    // The next frame is already somewhere else.
    expect(move(400)).toBe(false)
    expect(move(410)).toBe(false)
    expect(started()).toBe(1)
    let frames = 0
    while (!move(410 + frames) && frames < 100) frames++
    expect(frames).toBeLessThan(40)
    expect(started()).toBe(2)
  })
})
