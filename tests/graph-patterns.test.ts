import { describe, expect, it } from 'vitest'
import {
  analyzeUnweightedCentrality,
  createAnalysisStyles,
  detectCommunities,
  estimateBetweenness,
  optimizeModularity,
  type AnalysisGroup,
  type AnalysisLegendEntry,
  type AnalysisStyleOptions,
  type AnalysisStyles,
  type BetweennessEstimateOptions,
  type BetweennessEstimateResult,
  type BetweennessScore,
  type ModularityOptions,
  type ModularityResult
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { createGraphEngine, type GraphStyleRules } from '@graphspotlight/engine'

type Link = readonly [GraphId, GraphId, number?]

function snapshot(nodes: readonly GraphId[], links: readonly Link[]) {
  return createGraphStore({
    nodes: nodes.map((id) => ({ id })),
    edges: links.map(([source, target, strength = 1], index) => ({
      id: `e${index}`,
      source,
      target,
      data: { strength }
    }))
  }).snapshot()
}

// Zachary's karate club, the usual test network for community detection.
const karate: Link[] =
  '1-2 1-3 2-3 1-4 2-4 3-4 1-5 1-6 1-7 5-7 6-7 1-8 2-8 3-8 4-8 1-9 3-9 3-10 1-11 5-11 6-11 1-12 1-13 4-13 1-14 2-14 3-14 4-14 6-17 7-17 1-18 2-18 1-20 2-20 1-22 2-22 24-26 25-26 3-28 24-28 25-28 3-29 24-30 27-30 2-31 9-31 1-32 25-32 26-32 29-32 3-33 9-33 15-33 16-33 19-33 21-33 23-33 24-33 30-33 31-33 32-33 9-34 10-34 14-34 15-34 16-34 19-34 20-34 21-34 23-34 24-34 27-34 28-34 29-34 30-34 31-34 32-34 33-34'
    .split(' ')
    .map((pair) => pair.split('-').map(Number) as [number, number])
const members = Array.from({ length: 34 }, (_, index) => index + 1)

const undirected = { projection: 'undirected' } as const
const nodeIds = (result: ModularityResult) =>
  result.communities.map((community) => community.nodeIds)

describe('optimizeModularity', () => {
  it('finds the best known grouping of the karate club for every seed', () => {
    const graph = snapshot(members, karate)
    for (let seed = 0; seed < 10; seed += 1) {
      const result = optimizeModularity(graph, { ...undirected, seed })
      expect(result.communities).toHaveLength(4)
      expect(result.modularity).toBeCloseTo(0.4198, 4)
      expect(result.status).toBe('converged')
      expect(result.seed).toBe(seed)
      expect(result.graphVersion).toBe(graph.version)
    }
  })

  it('separates teams with cross-links that label propagation merges', () => {
    let state = 1
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647
    const ids = Array.from({ length: 200 }, (_, index) => index)
    const links = ids.flatMap((a) =>
      ids
        .slice(a + 1)
        .filter((b) => random() < (a % 5 === b % 5 ? 0.3 : 0.05))
        .map((b): Link => [a, b])
    )
    const graph = snapshot(ids, links)
    expect(detectCommunities(graph, undirected).communities.length).toBe(1)
    const groups = nodeIds(optimizeModularity(graph, undirected))
    expect(groups).toHaveLength(5)
    for (const group of groups)
      expect(new Set(group.map((id) => Number(id) % 5)).size).toBe(1)
  })

  it('finds the groups of a large graph without looking at it many times', () => {
    let state = 1
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647
    const ids = Array.from({ length: 10_000 }, (_, index) => index)
    // Groups of 50, with every tenth link leading anywhere.
    const links = ids.flatMap((id) =>
      Array.from({ length: 3 }, (): Link => {
        const first = id - (id % 50)
        const other =
          random() < 0.1
            ? Math.floor(random() * ids.length)
            : first + Math.floor(random() * 50)
        return [id, other]
      })
    )
    const result = optimizeModularity(snapshot(ids, links), undirected)
    expect(result.status).toBe('converged')
    expect(result.modularity).toBeGreaterThan(0.85)
    // One start costs about 16 visits per link, so ten would be far above it.
    expect(result.edgeVisits / links.length).toBeLessThan(40)
  })

  it('reports the modularity of the groups it returns', () => {
    const graph = snapshot(members, [...karate, [1, 2], [5, 5]])
    const { communities, modularity } = optimizeModularity(graph, undirected)
    const links = graph.edges.filter((edge) => edge.source !== edge.target)
    const expected = communities.reduce((sum, { nodeIds: group }) => {
      const inside = new Set(group)
      const ends = links.flatMap(({ source, target }) => [source, target])
      const strength = ends.filter((id) => inside.has(id)).length / ends.length
      const both = links.filter(
        ({ source, target }) => inside.has(source) && inside.has(target)
      )
      return sum + both.length / links.length - strength ** 2
    }, 0)
    expect(modularity).toBeCloseTo(expected, 12)
  })

  it('combines several searches into better groups than each of them', () => {
    // In a grid, very many groupings are nearly equal and one search gets stuck.
    const width = 20
    const ids = Array.from({ length: width * width }, (_, index) => index)
    const links = ids.flatMap((id): Link[] => [
      ...(id % width > 0 ? [[id - 1, id] as const] : []),
      ...(id >= width ? [[id - width, id] as const] : [])
    ])
    const graph = snapshot(ids, links)
    const seeds = [0, 1, 2, 3, 4, 5, 6, 7]
    const results = seeds.map((seed) =>
      optimizeModularity(graph, { ...undirected, seed })
    )
    const mean =
      results.reduce((sum, result) => sum + result.modularity!, 0) /
      seeds.length
    expect(mean).toBeGreaterThan(0.778)
    expect(optimizeModularity(graph, { ...undirected, seed: 3 })).toEqual(
      results[3]
    )
  })

  it('returns connected groups, largest first, and keeps isolated nodes', () => {
    const graph = snapshot(
      ['lone', 'a', 'b', 'x', 'y', 'z', 1],
      [
        ['a', 'b'],
        ['x', 'y'],
        ['y', 'z'],
        ['z', 'x'],
        ['lone', 'lone']
      ]
    )
    expect(nodeIds(optimizeModularity(graph, undirected))).toEqual([
      ['x', 'y', 'z'],
      ['a', 'b'],
      ['lone'],
      [1]
    ])
  })

  it('uses weights, ignores weak ties and handles huge values', () => {
    const square: Link[] = [
      ['a', 'b', 9],
      ['b', 'c', 1],
      ['c', 'd', 9],
      ['d', 'a', 1]
    ]
    const options = (
      scale: number
    ): ModularityOptions<{ strength: number }> => ({
      ...undirected,
      weight: (edge) => edge.data!.strength * scale
    })
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      edges: square.map(([source, target, strength = 1], index) => ({
        id: index,
        source,
        target,
        data: { strength }
      }))
    }).snapshot()
    for (const scale of [1, 1e-300, 1e307]) {
      const result = optimizeModularity(graph, options(scale))
      expect(nodeIds(result)).toEqual([
        ['a', 'b'],
        ['c', 'd']
      ])
      expect(result.modularity).toBeCloseTo(0.4)
    }
  })

  it('finds more groups at a higher resolution', () => {
    const graph = snapshot(members, karate)
    const count = (resolution: number) =>
      optimizeModularity(graph, { ...undirected, resolution }).communities
        .length
    expect(count(0.3)).toBeLessThan(count(1))
    expect(count(3)).toBeGreaterThan(count(1))
  })

  it('reports graphs without links and an exhausted budget', () => {
    expect(optimizeModularity(snapshot([], []), undirected)).toMatchObject({
      communities: [],
      modularity: null,
      status: 'converged'
    })
    const limited = optimizeModularity(snapshot(members, karate), {
      ...undirected,
      maxEdgeVisits: 60
    })
    expect(limited.status).toBe('edges')
    expect(limited.edgeVisits).toBeLessThanOrEqual(60)
    expect(
      nodeIds(limited)
        .flat()
        .map(Number)
        .sort((a, b) => a - b)
    ).toEqual(members)
  })

  it('rejects invalid options', () => {
    const graph = snapshot(['a', 'b'], [['a', 'b']])
    for (const options of [
      {},
      { ...undirected, resolution: 0 },
      { ...undirected, seed: -1 },
      { ...undirected, maxEdgeVisits: 0.5 },
      { ...undirected, weight: () => -1 },
      { ...undirected, weight: () => Number.NaN }
    ])
      expect(() =>
        optimizeModularity(graph, options as ModularityOptions)
      ).toThrow(/Invalid modularity/)
  })
})

