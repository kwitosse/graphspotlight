import type { ScreenPoint } from '@graphspotlight/renderer'

/** Presentation alias only; geographic source anchors remain untouched. */
export function canonicalLongitude(longitude: number, center = 0): number {
  const nearest = longitude + 360 * Math.floor((center + 180 - longitude) / 360)
  return nearest === center + 180 ? nearest - 360 : nearest
}

/** Shortest projected relationship, with an eastward half-world tie. */
export function relationshipSegments(
  sourceLongitude: number,
  targetLongitude: number,
  source: ScreenPoint,
  target: ScreenPoint,
  westX: number,
  eastX: number,
  center = 0
): readonly (readonly [ScreenPoint, ScreenPoint])[] {
  const a = canonicalLongitude(sourceLongitude, center),
    b = canonicalLongitude(targetLongitude, center)
  let delta = b - a
  if (delta <= -180) delta += 360
  if (delta > 180) delta -= 360
  const end = a + delta
  if (delta === b - a) return [[source, target]]
  const seam = end >= center + 180 ? center + 180 : center - 180,
    fraction = (seam - a) / delta,
    y = source.y + (target.y - source.y) * fraction,
    outgoing = { x: seam === center + 180 ? eastX : westX, y },
    incoming = { x: seam === center + 180 ? westX : eastX, y }
  const segments: (readonly [ScreenPoint, ScreenPoint])[] = [
    [source, outgoing],
    [incoming, target]
  ]
  return segments.filter(([p, q]) => p.x !== q.x || p.y !== q.y)
}
