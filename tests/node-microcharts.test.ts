import { describe, expect, it } from 'vitest'
import {
  chartMarks,
  microchartLegend,
  microchartServices,
  prepareDistribution
} from '../apps/storybook/src/recipes/node-microcharts.js'

describe('node workload recipe', () => {
  it('distinguishes zero totals and missing values from genuine shares', () => {
    const cases = [
      [[0, 0, 0], 'zero', 0, '0'],
      [[5, null, 3], 'missing', null, '?'],
      [[null], 'missing', null, '?'],
      [[Number.MAX_VALUE, Number.MAX_VALUE], 'missing', null, '?']
    ] as const
    for (const [values, state, total, glyph] of cases) {
      const model = prepareDistribution(values)
      expect(model).toMatchObject({ values, state, total, shares: [] })
      for (const mode of ['ring', 'bars'] as const)
        expect(chartMarks(mode, model)).toMatchObject([
          {},
          { type: 'text', text: glyph }
        ])
    }
  })

  it('normalizes array holes and explicit undefined before calculating shares', () => {
    const sparse = [5]
    sparse[2] = 3
    const sparseOther = [12, 9, 6, 3]
    sparseOther[5] = 1

    for (const [values, counts] of [
      [sparse, [5, null, 3]],
      [
        [5, undefined, 3],
        [5, null, 3]
      ],
      [sparseOther, [12, 9, 6, 3, null, 1]]
    ] as const) {
      const model = prepareDistribution(values)
      expect(model).toStrictEqual({
        values: counts,
        state: 'missing',
        total: null,
        shares: []
      })
      for (const mode of ['ring', 'bars'] as const)
        expect(chartMarks(mode, model)).toMatchObject([
          {},
          { type: 'text', text: '?' }
        ])
    }
    expect(Object.hasOwn(sparse, 1)).toBe(false)
    expect(Object.hasOwn(sparseOther, 4)).toBe(false)
    expect(prepareDistribution([5, 0, 3])).toEqual({
      values: [5, 0, 3],
      state: 'ready',
      total: 8,
      shares: [5 / 8, 0, 3 / 8]
    })
  })

  it('bounds long inputs and preserves unpainted zero shares', () => {
    const worker = microchartServices.find(({ id }) => id === 'worker')!
    const model = worker.distribution
    expect(model.values).toHaveLength(12)
    expect(model.total).toBe(43)
    expect(model.shares).toEqual([12 / 43, 9 / 43, 6 / 43, 16 / 43])
    expect(model.shares.reduce((a, b) => a + b)).toBeCloseTo(1)
    expect(
      chartMarks('ring', model).filter(({ type }) => type === 'arc')
    ).toHaveLength(4)
    expect(chartMarks('bars', model)).toHaveLength(8)
    expect(chartMarks('ring', prepareDistribution([0, 10, 0]))).toMatchObject([
      { type: 'circle' },
      { type: 'circle', stroke: microchartLegend[1].color }
    ])
  })

  it('uses the same palette in both chart modes with contrast on white cards', () => {
    const model = microchartServices.find(
      ({ id }) => id === 'worker'
    )!.distribution
    const ring = chartMarks('ring', model)
    const bars = chartMarks('bars', model)
    for (const { color } of microchartLegend) {
      expect(ring).toContainEqual(expect.objectContaining({ stroke: color }))
      expect(bars).toContainEqual(expect.objectContaining({ fill: color }))
      const [r, g, b] = [1, 3, 5].map((index) => {
        const value = Number.parseInt(color.slice(index, index + 2), 16) / 255
        return value <= 0.04045
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4
      })
      expect(
        1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
      ).toBeGreaterThan(4.5)
    }
  })
})
