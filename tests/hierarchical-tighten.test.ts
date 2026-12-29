/**
 * `tighten` against the network simplex of the ranks, which solves the same
 * task much slower: edges as short as possible with a least distance.
 */
import type { graphlib } from '@dagrejs/dagre'
import { describe, expect, it } from 'vitest'

import { rankNodes } from '../packages/layouts/src/hierarchical-ranks.js'
import { runAtOnce } from '../packages/layouts/src/slices.js'
import {
  tighten,
  type TightenInput
} from '../packages/layouts/src/hierarchical-tighten.js'

function createRandom(seed: number): (limit: number) => number {
  let state = seed
  return (limit) => {
    state = (state * 48271) % 2147483647
    return state % limit
  }
}

function createInput(seed: number, sizes?: readonly number[]) {
  const random = createRandom(seed)
  const rows =
    sizes ?? Array.from({ length: 2 + random(7) }, () => 1 + random(8))
  const starts = rows.map((_, at) =>
    rows.slice(0, at).reduce((sum, size) => sum + size, 0)
  )
  const count = rows.reduce((sum, size) => sum + size, 0)
  const x = new Float64Array(count)
  const gaps: TightenInput['gaps'][number][] = []
  rows.forEach((size, row) => {
    for (let at = 0; at < size; at += 1) {
      const node = starts[row]! + at
      if (at === 0) {
        x[node] = random(200)
        continue
      }
      const distance = 10 + random(60)
      gaps.push({ left: node - 1, right: node, distance })
      // Often without any room, as after the first placement.
      x[node] = x[node - 1]! + distance + (random(2) === 0 ? 0 : random(80))
    }
  })
  const links: TightenInput['links'][number][] = []
  rows.forEach((size, row) => {
    if (row === 0) return
    for (let at = 0; at < size; at += 1)
      for (let edge = 0; edge < 1 + random(3); edge += 1)
        links.push({
          a: starts[row - 1]! + random(rows[row - 1]!),
          b: starts[row]! + at,
          weight: [1, 2, 8][random(3)]!
        })
  })
  return { count, links, gaps, x }
}

function lengthOf({ links }: TightenInput, x: ArrayLike<number>): number {
  return links.reduce(
    (sum, { a, b, weight }) => sum + weight * Math.abs(x[a]! - x[b]!),
    0
  )
}

/** Every link is a node with an edge to both ends, which measure the length. */
function shortest(input: TightenInput): number {
  const nodes = new Map<string, { rank: number }>()
  for (let node = 0; node < input.count; node += 1)
    nodes.set(String(node), { rank: 0 })
  const edges: { v: string; w: string; weight: number; minlen: number }[] = []
  input.links.forEach(({ a, b, weight }, index) => {
    const v = `link${String(index)}`
    nodes.set(v, { rank: 0 })
    for (const w of [String(a), String(b)])
      edges.push({ v, w, weight, minlen: 0 })
  })
  for (const { left, right, distance } of input.gaps)
    edges.push({
      v: String(left),
      w: String(right),
      weight: 0,
      minlen: distance
    })
  rankNodes({
    graph: () => ({}),
    nodes: () => [...nodes.keys()],
    node: (key: string) => nodes.get(key),
    edges: () => edges,
    edge: (edge: unknown) => edge
  } as unknown as graphlib.Graph)
  return lengthOf(
    input,
    Array.from(
      { length: input.count },
      (_, node) => nodes.get(String(node))!.rank
    )
  )
}

describe('tighten', () => {
  it('finds the shortest edges and keeps all distances', () => {
    let compared = 0
    for (let seed = 1; seed <= 400; seed += 1) {
      const { x, ...input } = createInput(seed)
      const before = lengthOf(input, x)
      runAtOnce(tighten(input, x))
      for (const { left, right, distance } of input.gaps)
        expect(x[right]! - x[left]!).toBeGreaterThan(distance - 1e-6)
      let best: number
      try {
        best = shortest(input)
      } catch {
        // The other method needs a connected graph.
        expect(lengthOf(input, x)).toBeLessThanOrEqual(before)
        continue
      }
      compared += 1
      expect(lengthOf(input, x), `seed ${String(seed)}`).toBeCloseTo(best, 5)
    }
    expect(compared).toBeGreaterThan(300)
  })

  it('finds them in a wide picture too, where large parts wait', () => {
    const { x, ...input } = createInput(7, [3000, 3000])
    runAtOnce(tighten(input, x))
    for (const { left, right, distance } of input.gaps)
      expect(x[right]! - x[left]!).toBeGreaterThan(distance - 1e-6)
    const length = lengthOf(input, x)
    expect(length / shortest(input)).toBeLessThan(1.001)
  })
})
