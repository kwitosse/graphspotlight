import { describe, expect, it } from 'vitest'
import {
  analyzeBipartite,
  analyzeClustering,
  createAnalysisStyles,
  eigenvectorCentrality,
  estimateBetweenness,
  estimateEdgeBetweenness,
  findSimilarNodes,
  type BipartiteOptions,
  type BipartiteResult,
  type ClusteringNode,
  type ClusteringOptions,
  type ClusteringResult,
  type EdgeBetweennessEstimateResult,
  type EdgeBetweennessScore,
  type EigenvectorCentralityOptions,
  type EigenvectorCentralityResult,
  type SimilarNodes,
  type SimilarNodesOptions,
  type SimilarNodesResult
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  GraphError,
  type GraphId
} from '@graphspotlight/core'

type Link = readonly [GraphId, GraphId]

/** Edges are called `source-target`, with a number for repeated ones. */
function snapshot(
  links: readonly Link[],
  { directed = true, nodes = [] as readonly GraphId[] } = {}
) {
  const used = new Map<string, number>()
  return createGraphStore({
    nodes: [...new Set([...nodes, ...links.flat()])].map((id) => ({ id })),
    edges: links.map(([source, target]) => {
      const name = `${source}-${target}`
      const copy = (used.get(name) ?? 0) + 1
      used.set(name, copy)
      return {
        id: copy === 1 ? name : `${name}-${copy}`,
        source,
        target,
        directed,
        data: { strength: copy }
      }
    })
  }).snapshot()
}
const links = (text: string) =>
  text.split(' ').map((pair) => pair.split('-') as [string, string])
const undirected = { projection: 'undirected' } as const

// Two triangles that a single edge connects.
const barbell = links('a-b b-c c-a c-d d-e e-f f-d')

describe('findSimilarNodes', () => {
  // Who buys what.
  const purchases = links(
    'ann-tea ann-milk ann-bread bob-tea bob-milk cat-bread cat-jam dan-soap'
  )

  it('ranks pairs by the share of common neighbors', () => {
    const graph = snapshot(purchases)
    const result: SimilarNodesResult = findSimilarNodes(graph)
    const best: SimilarNodes = result.pairs[0]!
    expect(best).toEqual({ nodeIds: ['tea', 'milk'], similarity: 1, shared: 2 })
    expect(result.pairs[1]).toEqual({
      nodeIds: ['ann', 'bob'],
      similarity: 2 / 3,
      shared: 2
    })
    expect(result.status).toBe('complete')
    expect(result.graphVersion).toBe(graph.version)
    expect(result.pairs.flatMap(({ nodeIds }) => nodeIds)).not.toContain('soap')
  })

  it('compares one node with the others and puts it first', () => {
    const options: SimilarNodesOptions = { nodeId: 'cat' }
    expect(findSimilarNodes(snapshot(purchases), options).pairs).toEqual([
      { nodeIds: ['cat', 'ann'], similarity: 1 / 4, shared: 1 }
    ])
    expect(
      findSimilarNodes(snapshot(purchases), { nodeId: 'nobody' }).pairs
    ).toEqual([])
  })

  it('uses only targets or only sources when direction matters', () => {
    // x and y have the same target, y and z the same source.
    const graph = snapshot(links('x-t y-t s-y s-z'))
    const pairs = (direction: 'out' | 'in') =>
      findSimilarNodes(graph, { direction }).pairs.map(({ nodeIds }) => nodeIds)
    expect(pairs('out')).toEqual([['x', 'y']])
    expect(pairs('in')).toEqual([['y', 'z']])
  })

  it('ignores loops and repeated edges', () => {
    const graph = snapshot(links('x-t x-t x-x y-t t-t'))
    expect(findSimilarNodes(graph).pairs).toEqual([
      { nodeIds: ['x', 'y'], similarity: 1, shared: 1 }
    ])
  })

  it('returns the best pairs of a larger graph, as a full sort would', () => {
    let state = 1
    const random = (n: number) =>
      Math.floor(
        (((state = (state * 48271) % 2147483647) - 1) / 2147483646) * n
      )
    const graph = snapshot(
      Array.from({ length: 900 }, (): Link => [random(300), random(300)])
    )
    const all = findSimilarNodes(graph, { maxPairs: 1e6 }).pairs
    expect(all.length).toBeGreaterThan(2000)
    expect(findSimilarNodes(graph, { maxPairs: 7 }).pairs).toEqual(
      all.slice(0, 7)
    )
    const similar = findSimilarNodes(graph, {
      minSimilarity: 0.3,
      maxPairs: 1e6
    }).pairs
    expect(similar).toEqual(all.filter(({ similarity }) => similarity >= 0.3))
  })

  it('says when the budget ended the search', () => {
    const result = findSimilarNodes(snapshot(purchases), { maxEdgeVisits: 6 })
    expect(result.status).toBe('edges')
    expect(result.edgeVisits).toBeLessThanOrEqual(6)
  })
})

