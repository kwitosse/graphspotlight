import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_RENDER_THEME,
  layoutLabelText,
  type LabelTextMetrics,
  type ResolvedLabelStyle
} from '@graphspotlight/renderer'
import { layoutLabelText as beforeFit } from './fixtures/label-layout-before-fit.js'

afterEach(() => vi.restoreAllMocks())
const base = { ...DEFAULT_RENDER_THEME.label, fontSize: 10 }
function metrics(text: string): LabelTextMetrics {
  const width = Array.from(text).reduce(
    (total, char) =>
      total +
      (/\p{Mark}|\u200d|\ufe0f/u.test(char)
        ? 0
        : char === ' '
          ? 3
          : char === '\t'
            ? 12
            : char.codePointAt(0)! > 255
              ? 11
              : 6),
    0
  )
  return {
    width,
    actualBoundingBoxLeft: text ? -1.5 : 0,
    actualBoundingBoxRight: text ? width + 2.25 : 0,
    actualBoundingBoxAscent: text.includes('\u0301') ? 13.5 : 7.75,
    actualBoundingBoxDescent: 2.5,
    fontBoundingBoxAscent: 9.25,
    fontBoundingBoxDescent: 3.75
  }
}
function compare(text: string, style: ResolvedLabelStyle, provider = metrics) {
  const oldCalls: string[] = [],
    newCalls: string[] = []
  const old = beforeFit(text, style, (value) => {
    oldCalls.push(value)
    return provider(value)
  })
  const result = layoutLabelText(text, style, (value) => {
    newCalls.push(value)
    return provider(value)
  })
  expect(result).toEqual(old)
  expect(newCalls).toEqual(oldCalls)
  expect(Object.isFrozen(result)).toBe(true)
  expect(Object.isFrozen(result.lines)).toBe(true)
  expect(result.lines.every(Object.isFrozen)).toBe(true)
  return { result, calls: newCalls }
}
function segmenterSpies() {
  const Native = Intl.Segmenter
  const construct = vi
    .spyOn(Intl, 'Segmenter')
    .mockImplementation(function (locales, options) {
      return new Native(locales, options)
    })
  const segment = vi.spyOn(Native.prototype, 'segment')
  return { construct, segment }
}

