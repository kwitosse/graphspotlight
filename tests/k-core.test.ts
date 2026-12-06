import { describe, expect, it } from 'vitest'
import { analyzeKCore, type KCoreOptions } from '@graphspotlight/analytics'
import {
  createGraphStore,
  GraphError,
  type GraphId
} from '@graphspotlight/core'

type Link = readonly [GraphId, GraphId]
const options = { projection: 'undirected' } as const

function snapshot(ids: readonly GraphId[], links: readonly Link[]) {
  return createGraphStore({
    nodes: ids.map((id) => ({ id })),
    edges: links.map(([source, target], i) => ({
      id: `edge-${i}`,
      source,
      target,
      directed: i % 2 === 0
    }))
  }).snapshot()
}

const triangle = [
  ['a', 'b'],
  ['b', 'c'],
  ['c', 'a']
] as const
const chain = [
  ['c', 'tail'],
  ['tail', 'tip']
] as const

describe('analyzeKCore', () => {
  it.each([
    {
      name: 'star',
      ids: ['a', 'b', 'c', 'd'],
      links: [
        ['a', 'b'],
        ['a', 'c'],
        ['a', 'd']
      ],
      cores: [1, 1, 1, 1]
    },
    {
      name: 'circle',
      ids: ['a', 'b', 'c', 'd'],
      links: [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'd'],
        ['d', 'a']
      ],
      cores: [2, 2, 2, 2]
    },
    {
      name: 'triangle with a chain',
      ids: ['a', 'b', 'c', 'tail', 'tip'],
      links: [...triangle, ...chain],
      cores: [2, 2, 2, 1, 1]
    },
    {
      name: 'disconnected triangle, pair and isolate',
      ids: ['tip', 'b', 'c', 'pair', 'a', 'alone'],
      links: [...triangle, ['pair', 'tip']],
      cores: [1, 2, 2, 1, 2, 0]
    },
    { name: 'empty snapshot', ids: [], links: [], cores: [] }
  ] as const)('matches $name', ({ ids, links, cores }) => {
    const graph = snapshot(ids, links)
    const result = analyzeKCore(graph, options)
    expect(result).toEqual({
      sourceVersion: graph.version,
      maxCore: Math.max(0, ...cores),
      nodes: ids.map((nodeId, i) => ({ nodeId, core: cores[i] }))
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.nodes)).toBe(true)
    expect(result.nodes.every(Object.isFrozen)).toBe(true)
  })

  it('ignores loops and collapses parallel and reciprocal mixed-direction edges', () => {
    const graph = snapshot(
      [1, 'b', 'loop'],
      [
        [1, '1'],
        ['loop', 'loop'],
        ['1', 'b'],
        ['b', 1],
        [1, 'b']
      ]
    )
    expect(analyzeKCore(graph, options).nodes).toEqual([
      { nodeId: 1, core: 1 },
      { nodeId: 'b', core: 1 },
      { nodeId: 'loop', core: 0 }
    ])
    expect(graph.edges).toHaveLength(5)
  })

  it('checks inclusive raw-input budgets before inspecting adjacency', () => {
    const graph = snapshot(
      ['a', 'b'],
      [
        ['a', 'b'],
        ['b', 'a'],
        ['a', 'a']
      ]
    )
    expect(
      analyzeKCore(graph, { ...options, maxNodes: 2, maxEdges: 3 }).maxCore
    ).toBe(1)
    for (const limit of [{ maxEdges: 2 }, { maxNodes: 1 }]) {
      const unreadable = new Proxy(graph.edges[0], {
        get() {
          throw new Error('The budget check read edge contents.')
        }
      })
      const oversized = {
        ...graph,
        edges: [unreadable, ...graph.edges.slice(1)]
      }
      expect(() => analyzeKCore(oversized, { ...options, ...limit })).toThrow(
        GraphError
      )
      expect(() => analyzeKCore(oversized, { ...options, ...limit })).toThrow(
        /budget/
      )
    }
  })

  it('rejects invalid options or incomplete endpoints without a result', () => {
    const graph = snapshot(['a', 'b'], [['a', 'b']])
    for (const invalid of [undefined, {}, { projection: 'directed' }]) {
      expect(() => analyzeKCore(graph, invalid as KCoreOptions)).toThrow(
        /explicit undirected/
      )
    }
    for (const limit of [
      { maxNodes: -1 },
      { maxNodes: 100_001 },
      { maxEdges: 500_001 },
      { maxEdges: 1.5 }
    ]) {
      expect(() => analyzeKCore(graph, { ...options, ...limit })).toThrow(
        GraphError
      )
    }
    expect(() =>
      analyzeKCore({ ...graph, nodes: graph.nodes.slice(0, 1) }, options)
    ).toThrow(/endpoints/)
  })

  it('matches independent repeated degree pruning for every simple five-node topology', () => {
    const ids = [0, 1, 2, 3, 4]
    const pairs = ids.flatMap((a) =>
      ids.slice(a + 1).map((b) => [a, b] as const)
    )
    for (let mask = 0; mask < 2 ** pairs.length; mask++) {
      const links = pairs.filter((_, i) => (mask & (1 << i)) !== 0)
      const expected = new Array<number>(ids.length).fill(0)
      for (let k = 1; k < ids.length; k++) {
        let survivors = new Set(ids)
        while (true) {
          const remaining = [...survivors].filter(
            (node) =>
              links.filter(
                ([a, b]) =>
                  (a === node && survivors.has(b)) ||
                  (b === node && survivors.has(a))
              ).length >= k
          )
          if (remaining.length === survivors.size) break
          survivors = new Set(remaining)
        }
        for (const node of survivors) expected[node] = k
      }

      const result = analyzeKCore(snapshot(ids, links), options)
      const reversed = analyzeKCore(
        snapshot(
          [...ids].reverse(),
          [...links].reverse().map(([a, b]) => [b, a])
        ),
        options
      )
      expect(
        result.nodes.map(({ core }) => core),
        `topology ${mask}`
      ).toEqual(expected)
      expect(reversed.nodes, `reversed topology ${mask}`).toEqual(
        [...result.nodes].reverse()
      )
    }
  })
})
