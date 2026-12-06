import { MERCATOR_LATITUDE_LIMIT } from '@graphspotlight/adapter-maplibre'

interface Bounds {
  west: number
  east: number
  south: number
  north: number
}

export function wrapLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180
}

/** Project onto a fixed, normalized, north-up Mercator world. */
export function worldPoint(longitude: number, latitude: number) {
  const clamped = Math.min(
    MERCATOR_LATITUDE_LIMIT,
    Math.max(-MERCATOR_LATITUDE_LIMIT, latitude)
  )
  const mercator =
    (1 - Math.asinh(Math.tan((clamped * Math.PI) / 180)) / Math.PI) / 2
  return { x: (longitude + 180) / 360, y: Math.max(0, Math.min(1, mercator)) }
}

/**
 * Use the native span before wrapping the west edge. Wrapping both ends first
 * would turn a wide viewport into a small one when it covers a whole world.
 */
export function viewportFootprint({ west, east, south, north }: Bounds) {
  const top = worldPoint(0, north).y
  const height = Math.max(0, worldPoint(0, south).y - top)
  const delta = east - west
  const width = Math.abs(delta) >= 360 ? 1 : (((delta % 360) + 360) % 360) / 360
  const start = width === 1 ? 0 : worldPoint(wrapLongitude(west), 0).x
  const end = start + width
  const ranges =
    end - 1 > Number.EPSILON
      ? [
          [start, 1],
          [0, end - 1]
        ]
      : [[start, Math.min(end, 1)]]
  return {
    coverage: width === 1 ? 'world' : ranges.length === 2 ? 'split' : 'single',
    rectangles: ranges.map(([left, right]) => ({
      left,
      top,
      width: right - left,
      height
    }))
  }
}
