import { describe, expect, it } from 'vitest'

import { createPerformanceGraph } from '../examples/performance/medium-graph/src/fixture.js'

describe('performance fixture', () => {
  it.each([
    [1000, 1800],
    [1000, 3000],
    [5000, 9000],
    [5000, 15000]
  ])(
    'creates deterministic %i-node / %i-edge graphs',
    (nodeCount, edgeCount) => {
      const first = createPerformanceGraph({ nodeCount, edgeCount })
      const second = createPerformanceGraph({ nodeCount, edgeCount })

      expect(first).toEqual(second)
      expect(first.nodes).toHaveLength(nodeCount)
      expect(first.edges).toHaveLength(edgeCount)
      expect(new Set(first.nodes.map((node) => node.id)).size).toBe(nodeCount)
      expect(new Set(first.edges.map((edge) => edge.id)).size).toBe(edgeCount)
    }
  )
})