describe('analyzeClustering', () => {
  const options: ClusteringOptions = undirected

  it('tells how closely neighbors are connected', () => {
    const graph = snapshot(barbell, { nodes: ['alone'] })
    const result: ClusteringResult = analyzeClustering(graph, options)
    const rows: readonly ClusteringNode[] = result.nodes
    expect(rows.slice(0, 4)).toEqual([
      { nodeId: 'alone', neighbors: 0, triangles: 0, coefficient: 0 },
      { nodeId: 'a', neighbors: 2, triangles: 1, coefficient: 1 },
      { nodeId: 'b', neighbors: 2, triangles: 1, coefficient: 1 },
      { nodeId: 'c', neighbors: 3, triangles: 1, coefficient: 1 / 3 }
    ])
    expect(result.average).toBeCloseTo((4 + 2 / 3) / 7)
    expect(result.transitivity).toBeCloseTo(6 / 10)
    expect(result.graphVersion).toBe(graph.version)
  })

  it('ignores direction, loops and repeated edges', () => {
    const messy = snapshot(links('a-b b-a a-b c-b a-c a-a'))
    expect(
      analyzeClustering(messy, options).nodes.map((row) => row.coefficient)
    ).toEqual([1, 1, 1])
  })

  it('returns no rows when the graph is above the budget', () => {
    const graph = snapshot(barbell)
    const needed = analyzeClustering(graph, options).edgeVisits
    expect(
      analyzeClustering(graph, { ...options, maxEdgeVisits: needed - 1 })
    ).toMatchObject({
      status: 'edges',
      nodes: [],
      average: null,
      transitivity: null,
      edgeVisits: needed
    })
  })

  it('does not slow down at a node with very many neighbors', () => {
    const star = snapshot(
      Array.from({ length: 50_000 }, (_, i): Link => ['hub', i])
    )
    expect(analyzeClustering(star, options).edgeVisits).toBe(50_000)
  })

  it('accepts an empty graph', () => {
    expect(analyzeClustering(snapshot([]), options)).toMatchObject({
      nodes: [],
      average: 0,
      transitivity: 0,
      status: 'complete'
    })
  })
})

