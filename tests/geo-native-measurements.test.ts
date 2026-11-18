import { describe, expect, it } from 'vitest'
import {
  fixture,
  measurementContract,
  timed
} from '../spikes/geo-maplibre/src/native-fixtures'
describe('predeclared native evidence contract', () => {
  it('keeps deterministic representative workloads and original coordinates', () => {
    for (const name of ['sparse', 'dense', 'coincident', 'dateline'] as const) {
      const graph = fixture(name)
      expect(fixture(name)).toEqual(graph)
      expect(graph.nodes).toHaveLength(name === 'dense' ? 256 : 64)
      expect(graph.edges).toHaveLength(name === 'dense' ? 1024 : 63)
      const ids = new Set(graph.nodes!.map((node) => node.id))
      expect(
        graph.edges!.every(
          (edge) => ids.has(edge.source) && ids.has(edge.target)
        )
      ).toBe(true)
      expect(graph.nodes!.every((node) => node.position!.x > 9000)).toBe(true)
    }
    expect(
      new Set(
        fixture('coincident').nodes!.map((node) => JSON.stringify(node.data))
      ).size
    ).toBe(1)
    expect(
      fixture('dateline').nodes!.some((node) => node.data!.longitude < 0)
    ).toBe(true)
    expect(measurementContract.accuracyCssPixels).toBe(1)
    expect(measurementContract.latencyBudget).toBeNull()
  })
  it('records nested spans independently and preserves thrown failures', () => {
    const spans: Parameters<typeof timed>[0] = []
    expect(() =>
      timed(spans, 'outer', () =>
        timed(spans, 'inner', () => {
          throw Error('original')
        })
      )
    ).toThrow('original')
    expect(spans.map((span) => span.phase)).toEqual(['inner', 'outer'])
    expect(spans[0]!.start).toBeGreaterThanOrEqual(spans[1]!.start)
    expect(spans[0]!.end).toBeLessThanOrEqual(spans[1]!.end)
  })
})
