import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphSnapshot
} from '@graphspotlight/core'
import {
  createWeaklyConnectedComponents,
  findBackbone
} from '@graphspotlight/analytics'

type Weighted = GraphSnapshot<unknown, number>
type Row = readonly [
  source: string | number,
  target: string | number,
  w?: number
]

const graphOf = (rows: readonly Row[], nodes = 0): Weighted =>
  createGraphStore<unknown, number>({
    nodes: [
      ...new Set([
        ...Array.from({ length: nodes }, (_, id) => id),
        ...rows.flatMap(([a, b]) => [a, b])
      ])
    ].map((id) => ({ id })),
    edges: rows.map(([source, target, data = 1], id) => ({
      id,
      source,
      target,
      data
    }))
  }).snapshot()
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}
const without = (graph: Weighted, ids: readonly (string | number)[]) =>
  graphOf(
    graph.edges
      .filter(({ id }) => !ids.includes(id))
      .map(({ source, target }) => [source, target]),
    graph.nodes.length
  )
const parts = (graph: Weighted) =>
  createWeaklyConnectedComponents(graph)
    .map((ids) => ids.map(String).sort().join())
    .sort()

/** Nodes in groups, with many edges inside a group. */
function groups(edges: number, inside: number, size: number, seed = 1) {
  const next = random(seed)
  const pick = (count: number) => Math.floor(next() * count)
  const rows = new Map<string, Row>()
  while (rows.size < edges) {
    const a = pick(100)
    const b =
      next() < inside ? Math.floor(a / size) * size + pick(size) : pick(100)
    if (a < b) rows.set(`${a}-${b}`, [a, b])
  }
  return graphOf([...rows.values()], 100)
}
/** The share of these edges that stay inside a group. */
const inside = (
  graph: Weighted,
  size: number,
  ids: readonly (string | number)[] = graph.edges.map(({ id }) => id)
) =>
  ids.filter((id) => {
    const { source, target } = graph.edges[Number(id)]!
    return (
      Math.floor(Number(source) / size) === Math.floor(Number(target) / size)
    )
  }).length / ids.length

describe('findBackbone', () => {
  it('keeps groups and drops most edges between them', () => {
    for (const seed of [1, 2, 3]) {
      const graph = groups(900, 0.5, 20, seed)
      const { keptEdgeIds, hiddenEdgeIds } = findBackbone(graph)
      expect(keptEdgeIds).toHaveLength(200)
      expect(hiddenEdgeIds).toHaveLength(700)
      expect(inside(graph, 20)).toBeLessThan(0.6)
      expect(inside(graph, 20, keptEdgeIds)).toBeGreaterThan(0.85)
      // Groups of ten leave much less to compare.
      const small = groups(500, 0.5, 10, seed)
      expect(
        inside(small, 10, findBackbone(small).keptEdgeIds)
      ).toBeGreaterThan(inside(small, 10) + 0.15)
    }
  })

  it('keeps connected parts connected, also with no room at all', () => {
    const next = random(4)
    for (let round = 0; round < 40; round++) {
      const rows = Array.from({ length: 60 }, (): Row => [
        Math.floor(next() * 30),
        Math.floor(next() * 30)
      ])
      const graph = graphOf(rows, 30)
      const loops = rows.filter(([a, b]) => a === b).length
      const { keptEdgeIds, hiddenEdgeIds } = findBackbone(graph, {
        maxEdges: round % 2 === 0 ? 0 : 40
      })
      expect(parts(without(graph, hiddenEdgeIds))).toEqual(parts(graph))
      expect([...keptEdgeIds, ...hiddenEdgeIds].map(Number).sort()).toEqual(
        graph.edges.map(({ id }) => Number(id)).sort()
      )
      if (round % 2 === 1) {
        expect(keptEdgeIds.length).toBeLessThanOrEqual(40)
        // Edges side by side do not fit when only one place is left.
        expect(keptEdgeIds.length).toBeGreaterThan(36)
      } else expect(keptEdgeIds.length - loops).toBeLessThan(45)
    }
  })

  it('follows weights within each node, not over the whole graph', () => {
    // The small numbers around "quiet" matter there.
    const graph = graphOf([
      ['busy', 'a', 900],
      ['busy', 'b', 800],
      ['busy', 'c', 700],
      ['a', 'b', 600],
      ['b', 'c', 500],
      ['busy', 'quiet', 1],
      ['quiet', 'x', 9],
      ['quiet', 'y', 8],
      ['x', 'y', 2]
    ])
    const { keptEdgeIds } = findBackbone(graph, {
      maxEdges: 6,
      weight: ({ data }) => data!
    })
    expect(keptEdgeIds).toEqual([0, 1, 2, 5, 6, 7])
  })

  it('keeps or hides edges side by side together, and always keeps loops', () => {
    const graph = graphOf([
      ['a', 'b', 1],
      ['b', 'a', 1],
      ['b', 'c', 3],
      ['c', 'a', 3],
      ['c', 'c', 0]
    ])
    expect(
      findBackbone(graph, { maxEdges: 4, weight: ({ data }) => data! })
    ).toEqual({
      keptEdgeIds: [2, 3, 4],
      hiddenEdgeIds: [0, 1],
      graphVersion: graph.version
    })
  })

  it('returns everything when there is room, and nothing for an empty graph', () => {
    const graph = groups(150, 0.5, 10)
    expect(findBackbone(graph, { maxEdges: 150 }).hiddenEdgeIds).toEqual([])
    expect(findBackbone(graphOf([]))).toMatchObject({
      keptEdgeIds: [],
      hiddenEdgeIds: []
    })
  })

  it('rejects invalid options', () => {
    const graph = graphOf([['a', 'b']])
    for (const options of [
      { maxEdges: -1 },
      { maxEdges: 1.5 },
      { weight: () => -1 },
      { weight: () => NaN }
    ])
      expect(() => findBackbone(graph, options)).toThrow(GraphError)
  })
})