describe('eigenvectorCentrality', () => {
  const scoresOf = (result: EigenvectorCentralityResult) =>
    new Map(result.scores.map(({ nodeId, score }) => [nodeId, score]))

  it('prefers the friend of important nodes to one with as many friends', () => {
    // p and q both have two friends, but those of p are well connected.
    const graph = snapshot(
      links('a-b a-c a-d b-c b-d c-d p-a p-b q-x q-y x-a'),
      { directed: false }
    )
    const scores = scoresOf(eigenvectorCentrality(graph))
    expect(scores.get('p')).toBeGreaterThan(3 * scores.get('q')!)
  })

  it('settles in a graph with two sides', () => {
    const star = snapshot(links('hub-a hub-b hub-c hub-d'))
    const result = eigenvectorCentrality(star, { tolerance: 1e-10 })
    expect(result.converged).toBe(true)
    expect(result.edgeVisits).toBe(8 * result.iterations)
    expect(result.graphVersion).toBe(star.version)
    const [hub, leaf] = result.scores.map(({ score }) => score)
    expect(hub).toBeCloseTo(Math.SQRT1_2)
    expect(leaf).toBeCloseTo(Math.SQRT1_2 / 2)
  })

  it('passes importance along the direction', () => {
    const loop = links('a-b b-a b-end')
    const forward = scoresOf(
      eigenvectorCentrality(snapshot(loop), { direction: 'out' })
    )
    const back = scoresOf(
      eigenvectorCentrality(snapshot(loop), { direction: 'in' })
    )
    expect(forward.get('end')).toBeCloseTo(Math.sqrt(1 / 3))
    expect(back.get('end')).toBeCloseTo(0)
  })

  it('has only zeros where no importance can circulate', () => {
    for (const graph of [snapshot(links('a-b b-c')), snapshot([])])
      expect(eigenvectorCentrality(graph, { direction: 'out' })).toMatchObject({
        status: 'converged',
        iterations: 0,
        scores: graph.nodes.map(({ id }) => ({ nodeId: id, score: 0 }))
      })
  })

  it('uses weights of any size and leaves out edges without weight', () => {
    const graph = snapshot(links('a-b a-b a-c'))
    const result = (scale: number) => {
      const options: EigenvectorCentralityOptions = {
        weight: ({ id }) => (id === 'a-c' ? 0 : scale)
      }
      return eigenvectorCentrality(graph, options)
    }
    for (const scale of [1, 1e-300, 1e308]) {
      const scores = scoresOf(result(scale))
      expect(scores.get('a')).toBeCloseTo(Math.SQRT1_2)
      expect(scores.get('c')).toBeCloseTo(0)
    }
  })

  it('reports an unfinished run', () => {
    const graph = snapshot(barbell)
    expect(eigenvectorCentrality(graph, { maxIterations: 1 }).status).toBe(
      'iterations'
    )
    expect(eigenvectorCentrality(graph, { maxEdgeVisits: 1 })).toMatchObject({
      status: 'edges',
      converged: false,
      residual: null
    })
  })
})

describe('estimateEdgeBetweenness', () => {
  it('finds the edge that holds two groups together', () => {
    const result: EdgeBetweennessEstimateResult = estimateEdgeBetweenness(
      snapshot(barbell),
      { direction: 'both' }
    )
    const best: EdgeBetweennessScore = [...result.scores].sort(
      (a, b) => b.betweenness - a.betweenness
    )[0]!
    // 9 of the 15 pairs of nodes need it.
    expect(best.edgeId).toBe('c-d')
    expect(best.betweenness).toBeCloseTo(9 / 15)
    expect(result.exact).toBe(true)
  })

  it('shares the value between repeated edges and gives loops none', () => {
    const { scores } = estimateEdgeBetweenness(
      snapshot(links('a-b a-b b-b b-c'))
    )
    // Of the 6 ordered pairs, a-b, a-c and b-c have a route.
    expect(scores.map(({ betweenness }) => betweenness)).toEqual([
      1 / 6,
      1 / 6,
      0,
      1 / 3
    ])
  })

  it('samples like the estimate for nodes and stops at the budget', () => {
    const graph = snapshot(barbell)
    const options = { direction: 'both', samples: 3, seed: 7 } as const
    const edges = estimateEdgeBetweenness(graph, options)
    const nodes = estimateBetweenness(graph, options)
    expect(edges).toMatchObject({ samples: 3, exact: false, seed: 7 })
    expect(edges.graphVersion).toBe(nodes.graphVersion)
    expect(edges.edgeVisits).toBe((nodes.edgeVisits / 2) * 3)
    expect(
      estimateEdgeBetweenness(graph, { ...options, maxEdgeVisits: 1 })
    ).toMatchObject({ scores: [], samples: 0, status: 'edges' })
  })
})

