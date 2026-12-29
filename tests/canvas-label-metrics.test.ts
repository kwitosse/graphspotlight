import { describe, expect, it, vi } from 'vitest'
import { CanvasLabelMetricsCache } from '../packages/renderer/src/canvas-label-metrics.js'
import {
  DEFAULT_RENDER_THEME,
  type RenderLabel
} from '@graphspotlight/renderer'

const label: RenderLabel = {
  id: 'label',
  ownerType: 'node',
  ownerId: 'a',
  ownerKey: 'a',
  text: 'text',
  position: { x: 0, y: 0 },
  style: {
    ...DEFAULT_RENDER_THEME.label,
    fontFamily: 'f',
    fontSize: 12,
    fontWeight: 400
  }
}
function fixture() {
  const raw = {
    width: 23,
    actualBoundingBoxLeft: -2,
    actualBoundingBoxRight: 29,
    actualBoundingBoxAscent: 13,
    actualBoundingBoxDescent: 7,
    fontBoundingBoxAscent: 15,
    fontBoundingBoxDescent: 8
  }
  const context = {
    font: '',
    direction: 'ltr',
    textAlign: 'start',
    textBaseline: 'top',
    measureText: vi.fn(() => raw)
  }
  const inherited = {
    language: '',
    getAttribute: vi.fn(() => inherited.language)
  }
  const canvas = {
    closest: vi.fn(() => inherited),
    ownerDocument: { documentElement: { lang: '' } }
  }
  const cache = new CanvasLabelMetricsCache(
    context as unknown as CanvasRenderingContext2D,
    canvas as unknown as HTMLCanvasElement
  )
  return { raw, context, canvas, inherited, cache }
}

describe('context-owned bounded label metrics', () => {
  it('copies all scalar metrics, reuses them across passes and does not retain native TextMetrics', () => {
    const { cache, context, raw } = fixture()
    const first = cache.createPass()('same', label)
    expect(first).toEqual(raw)
    expect(first).not.toBe(raw)
    expect(Object.isFrozen(first)).toBe(true)
    raw.width = 999
    raw.actualBoundingBoxRight = 999
    expect(cache.createPass()('same', label)).toBe(first)
    expect(context.measureText).toHaveBeenCalledTimes(1)
    cache.clear()
    expect(cache.createPass()('same', label).width).toBe(999)
    expect(context.measureText).toHaveBeenCalledTimes(2)
  })

  it.each([
    'fontKerning',
    'fontStretch',
    'fontVariantCaps',
    'letterSpacing',
    'wordSpacing',
    'textRendering',
    'lang'
  ])(
    'separates actual %s state while retaining valid earlier entries',
    (field) => {
      const { cache, context } = fixture()
      const state = context as unknown as Record<string, unknown>
      const measure = cache.createPass()
      measure('same', label)
      state[field] = 'changed'
      measure('same', label)
      state[field] = undefined
      measure('same', label)
      expect(context.measureText).toHaveBeenCalledTimes(2)
    }
  )

  it('knows that Chrome tells the default spacing in two ways', () => {
    const { cache, context } = fixture()
    const layouts = []
    for (const spacing of ['', '0px', '']) {
      Object.assign(context, { letterSpacing: spacing, wordSpacing: spacing })
      const measure = cache.createPass()
      measure('same', label)
      layouts.push(measure.layouts)
    }
    expect(context.measureText).toHaveBeenCalledTimes(1)
    expect(new Set(layouts).size).toBe(1)
  })

  it('separates fonts, RTL shaping and exact fragment text', () => {
    const { cache, context } = fixture(),
      measure = cache.createPass()
    measure('same', label)
    measure('same', { ...label, style: { ...label.style, fontWeight: 700 } })
    measure('same', { ...label, style: { ...label.style, direction: 'rtl' } })
    measure('different', label)
    measure('same', label)
    expect(context.measureText).toHaveBeenCalledTimes(4)
  })

  it('resolves language once per pass and invalidates keys for inherited/document language changes', () => {
    const { cache, context, canvas, inherited } = fixture()
    let measure = cache.createPass()
    measure('same', label)
    measure('same', label)
    measure('other', label)
    expect(canvas.closest).toHaveBeenCalledTimes(1)
    expect(inherited.getAttribute).toHaveBeenCalledTimes(1)
    inherited.language = 'ar'
    measure = cache.createPass()
    measure('same', label)
    canvas.ownerDocument.documentElement.lang = 'ja'
    measure = cache.createPass()
    measure('same', label)
    expect(context.measureText).toHaveBeenCalledTimes(4)
  })

  it('evicts the least recently used entry at the independent 16384-entry limit', () => {
    const { cache, context } = fixture(),
      measure = cache.createPass()
    for (let i = 0; i < 16384; i++) measure(String(i), label)
    expect(context.measureText).toHaveBeenCalledTimes(16384)
    measure('0', label) // Protect an old entry.
    expect(context.measureText).toHaveBeenCalledTimes(16384)
    measure('new', label)
    measure('0', label)
    expect(context.measureText).toHaveBeenCalledTimes(16385)
    measure('1', label)
    expect(context.measureText).toHaveBeenCalledTimes(16386)
  })

  it('includes inherited language across a shadow host without per-fragment DOM traversal', () => {
    const { cache, context, canvas, inherited } = fixture()
    const host = { closest: vi.fn(() => inherited) }
    canvas.closest.mockReturnValue(null as unknown as typeof inherited)
    Object.assign(canvas, { getRootNode: () => ({ host }) })
    cache.createPass()('same', label)
    inherited.language = 'ar'
    const measure = cache.createPass()
    measure('same', label)
    measure('same', label)
    expect(host.closest).toHaveBeenCalledTimes(2)
    expect(canvas.closest).toHaveBeenCalledTimes(2)
    expect(context.measureText).toHaveBeenCalledTimes(2)
  })

  it('evicts by total key units before reaching the entry limit, and never caches oversized text/state', () => {
    const { cache, context } = fixture(),
      measure = cache.createPass()
    const long = (i: number) => `${i}:` + 'x'.repeat(1200)
    for (let i = 0; i < 300; i++) measure(long(i), label)
    expect(context.measureText).toHaveBeenCalledTimes(300)
    measure(long(299), label)
    expect(context.measureText).toHaveBeenCalledTimes(300)
    measure(long(0), label)
    expect(context.measureText).toHaveBeenCalledTimes(301)
    const oversized = '🧪'.repeat(2049)
    measure(oversized, label)
    measure(oversized, label)
    expect(context.measureText).toHaveBeenLastCalledWith(oversized)
    expect(context.measureText).toHaveBeenCalledTimes(303)
    Object.assign(context, { lang: 'z'.repeat(5000) })
    measure('short', label)
    measure('short', label)
    expect(context.measureText).toHaveBeenCalledTimes(305)
  })

  it('never shares metrics between contexts and does not cache failed or invalidated-in-flight measurements', () => {
    const a = fixture(),
      b = fixture()
    b.raw.width = 42
    expect(a.cache.createPass()('same', label).width).toBe(23)
    expect(b.cache.createPass()('same', label).width).toBe(42)
    a.context.measureText.mockImplementationOnce(() => {
      throw Error('failed')
    })
    const measure = a.cache.createPass()
    expect(() => measure('new', label)).toThrow('failed')
    measure('new', label)
    a.context.measureText.mockImplementationOnce(() => {
      a.cache.clear()
      return a.raw
    })
    measure('reentrant', label)
    measure('reentrant', label)
    expect(a.context.measureText).toHaveBeenCalledTimes(5)
  })
})
