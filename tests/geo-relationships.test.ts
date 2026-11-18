import { describe, expect, it } from 'vitest'
import {
  canonicalLongitude,
  relationshipSegments
} from '../packages/adapter-maplibre/src/relationships.js'
const segment = (a: number, b: number, center = 0) =>
  relationshipSegments(
    a,
    b,
    { x: canonicalLongitude(a, center), y: 0 },
    { x: canonicalLongitude(b, center), y: 100 },
    center - 180,
    center + 180,
    center
  )
describe('projected relationship world geometry', () => {
  it('cuts179/-179 in projected Y and preserves direction', () => {
    expect(segment(179, -179)).toEqual([
      [
        { x: 179, y: 0 },
        { x: 180, y: 50 }
      ],
      [
        { x: -180, y: 50 },
        { x: -179, y: 100 }
      ]
    ])
    expect(segment(-179, 179)).toEqual([
      [
        { x: -179, y: 0 },
        { x: -180, y: 50 }
      ],
      [
        { x: 180, y: 50 },
        { x: 179, y: 100 }
      ]
    ])
  })
  it('uses eastward180 tie and deterministic seam aliases', () => {
    expect(segment(90, -90)).toEqual([
      [
        { x: 90, y: 0 },
        { x: 180, y: 50 }
      ],
      [
        { x: -180, y: 50 },
        { x: -90, y: 100 }
      ]
    ])
    expect(canonicalLongitude(180)).toBe(-180)
    expect(canonicalLongitude(-180)).toBe(-180)
    expect(segment(179, 180)).toEqual([
      [
        { x: 179, y: 0 },
        { x: 180, y: 100 }
      ]
    ])
    expect(segment(-180, 179)).toEqual([
      [
        { x: 180, y: 0 },
        { x: 179, y: 100 }
      ]
    ])
  })
  it('keeps nearest-world179/181 compact through normal pan181 and many worlds', () => {
    for (const center of [180, 181, 540, -180]) {
      const parts = segment(179, -179, center)
      expect(parts).toHaveLength(1)
      expect(parts[0][1].x - parts[0][0].x).toBe(2)
    }
  })
  it('leaves Berlin/Paris and Sydney relationship in projected world', () => {
    expect(segment(13.405, 2.3522)).toHaveLength(1)
    expect(segment(13.405, 151.2093)).toHaveLength(1)
  })
})