describe('estimateBetweenness', () => {
  const graph = snapshot(members, [...karate, [1, 2], [5, 5]])

  it('equals the exact analysis when it searches from every node', () => {
    for (const direction of ['out', 'in', 'both'] as const) {
      const exact = analyzeUnweightedCentrality(graph, { direction })
      const result: BetweennessEstimateResult = estimateBetweenness(graph, {
        direction,
        samples: 34
      })
      if (exact.status !== 'complete') throw new Error('Expected scores.')
      expect(result).toMatchObject({ exact: true, status: 'complete' })
      result.scores.forEach(({ nodeId, betweenness }, index) => {
        expect(nodeId).toBe(exact.scores[index]!.nodeId)
        expect(betweenness).toBeCloseTo(exact.scores[index]!.betweenness, 12)
      })
    }
  })

  it('finds the broker between many nodes from a few searches', () => {
    const size = 3000
    const ids = Array.from({ length: size }, (_, index) => index)
    // Ten hubs with their own nodes, and node 0 connects the hubs.
    const links = ids
      .slice(1)
      .map((id): Link => [id, id <= 10 ? 0 : 1 + (id % 10)])
    const options: BetweennessEstimateOptions = {
      direction: 'both',
      samples: 40
    }
    const large = snapshot(ids, links)
    const result = estimateBetweenness(large, options)
    const top = (scores: readonly BetweennessScore[]) =>
      scores.reduce((a, b) => (b.betweenness > a.betweenness ? b : a)).nodeId
    expect(result).toMatchObject({ samples: 40, exact: false })
    expect(result.graphVersion).toBe(large.version)
    const reseeded = estimateBetweenness(large, { ...options, seed: 7 })
    expect(reseeded.seed).toBe(7)
    expect(reseeded.scores).not.toEqual(result.scores)
    expect(top(result.scores)).toBe(0)
    expect(estimateBetweenness(large, options)).toEqual(result)
  })

  it('keeps only finished searches when the budget runs out', () => {
    const full = estimateBetweenness(graph, { direction: 'both' })
    const half = estimateBetweenness(graph, {
      direction: 'both',
      maxEdgeVisits: Math.floor(full.edgeVisits / 2)
    })
    expect(half).toMatchObject({ status: 'edges', samples: 17, exact: false })
    expect(half.scores).toHaveLength(34)
    expect(estimateBetweenness(graph, { maxEdgeVisits: 0 })).toMatchObject({
      status: 'edges',
      samples: 0,
      scores: []
    })
    expect(estimateBetweenness(snapshot([], []))).toMatchObject({
      status: 'complete',
      scores: []
    })
  })

  it('rejects invalid options', () => {
    for (const options of [
      { samples: 0 },
      { seed: 1.5 },
      { maxEdgeVisits: -1 },
      { direction: 'up' }
    ])
      expect(() =>
        estimateBetweenness(graph, options as BetweennessEstimateOptions)
      ).toThrow(/Invalid betweenness/)
  })
})