describe('graphs with more shortest paths than a number can hold', () => {
  // Every diamond doubles the number of paths. The long way around ends at the
  // same place, so a huge count meets a count of one.
  const chain = (diamonds: number) => {
    const nodes = [{ id: 'j0' }]
    const edges: { id: string; source: string; target: string }[] = []
    const link = (source: string, target: string) =>
      edges.push({ id: `${source}-${target}`, source, target })
    for (let i = 0; i < diamonds; i += 1) {
      nodes.push({ id: `a${i}` }, { id: `b${i}` }, { id: `j${i + 1}` })
      for (const side of ['a', 'b']) {
        link(`j${i}`, side + i)
        link(side + i, `j${i + 1}`)
      }
    }
    for (let i = 1; i < 2 * diamonds; i += 1) {
      nodes.push({ id: `c${i}` })
      link(i === 1 ? 'j0' : `c${i - 1}`, `c${i}`)
    }
    link(`c${2 * diamonds - 1}`, `j${diamonds}`)
    return createGraphStore({ nodes, edges }).snapshot()
  }
  const diamonds = 1100
  // Only the search from the first node sees them all.
  const options = { samples: 5 * diamonds }

  it('still gives both sides of a diamond the same exact share', () => {
    const graph = chain(diamonds)
    const { scores } = estimateBetweenness(graph, options)
    expect(scores.every((row) => Number.isFinite(row.betweenness))).toBe(true)
    const of = new Map(scores.map((row) => [row.nodeId, row.betweenness]))
    const size = graph.nodes.length
    // Half of the routes from every node before a550 to every node after it.
    const before = 3 * 550 + 1
    const after = 3 * (diamonds - 550) - 2
    // Paths from j0 to the end by the long way are one in 2 ** 1100.
    expect(of.get('a550')! * (size - 1) * (size - 2)).toBeCloseTo(
      (before * after) / 2,
      3
    )
    expect(of.get('a550')).toBeCloseTo(of.get('b550')!, 12)
  })

  it('gives finite shares to edges too', () => {
    const graph = chain(diamonds)
    const { scores } = estimateEdgeBetweenness(graph, options)
    const of = new Map(scores.map((row) => [row.edgeId, row.betweenness]))
    const size = graph.nodes.length
    const before = 3 * 550 + 1
    const after = 3 * (diamonds - 550) - 2
    // Half of the routes to every later node, and all routes to a550.
    expect(of.get('j550-a550')! * size * (size - 1)).toBeCloseTo(
      before * (after / 2 + 1),
      3
    )
    expect(scores.every((row) => Number.isFinite(row.betweenness))).toBe(true)
  })
})

describe('analyzeBipartite', () => {
  const options: BipartiteOptions = undirected
  const sidesOf = (result: BipartiteResult) =>
    result.bipartite ? result.sides : null

  it('puts the side where edges start first in every part', () => {
    const graph = snapshot(links('ann-tea bob-tea ann-milk cat-jam'), {
      // The jam comes before cat, but the edge starts at cat.
      nodes: ['jam', 'alone']
    })
    expect(sidesOf(analyzeBipartite(graph, options))).toEqual([
      ['alone', 'ann', 'bob', 'cat'],
      ['jam', 'tea', 'milk']
    ])
  })

  it('starts with the earliest node without direction', () => {
    const graph = snapshot(links('a-b c-b'), { directed: false })
    const result = analyzeBipartite(graph, options)
    expect(result.graphVersion).toBe(graph.version)
    if (!result.bipartite) throw new Error('expected two sides')
    expect(result.bipartite).toBe(true)
    expect(result.sides).toEqual([['a', 'c'], ['b']])
  })

  it('shows an odd round trip with its exact edges', () => {
    const graph = snapshot(links('r-a r-b a-c b-d c-e d-e x-r'))
    const result = analyzeBipartite(graph, options)
    expect(result.bipartite).toBe(true)

    const odd = snapshot(links('x-r r-a r-b a-c b-d c-d'))
    const answer = analyzeBipartite(odd, options)
    if (answer.bipartite) throw new Error('expected an odd cycle')
    const { nodeIds, edgeIds } = answer.oddCycle
    expect(edgeIds).toHaveLength(5)
    expect(nodeIds).toHaveLength(6)
    expect(nodeIds.at(-1)).toBe(nodeIds[0])
    edgeIds.forEach((id, index) => {
      const edge = odd.edges.find((edge) => edge.id === id)!
      expect([edge.source, edge.target].sort()).toEqual(
        [nodeIds[index], nodeIds[index + 1]].sort()
      )
    })
  })

  it('treats a loop as an odd cycle of one edge', () => {
    expect(analyzeBipartite(snapshot(links('a-b b-b')), options)).toMatchObject(
      { bipartite: false, oddCycle: { nodeIds: ['b', 'b'], edgeIds: ['b-b'] } }
    )
  })
})

