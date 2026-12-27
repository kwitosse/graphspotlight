import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  DEFAULT_RENDER_THEME,
  createViewport,
  layoutLabelText,
  resolveRenderLabelLayouts,
  resolveRenderTheme,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const style = { ...DEFAULT_RENDER_THEME.label, fontSize: 10 }
const measure = (text: string) => ({ width: Array.from(text).length * 10 })
const texts = (result: ReturnType<typeof layoutLabelText>) =>
  result.lines.map((line) => line.text)
function snapshot(): RenderSnapshot {
  let result!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: '日本語\nمرحبا بالعالم', position: { x: 0, y: 0 } }
      ]
    },
    viewport: createViewport({ width: 500, height: 400 }),
    theme: { label: { maxWidth: 60, maxLines: 3, direction: 'rtl' } },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        result = value
      }
    }
  })
  engine.render()
  engine.destroy()
  return result
}

describe('bounded plain-text label layout', () => {
  it('keeps screen borders centered and world borders inside the measured block', () => {
    const base = snapshot()
    const source = base.labels[0]!
    const input = {
      ...base,
      viewport: { ...base.viewport, zoom: 0.25 },
      labels: [
        {
          ...source,
          style: {
            ...source.style,
            backgroundStroke: '#246',
            backgroundStrokeWidth: 2
          }
        }
      ]
    }
    const [label] = resolveRenderLabelLayouts(input, measure, {
      mode: 'all',
      worldSize: { minPixels: 8, minBackgroundStrokePixels: 3 }
    }).labels
    expect(label.style.fontSize).toBe(8)
    expect(label.authoredFontSize).toBe(source.style.fontSize)
    expect(label.backgroundStrokeWidth).toBe(3)
    expect(label.backgroundBorderWidth).toBeUndefined()
    expect(label.screenExtent).toBeUndefined()

    const [screen] = resolveRenderLabelLayouts(input, measure, {
      mode: 'all'
    }).labels
    expect(screen.style.fontSize).toBe(source.style.fontSize)
    expect(screen.backgroundBorderWidth).toBe(2)
    expect(screen.backgroundStrokeWidth).toBe(2)
    expect(screen.screenExtent).toEqual({
      width: screen.textLayout.width + 2,
      height: screen.textLayout.height + 2
    })
  })

  it('preserves explicit CRLF/CR/LF and empty lines without changing full text', () => {
    const text = 'one\r\ntwo\r\n\nthree\rfour'
    const result = layoutLabelText(text, style, measure)
    expect(texts(result)).toEqual(['one', 'two', '', 'three', 'four'])
    expect(result.fullText).toBe(text)
    expect(result.truncated).toBe(false)
    expect(result.lines[1].baseline - result.lines[0].baseline).toBe(12)
    expect(Object.isFrozen(result.lines[0])).toBe(true)
    expect(Object.isFrozen(result.lines)).toBe(true)
  })
  it('wraps words and CJK while keeping combining/emoji graphemes together', () => {
    expect(
      texts(layoutLabelText('hello world', { ...style, maxWidth: 60 }, measure))
    ).toEqual(['hello', 'world'])
    expect(
      texts(layoutLabelText('日本語文字', { ...style, maxWidth: 20 }, measure))
    ).toEqual(['日本', '語文', '字'])
    const metrics = (text: string) => ({
      width:
        [
          ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
            text
          )
        ].length * 10
    })
    expect(
      texts(layoutLabelText('e\u0301👨‍👩‍👧‍👦Z', { ...style, maxWidth: 10 }, metrics))
    ).toEqual(['e\u0301', '👨‍👩‍👧‍👦', 'Z'])
  })
  it.each([
    [
      'closing marks stay with their word',
      '東京都庁舎。新宿区',
      50,
      '東京都庁|舎。新宿区'
    ],
    [
      'opening marks go to the next line',
      '開始「東京」終了',
      30,
      '開始|「東|京」終|了'
    ],
    ['hyphens end a line', 'payment-gateway', 100, 'payment-|gateway'],
    ['a minus stays with its number', 'range 5-10 abc', 70, 'range|5-10|abc'],
    ['Thai breaks between words', 'ระบบชำระเงิน', 50, 'ระบบ|ชำระ|เงิน'],
    ['no line starts with a space', '서울 특별시 중구', 60, '서울 특별시|중구']
  ])('%s', (_, text, maxWidth, lines) => {
    const segmenter = new Intl.Segmenter()
    const letters = (part: string) => ({
      width: [...segmenter.segment(part)].length * 10
    })
    const layout = layoutLabelText(text, { ...style, maxWidth }, letters)
    expect(texts(layout).join('|')).toBe(lines)
  })
  it('fits ellipsis and reports truncation at line limits and impossible widths', () => {
    const text = 'abcdefghi'
    const result = layoutLabelText(
      text,
      { ...style, maxWidth: 30, maxLines: 2 },
      measure
    )
    expect(texts(result)).toEqual(['abc', 'de…'])
    expect(result.fullText).toBe(text)
    expect(result.truncated).toBe(true)
    expect(
      texts(layoutLabelText('x', { ...style, maxWidth: 1 }, measure))
    ).toEqual([''])
    expect(
      texts(
        layoutLabelText(
          'a\nb',
          { ...style, maxLines: 1, ellipsis: '' },
          measure
        )
      )
    ).toEqual(['a'])
  })
  it('retains logical RTL text and leaves bidi shaping to the metrics/draw provider', () => {
    const result = layoutLabelText(
      'مرحبا 123 עולם',
      { ...style, direction: 'rtl' },
      measure
    )
    expect(result.direction).toBe('rtl')
    expect(texts(result)).toEqual(['مرحبا 123 עולם'])
  })
  it('uses glyph extents, backing padding and requested line height in one measured box', () => {
    const result = layoutLabelText(
      'a\nb',
      { ...style, lineHeight: 20, backgroundPadding: 4 },
      () => ({
        width: 10,
        actualBoundingBoxLeft: 15,
        actualBoundingBoxAscent: 12,
        actualBoundingBoxDescent: 5
      })
    )
    expect(result.width).toBe(41)
    expect(result.height).toBe(49)
    expect(result.lines[1].baseline - result.lines[0].baseline).toBe(20)
  })
  it('extends the measured backing by side and offsets text inside the backing', () => {
    const symmetric = layoutLabelText(
      'a\nb',
      { ...style, backgroundPadding: 4 },
      measure
    )
    const asymmetric = layoutLabelText(
      'a\nb',
      {
        ...style,
        backgroundPadding: 4,
        backgroundInsets: { left: 12, right: 0, top: 8 }
      },
      measure
    )
    expect(asymmetric.width).toBe(symmetric.width + 4)
    expect(asymmetric.height).toBe(symmetric.height + 4)
    expect(asymmetric.lines.map((line) => line.x)).toEqual([6, 6])
    expect(asymmetric.lines[0].baseline).toBe(symmetric.lines[0].baseline + 2)
    expect(() =>
      layoutLabelText(
        'a',
        { ...style, backgroundInsets: { right: -1 } },
        measure
      )
    ).toThrow(RangeError)
  })
  it('caps input work while preserving the source reference and surrogate pairs', () => {
    const measureText = vi.fn(measure)
    const text = 'x'.repeat(65535) + '😀' + 'x'.repeat(100000)
    const result = layoutLabelText(text, style, measureText)
    expect(result.fullText).toBe(text)
    expect(result.truncated).toBe(true)
    expect(result.lines[0].text).toBe('x'.repeat(65535) + '…')
    expect(
      measureText.mock.calls.every(([value]) => value.length <= 65536)
    ).toBe(true)
    expect(measureText.mock.calls.length).toBeLessThan(25)
  })
  it('measures an ordinary unformatted label once', () => {
    const provider = vi.fn(measure)
    const result = layoutLabelText('  ordinary text  ', style, provider)
    expect(texts(result)).toEqual(['  ordinary text  '])
    expect(provider).toHaveBeenCalledTimes(1)
  })

  it('keeps em anchoring stable when accented glyphs extend beyond the font box', () => {
    const ordinary = layoutLabelText('a', style, () => ({
      width: 10,
      fontBoundingBoxAscent: 9,
      fontBoundingBoxDescent: 3,
      actualBoundingBoxAscent: 7,
      actualBoundingBoxDescent: 0
    }))
    const accent = layoutLabelText('Ấ', style, () => ({
      width: 10,
      fontBoundingBoxAscent: 9,
      fontBoundingBoxDescent: 3,
      actualBoundingBoxAscent: 14,
      actualBoundingBoxDescent: 0
    }))
    expect(accent.lines[0].baseline).toBe(ordinary.lines[0].baseline)
    expect(accent.nodeAnchorOffset).toBe(ordinary.nodeAnchorOffset)
    expect(accent.height).toBeGreaterThan(ordinary.height)
    expect(accent.nodeAnchorOffset + accent.lines[0].baseline).toBe(9)
  })
  it.each([
    { maxWidth: 0 },
    { maxWidth: Infinity },
    { maxLines: 257 },
    { maxLines: 0.5 },
    { lineHeight: -1 },
    { backgroundPadding: NaN }
  ])('rejects invalid options %s', (options) => {
    expect(() =>
      layoutLabelText('a', { ...style, ...options }, measure)
    ).toThrow(RangeError)
  })
  it('rejects nonfinite measurement extents and dimension overflow', () => {
    expect(() =>
      layoutLabelText('a', style, () => ({ width: Infinity }))
    ).toThrow(RangeError)
    expect(() =>
      layoutLabelText('a', style, () => ({
        width: 1,
        actualBoundingBoxLeft: Infinity
      }))
    ).toThrow(RangeError)
    expect(() =>
      layoutLabelText('a\nb\nc', { ...style, lineHeight: 1e308 }, measure)
    ).toThrow(RangeError)
  })
  it('resolves style through the normal theme pipeline', () => {
    expect(
      resolveRenderTheme({
        label: {
          maxWidth: 70,
          maxLines: 2,
          direction: 'rtl',
          backgroundFill: '#fff',
          lineHeight: 18,
          ellipsis: '...'
        }
      }).label
    ).toMatchObject({
      maxWidth: 70,
      maxLines: 2,
      direction: 'rtl',
      backgroundFill: '#fff',
      lineHeight: 18,
      ellipsis: '...'
    })
  })
})

