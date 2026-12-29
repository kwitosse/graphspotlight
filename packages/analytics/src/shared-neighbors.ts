import type { readNeighbors } from './neighbors.js'

type Neighbors = ReturnType<typeof readNeighbors>

export interface SharedNeighborWalk {
  readonly size: number
  readonly own: Neighbors
  /** The nodes that have a given node as a neighbor. */
  readonly owners: Neighbors
  /** Pairs with this node only. -1 stands for a node that does not exist. */
  readonly only?: number
  readonly maxEdgeVisits: number
  /** What a neighbor adds to `weight`. */
  readonly weights?: Float64Array
}

/** Visits every pair of nodes with a shared neighbor once. */
export function walkSharedNeighbors(
  { size, own, owners, only, maxEdgeVisits, weights }: SharedNeighborWalk,
  visit: (first: number, second: number, shared: number, weight: number) => void
): { status: 'complete' | 'edges'; edgeVisits: number } {
  const shared = new Int32Array(size)
  const met = new Int32Array(size)
  const weight = new Float64Array(weights ? size : 0)
  let edgeVisits = 0
  if (only === -1) return { status: 'complete', edgeVisits }
  const end = only === undefined ? size : only + 1
  for (let first = only ?? 0; first < end; first += 1) {
    let visits = 0
    for (let i = own.offsets[first]; i < own.offsets[first + 1]; i += 1) {
      const neighbor = own.targets[i]
      visits += owners.offsets[neighbor + 1] - owners.offsets[neighbor]
    }
    if (edgeVisits + visits > maxEdgeVisits)
      return { status: 'edges', edgeVisits }
    edgeVisits += visits
    let count = 0
    for (let i = own.offsets[first]; i < own.offsets[first + 1]; i += 1) {
      const neighbor = own.targets[i]
      const last = owners.offsets[neighbor + 1]
      for (let j = owners.offsets[neighbor]; j < last; j += 1) {
        const second = owners.targets[j]
        if (only === undefined ? second <= first : second === first) continue
        if (shared[second] === 0) met[count++] = second
        shared[second] += 1
        if (weights) weight[second] += weights[neighbor]
      }
    }
    for (let i = 0; i < count; i += 1) {
      const second = met[i]
      visit(first, second, shared[second], weights ? weight[second] : 0)
      shared[second] = 0
      if (weights) weight[second] = 0
    }
  }
  return { status: 'complete', edgeVisits }
}

/** Keeps the best pairs without holding all of them in memory. */
export function collectBest<Pair>(
  most: number,
  byRank: (a: Pair, b: Pair) => number
) {
  let pairs: Pair[] = []
  // The last pair that is still in the result once it is full.
  let last: Pair | undefined
  const keepBest = () => {
    pairs.sort(byRank)
    pairs = pairs.slice(0, most)
    if (pairs.length === most) last = pairs[most - 1]
  }
  return {
    fits: (pair: Pair) => last === undefined || byRank(pair, last) <= 0,
    add(pair: Pair) {
      pairs.push(pair)
      if (pairs.length >= 2 * most + 1000) keepBest()
    },
    best(): readonly Pair[] {
      keepBest()
      return pairs
    }
  }
}
