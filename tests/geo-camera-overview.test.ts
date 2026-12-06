import { describe, expect, it } from 'vitest'
import { viewportFootprint } from '../examples/geo-maplibre/camera-overview/overview'

describe('the host recipe’s Mercator footprint', () => {
  it('splits a date-line view regardless of the returned longitude copy', () => {
    const latitude = { south: -10, north: 10 }
    const expected = viewportFootprint({ west: 170, east: 195, ...latitude })
    expect(viewportFootprint({ west: 170, east: -165, ...latitude })).toEqual(
      expected
    )
    expect(viewportFootprint({ west: -190, east: -165, ...latitude })).toEqual(
      expected
    )
    expect(expected.coverage).toBe('split')
    expect(expected.rectangles).toHaveLength(2)
    expect(expected.rectangles[0]!.left).toBeCloseTo(350 / 360, 9)
    expect(expected.rectangles[1]!.left).toBe(0)
    expect(expected.rectangles[1]!.width).toBeCloseTo(15 / 360, 9)
  })

  it('preserves a wide view that is smaller than a world', () => {
    const frame = viewportFootprint({
      west: -120,
      east: 110,
      south: -5,
      north: 20
    })
    expect(frame.coverage).toBe('single')
    expect(frame.rectangles[0]!.width).toBeCloseTo(230 / 360, 9)
  })

  it('keeps a view ending on the date line in a single rectangle', () => {
    const frame = viewportFootprint({
      west: 11.12345678,
      east: 180,
      south: -5,
      north: 20
    })
    expect(frame.coverage).toBe('single')
    expect(frame.rectangles).toHaveLength(1)
    expect(frame.rectangles[0]!.left + frame.rectangles[0]!.width).toBeCloseTo(
      1,
      9
    )
  })

  it('caps more than one longitudinal world without shrinking it to a remainder', () => {
    const frame = viewportFootprint({
      west: 15,
      east: 510,
      south: -20,
      north: 20
    })
    expect(frame.coverage).toBe('world')
    expect(frame.rectangles).toHaveLength(1)
    expect(frame.rectangles[0]).toMatchObject({ left: 0, width: 1 })
  })

  it('clamps its Mercator extent at the north and south limits', () => {
    const frame = viewportFootprint({
      west: 0,
      east: 20,
      south: -90,
      north: 90
    })
    expect(frame.rectangles[0]!.top).toBeCloseTo(0, 9)
    expect(frame.rectangles[0]!.height).toBeCloseTo(1, 9)
  })
})
