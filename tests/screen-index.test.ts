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

describe('screen index against a linear scan', () => {
  it('matches inclusive bounds in source order for wide, tall and dense bounds', () => {
    const bounds = Array.from({ length: 80 }, (_, i) => [
      { minX: -4096, maxX: 4096, minY: i * 16, maxY: i * 16 + 8 },
      { minX: i * 16, maxX: i * 16 + 8, minY: -4096, maxY: 4096 },
      { minX: i, maxX: 256, minY: -256, maxY: 0 },
      { minX: -6400, maxX: 4096, minY: -4096, maxY: 6400 }
    ]).flat()
    for (const offset of [0, -256, 119]) {
      const shifted = bounds.map((box) => ({
        minX: box.minX + offset,
        maxX: box.maxX + offset,
        minY: box.minY - offset,
        maxY: box.maxY - offset
      }))
      const index = new ScreenIndex(shifted)
      for (const x of [-10000, -4096, -256, -1, 0, 8, 9, 255, 256, 257, 4096])
        for (const y of [-4096, -256, -1, 0, 8, 9, 255, 256, 257, 4096, 10000])
          expect(index.query({ x, y })).toEqual(
            shifted.flatMap((box, i) =>
              x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY
                ? [i]
                : []
            )
          )
    }
  })
})
