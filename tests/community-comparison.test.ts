import { describe, expect, it } from 'vitest'
import { shortestPath } from '@graphspotlight/analytics'
import {
  communityLimits,
  communityScenarios,
  compareCommunities
} from '../apps/storybook/src/recipes/community-comparison'

const clock = () => 0
const blocks = [
  ['A1', 'A2', 'A3'],
  ['B1', 'B2', 'B3']
]

function numericGraph(links: number[][], size: number, records = links.length) {
  return {
    nodes: Array.from({ length: size }, (_, id) => ({ id })),
    edges: Array.from({ length: records }, (_, id) => {
      const [source, target, weight] = links[id % links.length]
      return { id, source, target, directed: false, data: { weight } }
    })
  }
}

describe('bounded community comparison', () => {
  it('scores equal blocks with a single bridge on the original weighted graph', () => {
    const { rows } = compareCommunities(communityScenarios[0].graph, 3, clock)
    for (const row of rows) {
      expect(row.groups).toEqual(blocks)
      expect(row).toMatchObject({ disconnected: 0, cut: 1, total: 19 })
      expect(row.modularity).toBeCloseTo(17 / 38, 12)
    }
  })

  it('changes granularity with a strong-link cutoff even when common modularity falls', () => {
    const { graph } = communityScenarios[1]
    const coarse = compareCommunities(graph, 2, clock)
    const fine = compareCommunities(graph, 3, clock)
    expect(coarse.rows.map(({ groups }) => groups.length)).toEqual([1, 1, 1])
    expect(fine.rows.slice(0, 2)).toEqual(coarse.rows.slice(0, 2))
    expect(fine.rows[2]).toMatchObject({
      groups: blocks,
      disconnected: 0,
      cut: 20.25,
      total: 38.25
    })
    expect(fine.rows[2].modularity).toBeCloseTo(-1 / 34, 12)
    expect(fine.graph.edges).toEqual(coarse.graph.edges)
  })

  it('replays the exact seeded membership and changes results when only source weight differs', () => {
    const { graph } = communityScenarios[2]
    const before = structuredClone(graph)
    const { rows } = compareCommunities(graph, 3, clock)
    expect(rows).toEqual(compareCommunities(graph, 3, clock).rows)
    expect(rows[0].groups).toHaveLength(1)
    expect(rows[1].groups).toEqual(blocks)
    expect(rows[1].work).toMatchObject({ seed: 42, status: 'converged' })
    expect(rows[1].modularity).toBeCloseTo(1 / 6, 12)
    expect(graph).toEqual(before)
  })

  it('keeps original directions and distinguishes one-way reachability from weak connectivity', () => {
    const { graph } = communityScenarios[3]
    const result = compareCommunities(graph, 2, clock)
    expect(result.rows[2].groups).toEqual([[...blocks.flat()], ['QA']])
    expect(result.rows[2].disconnected).toBe(0)
    expect(
      shortestPath(result.graph, 'A3', 'B1', { direction: 'out' })
    ).toEqual(['A3', 'B1'])
    expect(
      shortestPath(result.graph, 'B1', 'A3', { direction: 'out' })
    ).toBeNull()
    const reversed = {
      ...graph,
      edges: graph.edges!.map((edge) => ({
        ...edge,
        source: edge.target,
        target: edge.source
      }))
    }
    expect(compareCommunities(reversed, 2, clock).rows).toEqual(result.rows)
  })

  it('flags a disconnected converged label on the induced positive subgraph', () => {
    const graph = numericGraph(
      [
        [0, 7, 1],
        [0, 9, 2],
        [0, 10, 2],
        [0, 13, 2],
        [1, 6, 3],
        [1, 7, 1],
        [1, 11, 3],
        [2, 4, 3],
        [2, 6, 3],
        [2, 9, 2],
        [3, 5, 3],
        [3, 8, 1],
        [3, 9, 3],
        [4, 5, 2],
        [4, 8, 3],
        [4, 9, 1],
        [4, 11, 2],
        [5, 12, 1],
        [6, 9, 3],
        [6, 13, 1],
        [7, 10, 2],
        [7, 13, 2],
        [8, 12, 3],
        [8, 13, 2],
        [9, 13, 1]
      ],
      14
    )
    const { rows } = compareCommunities(graph, 2, clock)
    expect(rows[1]).toMatchObject({
      groups: [
        [0, 3, 5, 7, 10, 13],
        [1, 2, 4, 6, 9, 11],
        [8, 12]
      ],
      disconnected: 1,
      work: { status: 'converged' }
    })
    expect(rows[2].disconnected).toBe(0)
  })

  it('counts parallel records separately and handles zero weight, loops and original typed IDs', () => {
    const graph = {
      nodes: [{ id: 0 }, { id: '1' }, { id: 'isolated' }],
      edges: [
        { id: 9, source: 0, target: '1', data: { weight: 2 } },
        { id: 'back', source: '1', target: 0, data: { weight: 2 } },
        { id: 'zero', source: '1', target: 'isolated', data: { weight: 0 } },
        {
          id: 'loop',
          source: 'isolated',
          target: 'isolated',
          data: { weight: 8 }
        }
      ]
    }
    const { rows } = compareCommunities(graph, 3, clock)
    expect(rows[1]).toMatchObject({
      groups: [[0, '1'], ['isolated']],
      total: 4
    })
    expect(rows[2]).toMatchObject({
      groups: [[0], ['1'], ['isolated']],
      modularity: -0.5,
      disconnected: 0,
      total: 4,
      cut: 4
    })
    for (const row of compareCommunities(
      { ...graph, edges: graph.edges.slice(2) },
      3,
      clock
    ).rows) {
      expect(row).toMatchObject({
        groups: [[0], ['1'], ['isolated']],
        modularity: null
      })
    }
    expect(compareCommunities({ nodes: [] }, 3, clock).rows[0]).toMatchObject({
      groups: [],
      modularity: null
    })
  })

  it('scores the cut between numeric nodes referenced by string endpoints', () => {
    const { rows } = compareCommunities(
      {
        nodes: [{ id: 0 }, { id: 1 }],
        edges: [{ source: '0', target: '1', data: { weight: 2 } }]
      },
      3,
      clock
    )
    expect(rows[2]).toMatchObject({
      groups: [[0], [1]],
      modularity: -0.5,
      cut: 2,
      total: 2,
      disconnected: 0
    })
  })

  it('keeps a group connected when only one endpoint uses a different ID type', () => {
    const { rows } = compareCommunities(
      {
        nodes: [{ id: 0 }, { id: 'B' }],
        edges: [{ source: '0', target: 'B', data: { weight: 2 } }]
      },
      3,
      clock
    )
    expect(rows[1]).toMatchObject({
      groups: [[0, 'B']],
      modularity: 0,
      cut: 0,
      total: 2,
      disconnected: 0
    })
  })

  it('refuses excess capacity and reports the exact arc budget without dropping identities', () => {
    const graph = numericGraph(
      [
        [0, 1, 1],
        [0, 6, 1],
        [0, 7, 3],
        [0, 10, 3],
        [1, 3, 2],
        [1, 6, 1],
        [1, 7, 3],
        [1, 8, 3],
        [1, 10, 1],
        [2, 3, 1],
        [2, 5, 3],
        [2, 7, 1],
        [2, 11, 1],
        [3, 4, 2],
        [3, 8, 2],
        [4, 5, 1],
        [5, 10, 3],
        [7, 8, 2],
        [8, 10, 2],
        [9, 11, 1],
        [10, 11, 1]
      ],
      communityLimits.nodes,
      communityLimits.edges
    )
    const saturated = { ...graph, nodes: graph.nodes.slice(0, 12) }
    expect(compareCommunities(saturated, 2, clock).rows[1].work).toEqual({
      seed: 42,
      status: 'edges',
      iterations: 4,
      edgeVisits: 16_384
    })
    for (const row of compareCommunities(graph, 2, clock).rows)
      expect(row.groups.flat().sort((a, b) => Number(a) - Number(b))).toEqual(
        graph.nodes.map(({ id }) => id)
      )
    expect(() =>
      compareCommunities(
        { ...graph, nodes: [...graph.nodes, { id: 256 }] },
        2,
        clock
      )
    ).toThrow(/256 nodes/)
    expect(() =>
      compareCommunities(
        { ...graph, edges: [...graph.edges, graph.edges[0]] },
        2,
        clock
      )
    ).toThrow(/2048 edge records/)
    expect(() => compareCommunities(graph, 0, clock)).toThrow(
      /minimum link weight/
    )
    expect(() =>
      compareCommunities(
        {
          nodes: graph.nodes,
          edges: [{ ...graph.edges[0], data: { weight: Number.NaN } }]
        },
        2,
        clock
      )
    ).toThrow(/finite weight/)
  })
})
