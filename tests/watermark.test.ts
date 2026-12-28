// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { addWatermark, type GraphSvgExport } from '@graphspotlight/renderer'

const drawing = (width = 400, height = 300): GraphSvgExport => ({
  type: 'image/svg+xml',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g/></svg>`,
  dataUrl: '',
  width,
  height,
  viewBox: [0, 0, width, height],
  scope: 'graph',
  empty: false,
  omittedLayerIds: [],
  includedLayerIds: [],
  unboundedLayerIds: [],
  omittedVisuals: [],
  rasterVisualIds: [],
  containsRasterImages: false,
  fontFamilies: ['Inter']
})
const read = (svg: string) => {
  const [, angle, opacity] =
    /<g transform="rotate\((\S+) \S+ \S+\)" opacity="([^"]+)">/.exec(svg)!
  const [, x, y, anchor, font, size, color, text] =
    /<text x="([^"]+)" y="([^"]+)" text-anchor="([^"]+)" font-family="([^"]+)" font-size="([^"]+)" font-weight="600" fill="([^"]+)">(.*)<\/text><\/g><\/svg>$/.exec(
      svg
    )!
  return {
    angle: Number(angle),
    opacity: Number(opacity),
    x: Number(x),
    y: Number(y),
    size: Number(size),
    anchor,
    font,
    color,
    text
  }
}

describe('watermark', () => {
  it('runs across the middle of an SVG and keeps the drawing', () => {
    const before = drawing()
    const after = addWatermark(before, { text: 'DRAFT' })
    const mark = read(after.svg)
    expect(mark.text).toBe('DRAFT')
    expect(mark.anchor).toBe('middle')
    expect(mark.opacity).toBe(0.2)
    // Along the diagonal of 400 by 300.
    expect(mark.angle).toBeCloseTo(-36.87, 1)
    expect(Math.hypot(mark.x - 200, mark.y - 150)).toBeLessThan(mark.size / 2)
    expect(mark.size).toBe(100)
    expect(after.svg.startsWith(before.svg.slice(0, -6))).toBe(true)
    expect(decodeURIComponent(after.dataUrl.split(',')[1]!)).toBe(after.svg)
    expect(after.fontFamilies).toEqual(['Inter', 'system-ui, sans-serif'])
    expect(before.svg).not.toContain('DRAFT')
    // A longer text gets smaller letters.
    const long = addWatermark(before, { text: 'NOT FOR CUSTOMERS' })
    expect(read(long.svg).size).toBeLessThan(40)
  })

  it('stands in each corner with its own look', () => {
    const at = (
      position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
    ) => read(addWatermark(drawing(), { text: 'Source', position }).svg)
    expect(at('top-left')).toMatchObject({ x: 12, anchor: 'start', angle: 0 })
    expect(at('top-right')).toMatchObject({ x: 388, anchor: 'end' })
    expect(at('bottom-left')).toMatchObject({ x: 12, y: 288 })
    expect(at('bottom-right')).toMatchObject({ x: 388, y: 288, size: 12 })
    expect(at('top-left').y).toBeLessThan(30)
    const own = addWatermark(drawing(), {
      text: '<b> & "co"',
      position: 'bottom-left',
      color: '#ff0000',
      opacity: 0.5,
      fontSize: 20,
      fontFamily: 'Georgia'
    })
    expect(read(own.svg)).toMatchObject({
      text: '&lt;b&gt; &amp; &quot;co&quot;',
      color: '#ff0000',
      opacity: 0.5,
      size: 20,
      font: 'Georgia'
    })
  })

  it('names a wrong option', () => {
    const mark = (options: object) => () =>
      addWatermark(drawing(), { text: 'DRAFT', ...options })
    expect(mark({ text: ' ' })).toThrow('needs a text')
    expect(mark({ opacity: 2 })).toThrow('from 0 to 1')
    expect(mark({ fontSize: 0 })).toThrow('must be positive')
  })

  it('paints a bitmap again in its own resolution', async () => {
    const calls: unknown[][] = []
    const context = new Proxy({} as Record<string, unknown>, {
      get:
        (_, key) =>
        (...values: unknown[]) =>
          calls.push([key, ...values]),
      set: (_, key, value) => calls.push([key, value]) > 0
    })
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
      toDataURL: (type: string) => `data:${type};marked`
    }
    const createElement = vi
      .spyOn(document, 'createElement')
      .mockReturnValue(canvas as never)
    const decode = vi
      .spyOn(HTMLImageElement.prototype, 'decode')
      .mockResolvedValue()
    const marked = await addWatermark(
      {
        dataUrl: 'data:image/png;plain',
        type: 'image/png',
        width: 800,
        height: 600,
        displayWidth: 400,
        displayHeight: 300,
        pixelRatio: 2,
        backgroundColor: '#ffffff'
      },
      { text: 'DRAFT', position: 'bottom-right' }
    )
    createElement.mockRestore()
    decode.mockRestore()
    expect(marked.dataUrl).toBe('data:image/png;marked')
    expect(marked.width).toBe(800)
    expect([canvas.width, canvas.height]).toEqual([800, 600])
    expect(calls).toContainEqual(['scale', 2, 2])
    expect(calls).toContainEqual(['translate', 388, 288])
    expect(calls).toContainEqual(['fillText', 'DRAFT', 0, 0])
  })
})
