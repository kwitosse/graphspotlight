import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  skipInvalidEdges,
  type RawGraphInput,
  type SkippedEdge,
  type SkipInvalidEdgesResult
} from '@graphspotlight/core'

const nodes = [{ id: 'a' }, { id: 'b' }, { id: 7 }]

function skip(edges: readonly unknown[]): SkipInvalidEdgesResult {
  const graph = { nodes, edges } as unknown as RawGraphInput
  const result = skipInvalidEdges(graph)
  // The rest always loads, whatever was wrong.
  expect(createGraphStore(result.graph).getEdges()).toHaveLength(
    edges.length - result.skippedEdges.length
  )
  return result
}

describe('skipInvalidEdges', () => {
  it('draws the rest and says which edge is missing which node', () => {
    const graph: RawGraphInput = {
      nodes,
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ax', source: 'a', target: 'x' },
        { id: 'b7', source: 'b', target: 7 }
      ]
    }
    expect(() => createGraphStore(graph)).toThrow(/"x"/)
    const result = skipInvalidEdges(graph)
    expect(result.graph.edges?.map(({ id }) => id)).toEqual(['ab', 'b7'])
    const skipped: readonly SkippedEdge[] = result.skippedEdges
    expect(skipped).toEqual([
      {
        id: 'ax',
        source: 'a',
        target: 'x',
        index: 1,
        issues: [expect.objectContaining({ code: 'MISSING_EDGE_TARGET' })]
      }
    ])
    // The input stays as it was.
    expect(graph.edges).toHaveLength(3)
  })

  it('names the place of the edge in the input', () => {
    const { skippedEdges } = skip([
      { source: 'a', target: 'b' },
      { source: 'a' },
      null,
      { source: 'x', target: 'y' }
    ])
    expect(skippedEdges.map(({ index }) => index)).toEqual([1, 2, 3])
    expect(skippedEdges.map(({ source }) => source)).toEqual([
      'a',
      undefined,
      'x'
    ])
    expect(skippedEdges[0].issues[0].message).toContain('index 1')
    expect(skippedEdges[2].issues).toHaveLength(2)
  })

  it('keeps the first of two edges with the same id', () => {
    const { graph, skippedEdges } = skip([
      { id: 'e', source: 'a', target: 'b' },
      { id: 'e', source: 'b', target: 7 }
    ])
    expect(graph.edges?.[0]).toMatchObject({ source: 'a' })
    expect(skippedEdges).toMatchObject([
      { id: 'e', index: 1, issues: [{ code: 'DUPLICATE_EDGE_ID' }] }
    ])
  })

  it('does not let a skipped edge take the id of a valid one', () => {
    const { graph, skippedEdges } = skip([
      { id: 'e', source: 'a', target: 'x' },
      { id: 'e', source: 'a', target: 'b' }
    ])
    expect(graph.edges).toMatchObject([{ target: 'b' }])
    expect(skippedEdges).toMatchObject([{ index: 0 }])
  })

  it('returns a valid graph as it is', () => {
    const graph = { nodes, edges: [{ source: 'a', target: 'b' }] }
    expect(skipInvalidEdges(graph)).toEqual({ graph, skippedEdges: [] })
    expect(skipInvalidEdges(graph).graph).toBe(graph)
    const withoutEdges: RawGraphInput = { nodes }
    expect(skipInvalidEdges(withoutEdges).graph).toBe(withoutEdges)
  })

  it.each([[null], [[]], [{ nodes: {} }], [{ nodes, edges: 'ab' }]])(
    'leaves other mistakes to the graph: %j',
    (input) => {
      const { graph } = skipInvalidEdges(input as never)
      expect(graph).toBe(input)
      expect(() => createGraphStore(graph)).toThrow()
    }
  )

  it('still reports invalid nodes', () => {
    const { graph } = skipInvalidEdges({
      nodes: [{ id: 'a' }, { id: 'a' }],
      edges: [{ source: 'a', target: 'x' }]
    })
    expect(graph.edges).toEqual([])
    expect(() => createGraphStore(graph)).toThrow(/duplicates/)
  })
})
