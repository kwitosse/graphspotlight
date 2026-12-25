import { describe, expect, it } from 'vitest'
import { createWorldStrokeScaler } from '@graphspotlight/renderer/internal'
import {
  createGraphRenderer,
  WebGLGraphRenderer
} from '@graphspotlight/renderer-webgl'

describe('native world stroke sizing', () => {
  it('applies the pixel floor once and leaves zero or excluded strokes alone', () => {
    const shared = { strokeWidth: 7, stroke: '#a21caf' }
    const active = { key: 'a', style: shared }
    const second = { key: 'b', style: shared }
    const excluded = { key: 'custom', style: shared }
    const zero = { key: 'hidden', style: { strokeWidth: 0 } }
    const marks = [active, second, excluded, zero]
    const scale = createWorldStrokeScaler({ minPixels: 5 })!
    const scaled = scale(marks, 0.5, (mark) => mark.key === 'custom')
    expect(scaled.map((mark) => mark.style.strokeWidth)).toEqual([5, 5, 7, 0])
    expect(scaled[0].style).toBe(scaled[1].style)
    expect(scaled[2]).toBe(excluded)
    expect(scaled[3]).toBe(zero)
    expect(scale(marks, 1)).toBe(marks)
    expect(createWorldStrokeScaler(undefined)).toBeUndefined()
  })

  it('validates the floor on the native WebGL renderer and factory Canvas route', () => {
    expect(
      () => new WebGLGraphRenderer({ worldEdgeStroke: { minPixels: NaN } })
    ).toThrow(/worldEdgeStroke\.minPixels/)
    expect(() =>
      createGraphRenderer({
        renderer: 'canvas',
        worldEdgeStroke: { minPixels: -1 }
      })
    ).toThrow(/worldEdgeStroke\.minPixels/)
  })
})