describe('raw paragraph fit fast path', () => {
  it.each([
    '',
    'plain text',
    '\n\n',
    'one\r\ntwo\rthree\nfour',
    '  keep leading\t  ',
    ' \t\u00a0\u2003',
    'abc    def',
    '日本語文字漢字',
    'مرحبا 123 עולם',
    'e\u0301 cafe\u0301',
    '👨‍👩‍👧‍👦🇩🇪👍🏽Z',
    '\u200d\ufe0f',
    'x\ud800y\udc00z',
    'line one\nline two\n\nline four\nlast',
    'A\tB\u00a0C\u2003D'
  ])('matches frozen output and ordered measurements for %j', (text) => {
    for (const maxWidth of [undefined, 1, 18, 57, 90, 400])
      for (const maxLines of [1, 2, 4])
        for (const direction of ['ltr', 'rtl'] as const)
          compare(text, {
            ...base,
            maxWidth,
            maxLines,
            direction,
            lineHeight: 13.25,
            backgroundPadding: 2.5,
            ellipsis: maxLines === 2 ? '🙂…' : '…'
          })
  })

  it('avoids both construction and segmentation for fitting bounded paragraphs', () => {
    const spies = segmenterSpies()
    const measured = vi.fn(metrics)
    const result = layoutLabelText(
      '  fit\t \n漢字\nمرحبا\n👨‍👩‍👧‍👦',
      { ...base, maxWidth: 400, maxLines: 4 },
      measured
    )
    expect(result.lines.map((line) => line.text)).toEqual([
      '  fit',
      '漢字',
      'مرحبا',
      '👨‍👩‍👧‍👦'
    ])
    expect(measured.mock.calls[0][0]).toBe('  fit\t ')
    expect(spies.construct).not.toHaveBeenCalled()
    expect(spies.segment).not.toHaveBeenCalled()
  })

  it('still uses the native segmenter for wrapping, reusing only the first full-width measurement', () => {
    const spies = segmenterSpies(),
      calls: string[] = []
    const result = layoutLabelText(
      'abcdefghij',
      { ...base, maxWidth: 18, maxLines: 4 },
      (text) => {
        calls.push(text)
        return metrics(text)
      }
    )
    expect(result.truncated).toBe(false)
    expect(result.lines).toHaveLength(4)
    expect(calls[0]).toBe('abcdefghij')
    expect(calls.filter((text) => text === 'abcdefghij')).toHaveLength(1)
    expect(spies.construct).toHaveBeenCalledOnce()
    expect(spies.segment).toHaveBeenCalled()
    spies.construct.mockClear()
    spies.segment.mockClear()
    const oldCalls: string[] = []
    const old = beforeFit(
      'abcdefghij',
      { ...base, maxWidth: 18, maxLines: 4 },
      (text) => {
        oldCalls.push(text)
        return metrics(text)
      }
    )
    expect(result).toEqual(old)
    expect(calls).toEqual(oldCalls)
  })

  it('does not trim before fit, measure suppressed paragraphs or change empty-line behavior', () => {
    const whitespace = compare('a      ', {
      ...base,
      maxWidth: 12,
      maxLines: 3
    })
    expect(whitespace.calls[0]).toBe('a      ')
    compare('\n\n', { ...base, maxWidth: 90, maxLines: 4 })
    const limited = compare('first\nNEVER MEASURE THIS', {
      ...base,
      maxWidth: 400,
      maxLines: 1
    })
    expect(limited.calls).not.toContain('NEVER MEASURE THIS')
    expect(compare('\u200d', { ...base, maxWidth: 1 }).calls).toEqual([
      '\u200d',
      '\u200d'
    ])
  })

  it('retains actual segmentation for ellipsis even when the first paragraph fits', () => {
    const spies = segmenterSpies()
    const result = layoutLabelText(
      'fit\nextra',
      { ...base, maxWidth: 400, maxLines: 1 },
      metrics
    )
    expect(result.lines[0].text).toBe('fit…')
    expect(result.truncated).toBe(true)
    expect(spies.construct).toHaveBeenCalledOnce()
    expect(spies.segment).toHaveBeenCalled()
  })

  it('leaves the unbounded legacy path and trailing whitespace unchanged', () => {
    const spies = segmenterSpies()
    const result = compare(' a  \n\t ', { ...base, maxLines: 4 })
    expect(result.result.lines.map((line) => line.text)).toEqual([
      ' a  ',
      '\t '
    ])
    expect(spies.construct).not.toHaveBeenCalled()
    expect(spies.segment).not.toHaveBeenCalled()
  })

  it('preserves both sides of the65536-unit surrogate boundary, custom ellipsis and glyph bounds', () => {
    for (const count of [65534, 65535]) {
      const text = 'x'.repeat(count) + '😀tail'
      const compared = compare(text, {
        ...base,
        maxWidth: 1_000_000,
        maxLines: 1,
        ellipsis: '👨‍👩‍👧‍👦…'
      })
      expect(compared.result.fullText).toBe(text)
      expect(compared.result.truncated).toBe(true)
      expect(compared.result.lines[0].text).not.toMatch(
        /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/
      )
    }
  })

  it('preserves measured error order without an extra raw paragraph call', () => {
    const text = 'oversized paragraph'
    for (const width of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      const oldCalls: string[] = [],
        newCalls: string[] = []
      const old = () =>
        beforeFit(text, { ...base, maxWidth: 12 }, (value) => {
          oldCalls.push(value)
          return { width }
        })
      const current = () =>
        layoutLabelText(text, { ...base, maxWidth: 12 }, (value) => {
          newCalls.push(value)
          return { width }
        })
      expect(old).toThrow('Label metrics width must be finite and nonnegative.')
      expect(current).toThrow(
        'Label metrics width must be finite and nonnegative.'
      )
      expect(newCalls).toEqual(oldCalls)
      expect(newCalls).toEqual([text])
    }
  })
})
