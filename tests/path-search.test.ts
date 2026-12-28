import { describe, expect, it } from 'vitest'

import { searchPaths } from '../packages/engine/src/path-search.js'

function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}
interface Edge {
  readonly key: string
  readonly sourceKey: string
  readonly targetKey: string
  readonly directed: boolean
  readonly cost: number
}
function randomGraph(random: () => number, nodeCount: number, edges: number) {
  const pick = () => `n${Math.floor(random() * nodeCount)}`
  return {
    nodes: Array.from({ length: nodeCount }, (_, index) => ({
      key: `n${index}`
    })),
    edges: Array.from({ length: edges }, (_, index): Edge => ({
      key: `e${index}`,
      sourceKey: pick(),
      targetKey: pick(),
      directed: random() < 0.6,
      cost: Math.floor(random() * 4)
    }))
  }
}

describe('path search', () => {
  it('finds every path in 400 random graphs, the best first', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const random = createRandom(seed)
      const { nodes, edges } = randomGraph(
        random,
        3 + Math.floor(random() * 5),
        Math.floor(random() * 14)
      )
      const direction = (['in', 'out', 'both'] as const)[seed % 3]!
      const maxSteps = [1, 2, 3, Infinity][seed % 4]!
      const weight = seed % 2 ? ({ cost }: Edge) => cost : () => 1
      /** The least weight of a step, or infinity without an edge. */
      const stepWeight = (from: string, to: string) =>
        Math.min(
          Infinity,
          ...edges
            .filter(
              ({ sourceKey, targetKey, directed }) =>
                (sourceKey === from &&
                  targetKey === to &&
                  (direction !== 'in' || !directed)) ||
                (targetKey === from &&
                  sourceKey === to &&
                  (direction !== 'out' || !directed))
            )
            .map(weight)
        )
      const expected = new Map<string, number>()
      const walk = (path: readonly string[], sum: number): void => {
        const last = path.at(-1)!
        if (last === 'n1') return void expected.set(path.join(), sum)
        if (path.length > maxSteps) return
        for (const { key } of nodes) {
          const next = stepWeight(last, key)
          if (!path.includes(key) && next < Infinity)
            walk([...path, key], sum + next)
        }
      }
      walk(['n0'], 0)
      const { paths } = searchPaths({
        nodes,
        edges,
        starts: ['n0'],
        ends: ['n1'],
        direction,
        weight,
        maxSteps,
        maxPaths: 1000
      } as never)
      expect(paths.map(({ nodeKeys }) => nodeKeys.join()).sort()).toEqual(
        [...expected.keys()].sort()
      )
      expect(paths.map(({ weight }) => weight)).toEqual(
        [...expected.values()].sort((a, b) => a - b)
      )
    }
  })
})
