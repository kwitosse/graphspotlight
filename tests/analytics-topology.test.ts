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
