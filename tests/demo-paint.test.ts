import { describe, expect, it } from 'vitest'
import type { RenderSnapshot } from '@graphspotlight/renderer'

import {
  darkCanvas,
  darkPaint,
  darkSnapshot,
  parseColor
} from '../examples/shared/demo-paint.js'

function lightness(color: string): number {
  const [r, g, b] = parseColor(color)!
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255
}

describe('demo shell dark paint', () => {
  it('mirrors neutral colors onto the dark slate scale', () => {
    expect(lightness(darkPaint('#ffffff'))).toBeLessThan(0.15)
    expect(lightness(darkPaint('#000'))).toBeGreaterThan(0.85)
    expect(lightness(darkPaint('#1f2933'))).toBeGreaterThan(0.75)
    // Mid gray edges stay mid gray.
    const edge = lightness(darkPaint('#64748b'))
    expect(edge).toBeGreaterThan(0.45)
    expect(edge).toBeLessThan(0.65)
  })

  it('keeps mid-tone category colors and lifts dark accents', () => {
    expect(darkPaint('#2563eb')).toBe('#2563eb')
    expect(darkPaint('#f97316')).toBe('#f97316')
    expect(lightness(darkPaint('#312c85'))).toBeGreaterThan(0.45)
    expect(lightness(darkPaint('#0f766e'))).toBeGreaterThan(0.45)
    expect(lightness(darkPaint('#0f766e'))).toBeLessThan(0.6)
  })

  it('keeps alpha and unknown syntax', () => {
    expect(darkPaint('rgba(255, 255, 255, 0.5)')).toMatch(/^rgba\(.*, 0\.5\)$/)
    expect(darkPaint('transparent')).toBe('transparent')
    expect(darkPaint('var(--x)')).toBe('var(--x)')
  })

  it('copies a snapshot without changing geometry or the source', () => {
    const snapshot = {
      viewport: { center: { x: 0, y: 0 }, zoom: 1, width: 10, height: 10 },
      theme: {
        backgroundColor: '#f8fafc',
        node: {},
        edge: {},
        label: {}
      },
      interaction: {},
      nodes: [
        {
          id: 'a',
          position: { x: 1, y: 2 },
          style: { fill: '#2563eb', stroke: '#ffffff' }
        }
      ],
      edges: [{ id: 'e', style: { stroke: '#94a3b8' } }],
      labels: [{ id: 'l', style: { fill: '#334155', backgroundFill: '#fff' } }]
    } as unknown as RenderSnapshot
    const dark = darkSnapshot(snapshot)
    expect(dark.theme.backgroundColor).toBe(darkCanvas)
    expect(dark.nodes[0]!.position).toBe(snapshot.nodes[0]!.position)
    expect(dark.nodes[0]!.style.fill).toBe('#2563eb')
    expect(lightness(dark.nodes[0]!.style.stroke)).toBeLessThan(0.15)
    expect(lightness(dark.labels[0]!.style.fill)).toBeGreaterThan(0.6)
    expect(lightness(dark.labels[0]!.style.backgroundFill!)).toBeLessThan(0.15)
    expect(snapshot.theme.backgroundColor).toBe('#f8fafc')
    expect(snapshot.nodes[0]!.style.stroke).toBe('#ffffff')
  })

  it('leaves an already dark canvas background as set', () => {
    const snapshot = {
      theme: { backgroundColor: '#0f172a' },
      nodes: [],
      edges: [],
      labels: []
    } as unknown as RenderSnapshot
    expect(darkSnapshot(snapshot).theme.backgroundColor).toBe('#0f172a')
  })
})
