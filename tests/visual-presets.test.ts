import { describe, expect, it, vi } from 'vitest'
import {
  createCanvasRingVisual,
  createCanvasIconVisual,
  createCanvasMeterVisual,
  withCanvasNodeBadge,
  createCanvasImageVisual,
  DEFAULT_RENDER_THEME,
  DEFAULT_INTERACTION_RENDER_STATE,
  createViewport,
  type CanvasImageAsset,
  type CanvasImageState,
  type CanvasNodeVisualContext
} from '@graphspotlight/renderer'

function fixture(): CanvasNodeVisualContext {
  const node = {
    id: 'a',
    key: 'a',
    position: { x: 0, y: 0 },
    radius: 30,
    size: { width: 60, height: 60 },
    attributes: {},
    needsLayout: false,
    style: DEFAULT_RENDER_THEME.node
  }
  return {
    node,
    snapshot: {
      nodes: [node],
      edges: [],
      labels: [],
      theme: DEFAULT_RENDER_THEME,
      interaction: DEFAULT_INTERACTION_RENDER_STATE,
      viewport: createViewport()
    },
    bounds: { minX: -30, minY: -30, maxX: 30, maxY: 30 },
    invalidate() {}
  }
}
function drawing() {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    rect: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn()
  }
}

describe('bounded reusable visual presets', () => {
  it('preserves resolved interaction outlines and honors disabled node strokes', () => {
    const visual = fixture()
    const emphasized = {
      ...visual,
      node: {
        ...visual.node,
        style: { ...visual.node.style, stroke: '#aabbcc', strokeWidth: 2 }
      },
      snapshot: { ...visual.snapshot, viewport: createViewport({ zoom: 2 }) }
    }
    for (const preset of [
      createCanvasRingVisual({ radius: 10 }),
      createCanvasIconVisual({ size: 20, icon: 'server' }),
      createCanvasMeterVisual({ width: 20, height: 10, value: () => 0.5 })
    ]) {
      const context = drawing()
      preset.draw(context as unknown as CanvasRenderingContext2D, emphasized)
      expect(context.strokeStyle).toBe('#aabbcc')
      expect(context.lineWidth).toBe(1)
    }
    const context = drawing()
    createCanvasRingVisual({ radius: 10 }).draw(
      context as unknown as CanvasRenderingContext2D,
      {
        ...visual,
        node: {
          ...visual.node,
          style: { ...visual.node.style, strokeWidth: 0 }
        }
      }
    )
    expect(context.stroke).not.toHaveBeenCalled()
  })
  it('creates a ring with a matching empty hit region and separate outline paths', () => {
    const ring = createCanvasRingVisual({ radius: 20, innerRadius: 8 })
    const context = drawing(),
      visual = fixture()
    expect(ring.bounds(visual.node)).toEqual({
      minX: -20,
      minY: -20,
      maxX: 20,
      maxY: 20
    })
    expect(ring.hitTest({ x: 0, y: 0 }, visual)).toBe(false)
    expect(ring.hitTest({ x: 12, y: 0 }, visual)).toBe(true)
    expect(ring.hitTest({ x: 21, y: 0 }, visual)).toBe(false)
    ring.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.fill).toHaveBeenCalledWith('evenodd')
    expect(context.stroke).toHaveBeenCalledTimes(2)
    expect(() => createCanvasRingVisual({ radius: 8, innerRadius: 8 })).toThrow(
      'Inner radius'
    )
    expect(() => createCanvasRingVisual({ radius: -1 })).toThrow('positive')
  })

  it.each(['server', 'document', 'image'] as const)(
    'draws deterministic %s icons without assets or fonts',
    (icon) => {
      const visual = createCanvasIconVisual({ size: 20, icon })
      const context = drawing(),
        environment = fixture()
      visual.draw(context as unknown as CanvasRenderingContext2D, environment)
      expect(visual.svg?.(environment).length).toBeGreaterThan(2)
      expect(context.fillRect).toHaveBeenCalledWith(-10, -10, 20, 20)
      expect(context.stroke).toHaveBeenCalled()
      expect(visual.hitTest({ x: 9, y: 9 }, environment)).toBe(true)
      expect(visual.hitTest({ x: 11, y: 0 }, environment)).toBe(false)
      expect(context.save.mock.calls.length).toBe(
        context.restore.mock.calls.length
      )
    }
  )

  it('clamps finite meter values and rejects nonfinite values or ranges', () => {
    let value = 0.25
    const meter = createCanvasMeterVisual({
      width: 40,
      height: 10,
      value: () => value
    })
    const context = drawing(),
      visual = fixture()
    meter.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.fillRect).toHaveBeenLastCalledWith(-20, -5, 10, 10)
    value = 2
    meter.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.fillRect).toHaveBeenLastCalledWith(-20, -5, 40, 10)
    value = NaN
    expect(() =>
      meter.draw(context as unknown as CanvasRenderingContext2D, visual)
    ).toThrow('finite')
    expect(() =>
      createCanvasMeterVisual({
        width: 40,
        height: 10,
        min: -1e308,
        max: 1e308,
        value: () => 0
      })
    ).toThrow('range')
  })

  it('unions badge geometry with base bounds and keeps precise base/badge hit regions', () => {
    const base = createCanvasRingVisual({ radius: 10, innerRadius: 5 })
    const badged = withCanvasNodeBadge(base, {
      x: 12,
      y: 0,
      radius: 4,
      text: '3'
    })
    const visual = fixture(),
      context = drawing()
    expect(badged.bounds(visual.node)).toEqual({
      minX: -10,
      minY: -10,
      maxX: 16,
      maxY: 10
    })
    expect(badged.hitTest({ x: 0, y: 0 }, visual)).toBe(false)
    expect(badged.hitTest({ x: 15, y: 0 }, visual)).toBe(true)
    expect(badged.hitTest({ x: 15, y: 8 }, visual)).toBe(false)
    badged.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.fillText).toHaveBeenCalledWith('3', 12, 0, 6.4)
    expect(badged.svg?.(visual)).toEqual([
      ...base.svg!(visual),
      expect.objectContaining({ type: 'circle', cx: 12, r: 4 }),
      expect.objectContaining({ type: 'text', text: '3' })
    ])
    expect(() =>
      withCanvasNodeBadge(base, { x: Infinity, y: 0, radius: 4 })
    ).toThrow('finite')
  })

  it('draws deterministic fallback until export-ready and computes contain/cover crop geometry', () => {
    let state: CanvasImageState = {
      status: 'loading',
      url: 'image',
      exportReady: false
    }
    const asset: CanvasImageAsset = {
      url: 'image',
      getState: () => state,
      subscribe: () => () => {},
      retry() {},
      cancel() {},
      dispose() {}
    }
    const contain = createCanvasImageVisual(asset, { width: 50, height: 30 })
    const context = drawing(),
      visual = fixture()
    contain.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.drawImage).not.toHaveBeenCalled()
    expect(context.fillRect).toHaveBeenCalled()
    const source = {} as CanvasImageSource
    state = {
      status: 'ready',
      url: 'image',
      exportReady: true,
      source,
      width: 20,
      height: 10
    }
    contain.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.drawImage).toHaveBeenLastCalledWith(
      source,
      -25,
      -12.5,
      50,
      25
    )
    const cover = createCanvasImageVisual(asset, {
      width: 50,
      height: 30,
      fit: 'cover'
    })
    cover.draw(context as unknown as CanvasRenderingContext2D, visual)
    const crop = context.drawImage.mock.lastCall!
    expect(crop[1]).toBeCloseTo(5 / 3)
    expect(crop.slice(3)).toEqual([50 / 3, 10, -25, -15, 50, 30])
    expect(cover.hitTest({ x: 24, y: 14 }, visual)).toBe(true)
    expect(cover.hitTest({ x: 26, y: 0 }, visual)).toBe(false)
    state = { status: 'cancelled', url: 'image', exportReady: false }
    context.drawImage.mockClear()
    contain.draw(context as unknown as CanvasRenderingContext2D, visual)
    expect(context.drawImage).not.toHaveBeenCalled()
  })
})