describe('createAnalysisStyles', () => {
  const raw = {
    nodes: ['a', 'b', 'c', 'd', 7].map((id) => ({ id })),
    edges: [
      { id: 'inside', source: 'a', target: 'b' },
      { id: 'between', source: 'b', target: 'c' },
      { id: 'other', source: 'd', target: 7 }
    ]
  }
  const groups: AnalysisGroup[] = [
    { nodeIds: ['d'] },
    { nodeIds: ['c', 'x'] },
    { nodeIds: ['a', 'b', 'y'] }
  ]

  it('colors groups and sizes nodes in a real engine', () => {
    const options: AnalysisStyleOptions = {
      groups,
      sizes: [
        ['a', 4],
        ['b', 1],
        ['7', 4]
      ],
      radius: [0, 20],
      colors: ['#111111', '#222222'],
      otherColor: '#999999'
    }
    const { styleRules, legend }: AnalysisStyles = createAnalysisStyles(options)
    expect(legend).toEqual<AnalysisLegendEntry[]>([
      { color: '#111111', nodeIds: ['a', 'b', 'y'] },
      { color: '#222222', nodeIds: ['c', 'x'] }
    ])
    const rules: GraphStyleRules = styleRules
    const engine = createGraphEngine({ graph: raw, styleRules: rules })
    const node = (id: GraphId) => styleRules.nodes[0]!.appearance({ id }).node
    expect(node('a')).toEqual({
      fill: '#111111',
      stroke: '#111111',
      radius: 20
    })
    expect(node('b').radius).toBe(10)
    expect(node('c')).toMatchObject({ fill: '#222222', radius: 0 })
    expect(node('d').fill).toBe('#999999')
    expect(node(7).radius).toBe(20)
    const edge = (id: string) =>
      styleRules.edges[0]!.appearance(raw.edges.find((e) => e.id === id)!)
    expect(edge('inside')).toEqual({ edge: { stroke: '#111111' } })
    expect(edge('between')).toEqual({ edge: { opacity: 0.35 } })
    expect(edge('other')).toBeNull()
    expect(styleRules.nodes[0]!.id).toBe('analysis')
    expect(styleRules.edges[0]!.id).toBe('analysis')
    const { source, target } = raw.edges[0]!
    expect(styleRules.edges[0]!.appearance({ source, target })).not.toBeNull()
    engine.destroy()
  })

  it('touches only what it was given and has colors for both backgrounds', () => {
    const sized = createAnalysisStyles({ sizes: [['a', 0]] })
    expect(sized.styleRules.nodes[0]!.appearance({ id: 'a' })).toEqual({
      node: { radius: 8 }
    })
    expect(sized.styleRules.edges).toEqual([])
    const [light, dark] = (['light', 'dark'] as const).map(
      (colorScheme) => createAnalysisStyles({ groups, colorScheme }).legend[0]!
    )
    expect(light!.color).not.toBe(dark!.color)
    expect(() => createAnalysisStyles({ sizes: [['a', -1]] })).toThrow()
    expect(() => createAnalysisStyles({ radius: [9, 3] })).toThrow()
  })
})
