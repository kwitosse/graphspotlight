import { describe, expect, it } from 'vitest'

import {
  findOrder,
  type Layers
} from '../packages/layouts/src/hierarchical-crossings.js'
import { runAtOnce } from '../packages/layouts/src/slices.js'

/** Ranks of nodes with edges that often pass several ranks. */
function layered(seed: number, ranks: number, width: number): Layers {
  let state = seed
  const below = (limit: number) =>
    (state = (state * 48271) % 2147483647) % limit
  const rankOf: number[] = []
  const isPlace: boolean[] = []
  const edges: [number, number, number][] = []
  for (let node = 0; node < ranks * width; node++) {
    rankOf.push(Math.floor(node / width))
    isPlace.push(false)
  }
  for (let target = width; target < ranks * width; target++)
    for (let count = 1 + below(2); count > 0; count--) {
      const weight = 1 + below(3)
      let from = below(rankOf[target] * width)
      while (rankOf[from] + 1 < rankOf[target]) {
        rankOf.push(rankOf[from] + 1)
        isPlace.push(true)
        edges.push([from, rankOf.length - 1, weight])
        from = rankOf.length - 1
      }
      if (!edges.some((edge) => edge[0] === from && edge[1] === target))
        edges.push([from, target, weight])
    }
  return {
    count: rankOf.length,
    rankCount: ranks,
    rankOf,
    isPlace,
    edges,
    wanted: rankOf.map((_, node) => node)
  }
}

function crossingsOf({ edges, rankOf }: Layers, order: number[][]): number {
  const place = new Map(
    order.flatMap((nodes) =>
      [...nodes.entries()].map(([at, node]) => [node, at] as const)
    )
  )
  let crossings = 0
  for (const [index, [from, to, weight]] of edges.entries())
    for (const [otherFrom, otherTo, otherWeight] of edges.slice(index + 1))
      if (
        rankOf[from] === rankOf[otherFrom] &&
        (place.get(from)! - place.get(otherFrom)!) *
          (place.get(to)! - place.get(otherTo)!) <
          0
      )
        crossings += weight * otherWeight
  return crossings
}

function* permutations(items: number[]): Generator<number[]> {
  if (items.length < 2) yield items
  else
    for (const [at, first] of items.entries())
      for (const rest of permutations(items.filter((_, index) => index !== at)))
        yield [first, ...rest]
}

/** Tries all orders of three ranks. */
function fewestCrossings(graph: Layers, ranks: number[][]): number {
  const [above, below] = [0, 1].map((rank) => ({
    ...graph,
    edges: graph.edges.filter(([from]) => graph.rankOf[from] === rank)
  }))
  let fewest = Infinity
  for (const middle of permutations(ranks[1])) {
    let crossings = 0
    for (const [part, other] of [
      [above, ranks[0]],
      [below, ranks[2]]
    ] as const)
      crossings += Math.min(
        ...[...permutations(other)].map((nodes) =>
          crossingsOf(part, [nodes, middle])
        )
      )
    fewest = Math.min(fewest, crossings)
  }
  return fewest
}

const graphs = Array.from({ length: 12 }, (_, index) =>
  layered(index + 1, 3 + (index % 2), 3 + (index % 2))
)

describe('search for an order with few crossings', () => {
  it('keeps every node in its rank', () => {
    for (const graph of graphs) {
      const order = runAtOnce(findOrder(graph))
      order.forEach((nodes, rank) => {
        const expected = [...graph.rankOf.keys()].filter(
          (node) => graph.rankOf[node] === rank
        )
        expect([...nodes].sort((a, b) => a - b)).toEqual(expected)
      })
    }
  })

  // Without memory, it counts the crossings of a block again for each look. So
  // a wrong correction after a move would lead to another order.
  it('remembers the right crossings after each move', () => {
    for (const graph of graphs)
      expect(runAtOnce(findOrder(graph))).toEqual(
        runAtOnce(findOrder(graph, 0))
      )
  })

  it('finds the fewest crossings of small graphs', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const graph = layered(seed, 3, 3)
      const ranks = [0, 1, 2].map((rank) =>
        [...graph.rankOf.keys()].filter((node) => graph.rankOf[node] === rank)
      )
      const found = crossingsOf(graph, runAtOnce(findOrder(graph)))
      expect(found).toBe(fewestCrossings(graph, ranks))
    }
  })
})
