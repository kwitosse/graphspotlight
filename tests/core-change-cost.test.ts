import { describe, expect, it } from 'vitest'

import { createGraphStore, type GraphStore } from '@graphspotlight/core'

function createStore(nodeCount: number): GraphStore {
  const store = createGraphStore({
    nodes: Array.from({ length: nodeCount }, (_, index) => ({
      id: index,
      position: { x: index % 100, y: Math.floor(index / 100) }
    })),
    edges: Array.from({ length: nodeCount * 2 }, (_, index) => ({
      id: `e${String(index)}`,
      source: index % nodeCount,
      target: (index * 7 + 1) % nodeCount
    }))
  })
  // Builds the edge lookups, so that the changes below have to maintain them.
  store.getIncidentEdges(0)
  return store
}

/** The fastest of several rounds, which leaves out pauses of the machine. */
function fastestRound(change: (step: number) => void): number {
  let fastest = Infinity
  for (let round = 0; round < 20; round += 1) {
    const start = performance.now()
    for (let step = 0; step < 20; step += 1) change(round * 20 + step)
    fastest = Math.min(fastest, performance.now() - start)
  }
  return fastest
}

const changes: Record<string, (store: GraphStore, step: number) => void> = {
  'moves a node': (store, step) =>
    store.updateNodePosition(500 + step, { x: 50.5, y: step / 1000 }),
  'changes an attribute': (store, step) =>
    store.updateNodeAttributes(500 + step, { step }),
  'adds a node': (store, step) => store.addNode({ id: `new${String(step)}` }),
  'adds an edge': (store, step) =>
    store.addEdge({ id: `new${String(step)}`, source: step, target: step + 1 }),
  'removes an edge': (store, step) => store.removeEdge(`e${String(step)}`),
  'removes a node': (store, step) => store.removeNode(500 + step)
}

describe('cost of one change', () => {
  // 100 times the graph used to cost about 100 times as much. The limit leaves
  // room for slower memory access in the large graph and for a busy machine.
  it.each(Object.entries(changes))(
    '%s without work that grows with the graph',
    (_name, change) => {
      const small = createStore(1_000)
      const large = createStore(100_000)
      const smallTime = fastestRound((step) => change(small, step))
      const largeTime = fastestRound((step) => change(large, step))
      expect(largeTime).toBeLessThan(Math.max(smallTime, 0.05) * 20)
    }
  )

  it('renumbers items once for all removals before a read', () => {
    const store = createStore(1_000)
    const before = store.getNodes()
    store.removeNode(3)
    store.removeNode(10)
    store.addNode({ id: 'last' })

    const nodes = store.getNodes()
    expect(nodes).toHaveLength(999)
    nodes.forEach((node, index) => expect(node.index).toBe(index))
    expect(store.getNode('last')).toBe(nodes[998])
    expect(store.getNodes()).toBe(nodes)
    expect(before).toHaveLength(1_000)
    expect(before[10]!.index).toBe(10)
  })
})
