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

  it('creates deterministic dense hubs with exact counts and concentrated degree', () => {
    const first = createPerformanceGraph({
      nodeCount: 1000,
      edgeCount: 3000,
      shape: 'dense-hubs',
      seed: 20260910
    })
    const second = createPerformanceGraph({
      nodeCount: 1000,
      edgeCount: 3000,
      shape: 'dense-hubs',
      seed: 20260910
    })
    const degrees = new Map(first.nodes.map((node) => [node.id, 0] as const))
    for (const edge of first.edges) {
      degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1)
      degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1)
    }

    expect(first).toEqual(second)
    expect(first.nodes).toHaveLength(1000)
    expect(first.edges).toHaveLength(3000)
    expect(first.nodes.filter((node) => node.data?.isHub)).toHaveLength(2)
    expect(Math.max(...degrees.values())).toBeGreaterThan(900)
    expect(
      new Set(first.edges.map((edge) => `${edge.source}>${edge.target}`)).size
    ).toBe(first.edges.length)
  })

  it('uses the fixture seed to select dense hubs', () => {
    const hubIds = (seed: number) =>
      createPerformanceGraph({
        nodeCount: 100,
        edgeCount: 180,
        shape: 'dense-hubs',
        seed
      })
        .nodes.filter((node) => node.data?.isHub)
        .map((node) => node.id)

    expect(hubIds(1)).not.toEqual(hubIds(2))
  })
})