describe('shared positioned label layouts', () => {
  it('reuses exactly the layout size for measured placement rectangles', () => {
    const input = snapshot()
    const before = JSON.stringify(input)
    const result = resolveRenderLabelLayouts(input, measure, {
      mode: 'placement',
      maxPlacementMs: 1000,
      collisionPadding: 0
    })
    const label = result.labels[0]
    const placed = result.placementReport!.placements[0]
    expect(placed.status).toBe('placed')
    expect(placed.bounds!.right - placed.bounds!.left).toBeCloseTo(
      label.textLayout.width
    )
    expect(placed.bounds!.bottom - placed.bounds!.top).toBeCloseTo(
      label.textLayout.height
    )
    expect(label.screenPoint).toEqual(placed.screenCenter)
    expect(label.textLayout.fullText).toBe(input.labels[0].text)
    expect(JSON.stringify(input)).toBe(before)
  })
  it('suppresses below-threshold and LOD-hidden labels before measuring', () => {
    const input = snapshot()
    const provider = vi.fn(measure)
    expect(
      resolveRenderLabelLayouts(
        { ...input, viewport: { ...input.viewport, zoom: 0.1 } },
        provider,
        { mode: 'automatic', minZoom: 0.4 }
      ).labels
    ).toEqual([])
    expect(provider).not.toHaveBeenCalled()
    expect(
      resolveRenderLabelLayouts(
        {
          ...input,
          labels: input.labels.map((label) => ({
            ...label,
            style: { ...label.style, visible: false }
          }))
        },
        provider
      ).labels
    ).toEqual([])
    expect(provider).not.toHaveBeenCalled()
  })
  it('automatic collision policy sees the complete multiline block', () => {
    const base = snapshot()
    const a = {
      ...base.labels[0],
      text: 'a\na\na',
      layoutCenter: { x: 0, y: 0 }
    }
    const b = {
      ...a,
      id: 'other-label',
      text: 'b',
      layoutCenter: { x: 0, y: 12 }
    }
    expect(
      resolveRenderLabelLayouts({ ...base, labels: [a, b] }, measure, {
        mode: 'automatic',
        minZoom: 0
      }).labels.map((label) => label.id)
    ).toEqual([a.id])
  })
})
