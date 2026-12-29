import { describe, expect, it } from 'vitest'

import {
  breadthFirstTraversal,
  pageRank,
  shortestPath
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

function createChain() {
  return createGraphStore({
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' }
    ]
  })
}

describe('repeated analysis of one graph', () => {
  it('sees changes in a new snapshot and keeps the old one', () => {
    const store = createChain()
    const before = store.snapshot()
    expect(shortestPath(before, 'a', 'c')).toEqual(['a', 'b', 'c'])

    store.addEdge({ id: 'ac', source: 'a', target: 'c' })
    expect(shortestPath(store.snapshot(), 'a', 'c')).toEqual(['a', 'c'])
    store.removeNode('b')
    expect(breadthFirstTraversal(store.snapshot(), 'a')).toEqual(['a', 'c'])
    expect(shortestPath(before, 'a', 'c')).toEqual(['a', 'b', 'c'])
  })

  it('sees changes in lists that are not frozen', () => {
    const snapshot = createChain().snapshot()
    const edges = [...snapshot.edges]
    const graph = { ...snapshot, edges }
    expect(shortestPath(graph, 'a', 'c')).toEqual(['a', 'b', 'c'])
    edges.pop()
    expect(shortestPath(graph, 'a', 'c')).toBeNull()
  })

  it('answers the same for a copy that was sent to a worker', () => {
    const snapshot = createChain().snapshot()
    expect(pageRank(structuredClone(snapshot))).toEqual(pageRank(snapshot))
  })
})

describe('shortestPath', () => {
  it('is as short as a search from one end in random graphs', () => {
    let state = 1
    const random = (limit: number) =>
      Math.floor(((state = (state * 48271) % 2147483647) / 2147483647) * limit)
    for (let round = 0; round < 60; round += 1) {
      const size = 2 + random(30)
      const graph = createGraphStore({
        nodes: Array.from({ length: size }, (_, id) => ({ id })),
        edges: Array.from({ length: random(2 * size) }, (_, id) => ({
          id,
          source: random(size),
          target: random(size),
          directed: random(4) > 0
        }))
      }).snapshot()
      for (const direction of ['out', 'in', 'both'] as const) {
        const next = (node: unknown) =>
          graph.edges.flatMap(({ source, target, directed }) => [
            ...(source === node && (direction !== 'in' || !directed)
              ? [target]
              : []),
            ...(target === node && (direction !== 'out' || !directed)
              ? [source]
              : [])
          ])
        const source = random(size)
        const steps = new Map<unknown, number>([[source, 0]])
        for (const [node, count] of steps)
          for (const neighbor of next(node))
            if (!steps.has(neighbor)) steps.set(neighbor, count + 1)
        for (let target = 0; target < size; target += 1) {
          const path = shortestPath(graph, source, target, { direction })
          expect(path && path.length - 1).toBe(steps.get(target) ?? null)
          if (path === null) continue
          expect([path[0], path.at(-1)]).toEqual([source, target])
          for (let i = 1; i < path.length; i += 1)
            expect(next(path[i - 1])).toContain(path[i])
        }
      }
    }
  })
})
