import { describe, expect, it } from 'vitest'

import {
  findGroupOrder,
  findOrder,
  type Layers
} from '../packages/layouts/src/hierarchical-crossings.js'
import type { OrderTree } from '../packages/layouts/src/hierarchical-group-order.js'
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

/** Group 3 is in group 1. An edge belongs to the group around both ends. */
const parentOf = Int32Array.of(-1, 0, 0, 1)
function grouped({ count, rankOf, isPlace, edges }: Layers, seed: number) {
  let state = seed
  const ownerOf = Int32Array.from({ length: count }, (_, node) => {
    state = (state * 48271) % 2147483647
    return isPlace[node] ? -1 : state % parentOf.length
  })
  const above = (group: number): number[] =>
    group < 0 ? [] : [group, ...above(parentOf[group])]
  const below = new Map(edges.map(([from, to]) => [from, to]))
  for (const [from, to] of edges) {
    if (isPlace[from] || !isPlace[to]) continue
    const places = [to]
    let end = below.get(to)!
    for (; isPlace[end]; end = below.get(end)!) places.push(end)
    const around = above(ownerOf[end])
    const owner = above(ownerOf[from]).find((group) => around.includes(group))!
    for (const place of places) ownerOf[place] = owner
  }
  const ranks = [...parentOf.keys()].map((group) =>
    [...ownerOf]
      .map((owner, node) => (above(owner).includes(group) ? rankOf[node] : -1))
      .filter((rank) => rank >= 0)
  )
  const tree: OrderTree = {
    ownerOf,
    parentOf,
    first: Int32Array.from(ranks, (own) => Math.min(...own)),
    last: Int32Array.from(ranks, (own) => Math.max(...own))
  }
  return { tree, isIn: (n: number, g: number) => above(ownerOf[n]).includes(g) }
}

/** All orders in which the nodes of each group stay together. */
function* groupOrders(
  graph: Layers,
  tree: OrderTree,
  group: number
): Generator<number[][]> {
  const { isPlace, edges } = graph
  const blocks: (number[] | { inner: number })[] = []
  for (const node of graph.rankOf.keys()) {
    if (tree.ownerOf[node] !== group) continue
    if (edges.some(([from, to]) => to === node && isPlace[from] && isPlace[to]))
      continue
    const block = [node]
    for (let last = node; isPlace[last];) {
      last = edges.find(([from]) => from === last)![1]
      if (isPlace[last]) block.push(last)
    }
    blocks.push(block)
  }
  tree.parentOf.forEach((parent, inner) => {
    if (parent === group && tree.ownerOf.some((owner) => owner >= inner))
      blocks.push({ inner })
  })
  function* fill(order: typeof blocks): Generator<number[][]> {
    if (order.length === 0) yield []
    else
      for (const rest of fill(order.slice(1))) {
        const [first] = order
        if (Array.isArray(first)) yield [first, ...rest]
        else
          for (const inner of groupOrders(graph, tree, first.inner))
            yield [...inner, ...rest]
      }
  }
  for (const order of permutations([...blocks.keys()]))
    yield* fill(order.map((at) => blocks[at]))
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

  it('keeps the nodes of a group together in all ranks', () => {
    for (const [index, graph] of graphs.entries()) {
      const { tree, isIn } = grouped(graph, index + 1)
      const found = runAtOnce(findGroupOrder(graph, tree))
      const order = [...found.keys()].sort((a, b) => found[a] - found[b])
      for (const group of [1, 2, 3]) {
        const inside = order.map((node) => isIn(node, group))
        const first = inside.indexOf(true)
        const last = inside.lastIndexOf(true)
        expect(inside.slice(first, last + 1)).not.toContain(false)
      }
    }
  })

  // A wrong number for a move of a whole group would end in a worse order.
  it('finds the best order of small graphs with groups', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const graph = layered(seed, 3, 2)
      const { tree, isIn } = grouped(graph, seed)
      const costOf = (numbers: ArrayLike<number>): number => {
        const nodes = [...graph.rankOf.keys()]
        const ranks = [0, 1, 2].map((rank) =>
          nodes
            .filter((node) => graph.rankOf[node] === rank)
            .sort((a, b) => numbers[a] - numbers[b])
        )
        let passes = 0
        for (const [from, to] of graph.edges)
          for (const group of [1, 2, 3]) {
            const own = nodes.filter((node) => isIn(node, group))
            const gap = graph.rankOf[from]
            if (own.includes(from) || own.includes(to)) continue
            if (gap < tree.first[group] || gap >= tree.last[group]) continue
            const sides = own.map(
              (node) =>
                (numbers[node] - numbers[from]) * (numbers[node] - numbers[to])
            )
            if (sides.every((side) => side < 0)) passes++
          }
        return crossingsOf(graph, ranks) + 12 * passes
      }
      let fewest = Infinity
      for (const order of groupOrders(graph, tree, 0)) {
        const numbers = new Float64Array(graph.count)
        order.flatMap((block, at) => block.map((node) => (numbers[node] = at)))
        fewest = Math.min(fewest, costOf(numbers))
      }
      expect(costOf(runAtOnce(findGroupOrder(graph, tree)))).toBe(fewest)
    }
  })
})
