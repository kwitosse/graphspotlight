import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphSnapshot
} from '@graphspotlight/core'
import {
  connectNodes,
  type ConnectNodesOptions
} from '@graphspotlight/analytics'

type Row = readonly [source: string, target: string, weight?: number]
type Weighted = GraphSnapshot<unknown, number>

const graphOf = (
  rows: readonly Row[],
  { directed = false, nodes = [] as readonly string[] } = {}
): Weighted =>
  createGraphStore<unknown, number>({
    nodes: [...new Set([...nodes, ...rows.flatMap(([a, b]) => [a, b])])].map(
      (id) => ({ id })
    ),
    edges: rows.map(([source, target, data = 1], index) => ({
      id: `e${index}`,
      source,
      target,
      directed,
      data
    }))
  }).snapshot()
const byData: ConnectNodesOptions<number> = { weight: (edge) => edge.data! }

const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}

/** Tries every set of edges. */
function leastWeight(
  graph: Weighted,
  chosen: readonly string[],
  direction: 'both' | 'out'
): number {
  let least = Infinity
  for (let set = 0; set < 2 ** graph.edges.length; set++) {
    const edges = graph.edges.filter((_, index) => (set >> index) & 1)
    const weight = edges.reduce((sum, edge) => sum + edge.data!, 0)
    if (weight >= least) continue
    const reached = new Set([chosen[0]])
    for (const node of reached)
      for (const { source, target } of edges) {
        if (source === node) reached.add(String(target))
        if (target === node && direction === 'both') reached.add(String(source))
      }
    if (chosen.every((node) => reached.has(node))) least = weight
  }
  return least
}

describe('connectNodes', () => {
  it('goes through a node that no shortest path passes', () => {
    // From corner to corner, the outer edges are as short as it gets.
    const graph = graphOf([
      ['a', 'b', 1.9],
      ['b', 'c', 1.9],
      ['c', 'a', 1.9],
      ['a', 'hub', 1],
      ['b', 'hub', 1],
      ['c', 'hub', 1]
    ])
    expect(connectNodes(graph, ['a', 'b', 'c'], byData)).toEqual({
      nodeIds: ['a', 'b', 'c', 'hub'],
      edgeIds: ['e3', 'e4', 'e5'],
      totalWeight: 3,
      parts: [['a', 'b', 'c']],
      isBest: true
    })
  })

  it('finds the shortest path between two nodes', () => {
    const graph = graphOf([
      ['a', 'x'],
      ['x', 'y'],
      ['y', 'b'],
      ['a', 'z'],
      ['z', 'b']
    ])
    const found = connectNodes(graph, ['a', 'b'])!
    expect(found.edgeIds).toEqual(['e3', 'e4'])
    expect(found.totalWeight).toBe(2)
  })

  it.each(['both', 'out'] as const)(
    'matches a search through all sets of edges, direction %s',
    (direction) => {
      const next = random(direction === 'both' ? 7 : 11)
      const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
      let connected = 0
      let good = 0
      let best = 0
      for (let round = 0; round < 60; round++) {
        const rows: Row[] = Array.from({ length: 11 }, () => [
          names[Math.floor(next() * names.length)]!,
          names[Math.floor(next() * names.length)]!,
          Math.floor(next() * 5)
        ])
        const graph = graphOf(rows, { directed: true, nodes: names })
        const chosen = names.slice(0, 2 + (round % 4))
        const least = leastWeight(graph, chosen, direction)
        const options = { ...byData, direction }
        const found = connectNodes(graph, chosen, options)!
        const quick = connectNodes(graph, chosen, { ...options, maxSteps: 1 })!
        expect(found.parts.length === 1).toBe(least < Infinity)
        expect(quick.parts).toEqual(found.parts)
        for (const answer of [found, quick])
          // A tree has one edge less than nodes, in each part.
          expect(answer.edgeIds).toHaveLength(
            answer.nodeIds.length - answer.parts.length
          )
        expect(found.isBest).toBe(true)
        if (least === Infinity) continue
        connected++
        expect(found.totalWeight).toBe(least)
        good += quick.totalWeight
        best += least
        expect(quick.totalWeight).toBeGreaterThanOrEqual(least)
        if (direction === 'both')
          expect(quick.totalWeight).toBeLessThanOrEqual(2 * least)
      }
      expect(connected).toBeGreaterThan(10)
      expect(good).toBeLessThan(best * 1.1)
    }
  )

  it('follows directions from the first node or toward it', () => {
    const graph = graphOf(
      [
        ['boss', 'team'],
        ['team', 'emma'],
        ['team', 'noah'],
        ['emma', 'boss']
      ],
      { directed: true }
    )
    const out = connectNodes(graph, ['boss', 'emma', 'noah'], {
      direction: 'out'
    })!
    expect(out.edgeIds).toEqual(['e0', 'e1', 'e2'])
    const toward = connectNodes(graph, ['boss', 'emma', 'noah'], {
      direction: 'in'
    })!
    expect(toward.parts).toEqual([['boss', 'emma'], ['noah']])
    expect(toward.edgeIds).toEqual(['e3'])
    expect(toward.nodeIds).toEqual(['boss', 'emma', 'noah'])
  })

  it('tells which nodes cannot be connected', () => {
    const graph = graphOf([
      ['a', 'b'],
      ['c', 'd'],
      ['d', 'e']
    ])
    expect(connectNodes(graph, ['a', 'c', 'b', 'e'])).toMatchObject({
      parts: [
        ['a', 'b'],
        ['c', 'e']
      ],
      edgeIds: ['e0', 'e1', 'e2'],
      totalWeight: 3
    })
    expect(
      connectNodes(graph, ['c', 'e'], { edgeFilter: ({ id }) => id !== 'e2' })
    ).toMatchObject({ parts: [['c'], ['e']], edgeIds: [], totalWeight: 0 })
  })

  it('accepts one node, none and repeated ones, and returns null for unknown ones', () => {
    const graph = graphOf([['a', 'b']])
    expect(connectNodes(graph, [])).toMatchObject({ nodeIds: [], parts: [] })
    expect(connectNodes(graph, ['a', 'a'])).toMatchObject({
      nodeIds: ['a'],
      parts: [['a']]
    })
    expect(connectNodes(graph, ['a', 'nobody'])).toBeNull()
  })

  it('rejects invalid options', () => {
    const graph = graphOf([['a', 'b']])
    for (const options of [
      { weight: () => -1 },
      { weight: () => NaN },
      { maxSteps: 0 },
      { direction: 'up' as 'out' }
    ])
      expect(() => connectNodes(graph, ['a', 'b'], options)).toThrow(GraphError)
  })

  it('connects many nodes of a large graph and says that it may not be the best way', () => {
    const next = random(3)
    const size = 5_000
    const graph = graphOf(
      Array.from({ length: 4 * size }, (_, index) => [
        `n${index % size}`,
        `n${Math.floor(next() * size)}`,
        1 + Math.floor(next() * 9)
      ])
    )
    const chosen = Array.from({ length: 100 }, (_, index) => `n${index * 50}`)
    const found = connectNodes(graph, chosen, byData)!
    expect(found.isBest).toBe(false)
    expect(found.parts).toHaveLength(1)
    expect(found.edgeIds).toHaveLength(found.nodeIds.length - 1)
    expect(chosen.every((id) => found.nodeIds.includes(id))).toBe(true)
  })
})
