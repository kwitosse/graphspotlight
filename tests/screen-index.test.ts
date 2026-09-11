import { describe, expect, it } from 'vitest'
import { ScreenIndex } from '../packages/renderer/src/spatial-scene.js'

describe('bounded screen index', () => {
  it('preserves candidate order across grid and overflow without duplicate membership', () => {
    const index = new ScreenIndex([
      { minX: -10000, maxX: 10000, minY: -10000, maxY: 10000 },
      { minX: -20, maxX: 20, minY: -20, maxY: 20 },
      { minX: 0, maxX: 256, minY: 0, maxY: 256 },
      { minX: 1e100, maxX: 2e100, minY: 1e100, maxY: 2e100 }
    ])
    expect(index.query({ x: 0, y: 0 })).toEqual([0, 1, 2])
    expect(index.query({ x: -1, y: -1 })).toEqual([0, 1])
    expect(index.query({ x: 256, y: 256 })).toEqual([0, 2])
    expect(index.query({ x: 1.5e100, y: 1.5e100 })).toEqual([3])
    expect(index.query({ x: -1e200, y: 0 })).toEqual([])
    expect(new ScreenIndex([]).query({ x: 0, y: 0 })).toEqual([])
  })
})
