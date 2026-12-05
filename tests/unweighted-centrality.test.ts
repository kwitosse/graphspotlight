import { describe, expect, it } from 'vitest'
import { analyzeUnweightedCentrality } from '@graphspotlight/analytics'
import type { UnweightedCentralityOptions } from '@graphspotlight/analytics'
import {
  createGraphStore,
  GraphError,
  type GraphId
} from '@graphspotlight/core'

function fixture(
  ids: readonly GraphId[],
  links: readonly (readonly [GraphId, GraphId, boolean?])[]
) {
  return createGraphStore({
    nodes: ids.map((id) => ({ id })),
    edges: links.map(([source, target, directed = false], index) => ({
      id: `edge-${index}`,
      source,
      target,
      directed
    }))
  }).snapshot()
}

function expectScores(
  graph: ReturnType<typeof fixture>,
  expected: readonly (readonly [GraphId, number, number])[],
  options?: UnweightedCentralityOptions
) {
  const result = analyzeUnweightedCentrality(graph, options)
  expect(result.status).toBe('complete')
  if (result.status !== 'complete') throw new Error('Expected complete scores')
  expect(result.graphVersion).toBe(graph.version)
  expect(result.scores.map(({ nodeId }) => nodeId)).toEqual(
    expected.map(([id]) => id)
  )
  expected.forEach(([id, betweenness, harmonic], index) => {
    expect(
      result.scores[index].betweenness,
      `Betweenness of ${id}`
    ).toBeCloseTo(betweenness, 12)
    expect(
      result.scores[index].harmonicReachability,
      `Harmonic reachability of ${id}`
    ).toBeCloseTo(harmonic, 12)
  })
  return result
}