describe('createAnalysisStyles with edge widths', () => {
  it('widens edges by value and keeps edges between groups clear', () => {
    const { styleRules } = createAnalysisStyles({
      groups: [{ nodeIds: ['a', 'b'] }, { nodeIds: ['c', 'd'] }],
      edgeWidths: [
        ['b-c', 10],
        ['a-b', 5]
      ],
      width: [2, 6],
      colors: ['red', 'blue']
    })
    const edge = (id: string) => {
      const [source, target] = id.split('-') as [string, string]
      return styleRules.edges[0]!.appearance({ id, source, target })
    }
    expect(edge('b-c')).toEqual({ edge: { strokeWidth: 6 } })
    expect(edge('a-b')).toEqual({ edge: { stroke: 'red', strokeWidth: 4 } })
    expect(edge('c-d')).toEqual({ edge: { stroke: 'blue', strokeWidth: 2 } })
  })

  it('works without groups and rejects broken values', () => {
    const { styleRules } = createAnalysisStyles({ edgeWidths: [['e', 1]] })
    expect(
      styleRules.edges[0]!.appearance({ id: 'e', source: 'a', target: 'b' })
    ).toEqual({ edge: { strokeWidth: 8 } })
    expect(() => createAnalysisStyles({ edgeWidths: [['e', -1]] })).toThrow(
      RangeError
    )
    expect(() => createAnalysisStyles({ width: [3, 1] })).toThrow(RangeError)
  })
})

describe('wrong options', () => {
  const graph = snapshot(barbell)
  it.each<[string, () => unknown]>([
    ['direction', () => findSimilarNodes(graph, { direction: 'up' as 'out' })],
    ['minSimilarity', () => findSimilarNodes(graph, { minSimilarity: 2 })],
    ['maxPairs', () => findSimilarNodes(graph, { maxPairs: 0 })],
    ['maxEdgeVisits', () => findSimilarNodes(graph, { maxEdgeVisits: -1 })],
    ['projection', () => analyzeClustering(graph, {} as ClusteringOptions)],
    [
      'maxEdgeVisits',
      () => analyzeClustering(graph, { ...undirected, maxEdgeVisits: 0.5 })
    ],
    ['projection', () => analyzeBipartite(graph, {} as BipartiteOptions)],
    ['weight', () => eigenvectorCentrality(graph, { weight: () => -1 })],
    ['tolerance', () => eigenvectorCentrality(graph, { tolerance: 0 })],
    [
      'maxIterations',
      () => eigenvectorCentrality(graph, { maxIterations: -1 })
    ],
    ['samples', () => estimateEdgeBetweenness(graph, { samples: 0 })]
  ])('names %s', (field, run) => {
    try {
      run()
    } catch (error) {
      expect(error).toBeInstanceOf(GraphError)
      expect((error as GraphError).issues[0]).toMatchObject({ field })
      return
    }
    throw new Error('expected an error')
  })
})
