import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'
import { packForceInput } from '../packages/layout-webgl/src/webgl-force.js'

function snapshot() {
  const store = createGraphStore({
    nodes: [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'd', position: { x: 5, y: 7 } }
    ],
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'ac', source: 'a', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' }
    ]
  })
  return store.snapshot()
}

describe('WebGL force input', () => {
  it('packs seeded start positions and degree-weighted CSR adjacency', () => {
    const layout = createWebGLForceLayout({ seed: 3, linkDistance: 50 })
    const input = snapshot()
    const packed = packForceInput(input, layout.options)
    expect(packed.width).toBe(2)
    expect(packed.edgeCount).toBe(3)
    expect(packed.neighborRows).toBe(1)
    // Explicit positions are kept; missing ones follow the CPU fallback circle.
    expect([packed.state[12], packed.state[13]]).toEqual([5, 7])
    const radius = Math.hypot(packed.state[0], packed.state[1])
    expect(radius).toBeCloseTo(50, 3)
    // degrees: a=2, b=1, c=2, d=1
    expect(Array.from(packed.offsets.slice(0, 8))).toEqual([
      0, 2, 2, 1, 3, 2, 5, 1
    ])
    const weights = new Map<string, number>()
    for (let i = 0; i < 6; i++) {
      const owner = [0, 0, 1, 2, 2, 3][i]
      weights.set(
        `${owner}->${packed.neighbors[i * 4]}`,
        packed.neighbors[i * 4 + 1]
      )
    }
    // d3 forceLink: strength 1/min(deg) times the endpoint's bias share.
    expect(weights.get('0->1')).toBeCloseTo((1 / 1) * (1 / 3), 6)
    expect(weights.get('1->0')).toBeCloseTo((1 / 1) * (2 / 3), 6)
    expect(weights.get('0->2')).toBeCloseTo((1 / 2) * (2 / 4), 6)
  })
})
