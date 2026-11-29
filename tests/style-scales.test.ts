import { describe, expect, it } from 'vitest'
import {
  createCategoricalStyleScale,
  createColorStyleScale,
  createNumericStyleScale,
  createRadiusStyleScale
} from '@graphspotlight/renderer'

describe('base style scales and their legend models', () => {
  it('rejects logarithmic domains that lose their ordering in floating point', () => {
    expect(() =>
      createNumericStyleScale({
        domain: [1e100, 1e100 + 2e84],
        range: [0, 1],
        transform: 'log',
        missing: 0
      })
    ).toThrow(/precision/)
  })
  it('maps linear values, clamps and reports missing without coercion', () => {
    const scale = createNumericStyleScale({
      domain: [0, 100],
      range: [2, 12],
      missing: 1
    })
    expect([-100, 0, 50, 100, 200].map(scale.map)).toEqual([2, 2, 7, 12, 12])
    for (const value of [null, undefined, NaN, Infinity, '50', {}, true])
      expect(scale.map(value)).toBe(1)
    expect(scale.legend.map((entry) => entry.output)).toEqual([2, 7, 12, 1])
    expect(Object.isFrozen(scale)).toBe(true)
    expect(Object.isFrozen(scale.legend)).toBe(true)
    expect(scale.legend.every(Object.isFrozen)).toBe(true)
  })
  it('copies configuration and supports descending ranges and explicit extrapolation', () => {
    const domain: [number, number] = [0, 10]
    const range: [number, number] = [10, 0]
    const scale = createNumericStyleScale({
      domain,
      range,
      missing: -1,
      clamp: false
    })
    domain[1] = 100
    range[0] = 100
    expect(scale.map(5)).toBe(5)
    expect(scale.map(20)).toBe(-10)
    expect(scale.legend[2].input).toBe(10)
  })
  it('handles domains and outputs spanning finite extremes without overflow', () => {
    const scale = createNumericStyleScale({
      domain: [-Number.MAX_VALUE, Number.MAX_VALUE],
      range: [-Number.MAX_VALUE, Number.MAX_VALUE],
      missing: 7
    })
    expect(scale.map(0)).toBe(0)
    expect(scale.map(Number.MAX_VALUE)).toBe(Number.MAX_VALUE)
    for (const entry of scale.legend)
      expect(entry.output).toBe(scale.map(entry.input))
  })
  it('maps positive log domains and explicit missing inputs', () => {
    const scale = createNumericStyleScale({
      domain: [1, 100],
      range: [0, 10],
      transform: 'log',
      missing: -1
    })
    expect(scale.map(10)).toBeCloseTo(5)
    expect(scale.map(0)).toBe(-1)
    expect(scale.map(-1)).toBe(-1)
    expect(scale.legend[1].input).toBeCloseTo(10)
    expect(() =>
      createNumericStyleScale({
        domain: [0, 100],
        range: [0, 1],
        missing: 0,
        transform: 'log'
      })
    ).toThrow()
  })
  it.each([
    [1, 1],
    [2, 1],
    [NaN, 2],
    [0, Infinity]
  ])('rejects invalid domains %s,%s', (a, b) => {
    expect(() =>
      createNumericStyleScale({ domain: [a, b], range: [1, 2], missing: 0 })
    ).toThrow()
  })
  it('distinguishes radius and area encoding and avoids square overflow', () => {
    const options = {
      domain: [0, 1] as const,
      range: [0, 10] as const,
      missing: 1
    }
    expect(createRadiusStyleScale(options).map(0.5)).toBeCloseTo(Math.sqrt(50))
    expect(
      createRadiusStyleScale({ ...options, encoding: 'radius' }).map(0.5)
    ).toBe(5)
    expect(
      createRadiusStyleScale({ ...options, range: [0, Number.MAX_VALUE] }).map(
        0.5
      )
    ).toBeCloseTo(Number.MAX_VALUE * Math.SQRT1_2)
    expect(() =>
      createRadiusStyleScale({ ...options, range: [-1, 5] })
    ).toThrow()
    expect(createRadiusStyleScale({ ...options, range: [0, 0] }).map(0.5)).toBe(
      0
    )
  })
  it('interpolates color channels and creates legend values from the same function', () => {
    const scale = createColorStyleScale({
      domain: [0, 10],
      range: ['#000000', '#ffffff'],
      missing: '#999999'
    })
    expect(scale.map(5)).toBe('#808080')
    expect(scale.map(100)).toBe('#ffffff')
    expect(scale.map(null)).toBe('#999999')
    for (const entry of scale.legend)
      expect(entry.output).toBe(scale.map(entry.input))
    expect(() =>
      createColorStyleScale({
        domain: [0, 1],
        range: ['red', 'blue'],
        missing: 'gray'
      })
    ).toThrow()
  })
  it('preserves category order and does not silently create categories', () => {
    const categories = ['database', 'service']
    const colors = ['red', 'blue']
    const scale = createCategoricalStyleScale({
      categories,
      colors,
      missing: 'gray'
    })
    categories.reverse()
    colors[0] = 'pink'
    expect(scale.map('database')).toBe('red')
    expect(scale.map('unknown')).toBe('gray')
    expect(scale.legend.map((entry) => entry.input)).toEqual([
      'database',
      'service',
      null
    ])
    for (const entry of scale.legend)
      expect(entry.output).toBe(scale.map(entry.input))
    expect(() =>
      createCategoricalStyleScale({
        categories: ['x', 'x'],
        colors: ['red', 'blue'],
        missing: 'gray'
      })
    ).toThrow()
    expect(() =>
      createCategoricalStyleScale({
        categories: ['x'],
        colors: [],
        missing: 'gray'
      })
    ).toThrow()
  })
})