describe('analyzeUnweightedCentrality', () => {
  it('matches the four-node path by counting separated pairs and hop distances', () => {
    const graph = fixture(
      ['a', 'b', 'c', 'd'],
      [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'd']
      ]
    )
    // Each inner node separates 2 of the 3 unordered pairs excluding itself.
    expectScores(graph, [
      ['a', 0, 11 / 18],
      ['b', 2 / 3, 5 / 6],
      ['c', 2 / 3, 5 / 6],
      ['d', 0, 11 / 18]
    ])
  })

  it('matches the four-leaf star', () => {
    const graph = fixture(
      ['hub', 'a', 'b', 'c', 'd'],
      [
        ['hub', 'a'],
        ['hub', 'b'],
        ['hub', 'c'],
        ['hub', 'd']
      ]
    )
    // Every leaf pair goes via the hub. A leaf sees one hop of length 1 and three of length 2.
    expectScores(graph, [
      ['hub', 1, 1],
      ['a', 0, 5 / 8],
      ['b', 0, 5 / 8],
      ['c', 0, 5 / 8],
      ['d', 0, 5 / 8]
    ])
  })

  it('finds the bridge endpoints between two triangles', () => {
    const graph = fixture(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'a'],
        ['c', 'd'],
        ['d', 'e'],
        ['e', 'f'],
        ['f', 'd']
      ]
    )
    // Each bridge endpoint is interior to 2 × 3 of the 10 possible unordered pairs.
    expectScores(graph, [
      ['a', 0, 19 / 30],
      ['b', 0, 19 / 30],
      ['c', 3 / 5, 4 / 5],
      ['d', 3 / 5, 4 / 5],
      ['e', 0, 19 / 30],
      ['f', 0, 19 / 30]
    ])
  })

  it('splits tied routes equally and separates outward reachability from inward reachability', () => {
    const graph = fixture(
      [1, 'b', 'c', 'd', 'e'],
      [
        ['1', 'b', true],
        [1, 'c'],
        ['b', 'd', true],
        ['c', 'd', true],
        ['b', 'e', true]
      ]
    )
    // 1 → d splits 1/2 each via b and c. 1 → e goes entirely via b.
    // The undirected edge also permits c → b via 1 and c → e via 1 and b.
    const out = [
      [1, 1 / 6, 3 / 4],
      ['b', 5 / 24, 1 / 2],
      ['c', 1 / 24, 17 / 24],
      ['d', 0, 0],
      ['e', 0, 0]
    ] as const
    expectScores(graph, out)
    expectScores(
      graph,
      [
        [1, 1 / 6, 1 / 4],
        ['b', 5 / 24, 3 / 8],
        ['c', 1 / 24, 1 / 4],
        ['d', 0, 5 / 8],
        ['e', 0, 11 / 24]
      ],
      { direction: 'in' }
    )
    expectScores(
      graph,
      [
        [1, 1 / 6, 3 / 4],
        ['b', 7 / 12, 7 / 8],
        ['c', 1 / 12, 17 / 24],
        ['d', 1 / 6, 3 / 4],
        ['e', 0, 7 / 12]
      ],
      { direction: 'both' }
    )
  })

  it('uses the full snapshot size for separate components and isolates', () => {
    const graph = fixture(
      ['a', 'b', 'c', 'd', 'e', 'alone'],
      [
        ['a', 'b'],
        ['b', 'c'],
        ['d', 'e']
      ]
    )
    expectScores(graph, [
      ['a', 0, 3 / 10],
      ['b', 1 / 10, 2 / 5],
      ['c', 0, 3 / 10],
      ['d', 0, 1 / 5],
      ['e', 0, 1 / 5],
      ['alone', 0, 0]
    ])
  })

  it('collapses parallel arcs by projected endpoint and ignores loops', () => {
    const ids = ['a', 'b', 'c', 'd']
    const links = [
      ['a', 'b', true],
      ['a', 'c', true],
      ['b', 'd', true],
      ['c', 'd', true]
    ] as const
    const simple = fixture(ids, links)
    const multigraph = fixture(ids, [
      ...links,
      ['a', 'b', true],
      ['d', 'd'],
      ['b', 'a', true]
    ])
    const expected = [
      ['a', 1 / 6, 5 / 6],
      ['b', 1 / 6, 5 / 6],
      ['c', 1 / 6, 5 / 6],
      ['d', 1 / 6, 5 / 6]
    ] as const
    expect(
      expectScores(multigraph, expected, { direction: 'both' }).scores
    ).toEqual(expectScores(simple, expected, { direction: 'both' }).scores)
    expectScores(fixture(ids, [...links, ['a', 'b', true], ['a', 'a', true]]), [
      ['a', 0, 5 / 6],
      ['b', 1 / 12, 1 / 3],
      ['c', 1 / 12, 1 / 3],
      ['d', 0, 0]
    ])
  })

  it('completes at an exact budget and withholds all scores at every earlier unit', () => {
    const graph = fixture(['a', 'b'], [['a', 'b', true]])
    // Index 3, source starts 2, forward 4, reverse 1, output 2.
    for (let maxWork = 0; maxWork < 12; maxWork += 1) {
      const result = analyzeUnweightedCentrality(graph, { maxWork })
      expect(result).toMatchObject({ status: 'incomplete', reason: 'work' })
      expect(result.work).toBeLessThanOrEqual(maxWork)
      expect(result).not.toHaveProperty('scores')
    }
    const result = expectScores(
      graph,
      [
        ['a', 0, 1],
        ['b', 0, 0]
      ],
      {
        maxNodes: 2,
        maxEdges: 1,
        maxWork: 12
      }
    )
    expect(result).toMatchObject({ status: 'complete', work: 12 })
    expect(Object.isFrozen(result.scores)).toBe(true)
    expect(Object.isFrozen(result.scores[0])).toBe(true)
  })

  it('enforces raw input limits before building adjacency', () => {
    const graph = fixture(
      ['a', 'b'],
      [
        ['a', 'a'],
        ['a', 'b'],
        ['a', 'b']
      ]
    )
    expect(analyzeUnweightedCentrality(graph, { maxNodes: 1 })).toEqual({
      status: 'incomplete',
      reason: 'nodes',
      graphVersion: graph.version,
      work: 0
    })
    expect(analyzeUnweightedCentrality(graph, { maxEdges: 2 })).toEqual({
      status: 'incomplete',
      reason: 'edges',
      graphVersion: graph.version,
      work: 0
    })
    const oversized = fixture(
      Array.from({ length: 1025 }, (_, index) => index),
      []
    )
    expect(analyzeUnweightedCentrality(oversized)).toMatchObject({
      status: 'incomplete',
      reason: 'nodes',
      work: 0
    })
    for (const options of [
      { direction: 'across' } as unknown as UnweightedCentralityOptions,
      { maxNodes: 1025 },
      { maxEdges: 20001 },
      { maxWork: 10000001 },
      { maxWork: -1 },
      { maxWork: 1.5 },
      { maxWork: Infinity }
    ]) {
      expect(() => analyzeUnweightedCentrality(graph, options)).toThrow(
        GraphError
      )
    }
  })

  it('defines empty and singleton results', () => {
    expectScores(fixture([], []), [], { maxNodes: 0, maxEdges: 0, maxWork: 0 })
    expectScores(fixture(['a'], [['a', 'a']]), [['a', 0, 0]])
  })
})
