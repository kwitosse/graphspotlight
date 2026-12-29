import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  GraphError,
  prepareGraph,
  type RawGraphInput
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'

const createGraph = (count: number) => ({
  nodes: Array.from({ length: count }, (_, index) => ({
    id: `n${index}`,
    label: `Node ${index}`
  })),
  edges: Array.from({ length: count * 2 }, (_, index) => ({
    id: `e${index}`,
    source: `n${index % count}`,
    target: `n${(index * 7 + 1) % count}`
  }))
})

const read = (graph: RawGraphInput) => {
  const { nodes, edges } = createGraphStore(graph).snapshot()
  return { nodes, edges }
}

describe('prepareGraph', () => {
  it('leads to the same graph as loading it in one go', async () => {
    const graph = createGraph(3000)
    const expected = read(graph)
    expect(await prepareGraph(graph)).toBe(graph)
    expect(read(graph)).toEqual(expected)
  })

  it('lets the page do something else in between', async () => {
    let done = false
    const work = prepareGraph(createGraph(100_000)).then(() => (done = true))
    await new Promise((resolve) => setTimeout(resolve))
    expect(done).toBe(false)
    await work
    expect(done).toBe(true)
  })

  it('reads a graph again that changed after it was prepared', async () => {
    const graph = createGraph(10)
    await prepareGraph(graph)
    graph.nodes[3].label = 'New name'
    graph.edges.pop()
    const store = createGraphStore(graph)
    expect(store.getNode('n3')?.label).toBe('New name')
    expect(store.snapshot().edges).toHaveLength(19)
  })

  it('never shares one result between two graphs', async () => {
    const graph = createGraph(10)
    await prepareGraph(graph)
    const [first, second] = [createGraphStore(graph), createGraphStore(graph)]
    first.removeNode('n1')
    first.addNode({ id: 'new' })
    expect(second.getNode('n1')).toBeDefined()
    expect(second.getNode('new')).toBeUndefined()
  })

  it('works for edges without ids and for ids in any order', async () => {
    const graph = {
      nodes: [{ id: 2 }, { id: '1' }, { id: 'a' }],
      edges: [
        { source: 2, target: '1' },
        { id: 'z', source: 1, target: 'a' },
        { id: 'b', source: 'a', target: '2' }
      ]
    }
    const expected = read(graph)
    await prepareGraph(graph)
    const store = createGraphStore(graph)
    expect(store.snapshot().edges).toEqual(expected.edges)
    expect(store.getEdge('b')?.source).toBe('a')
    store.addEdge({ source: 2, target: '1' })
    expect(new Set(store.snapshot().edges.map(({ key }) => key)).size).toBe(4)
  })

  it('rejects an invalid graph with the reasons', async () => {
    const graph = {
      nodes: [{ id: 'a' }],
      edges: [{ id: 'e', source: 'a', target: 'missing' }]
    }
    const error: unknown = await prepareGraph(graph).catch(
      (reason: unknown) => reason
    )
    expect(error).toBeInstanceOf(GraphError)
    expect((error as GraphError).issues[0]?.code).toBe('MISSING_EDGE_TARGET')
  })

  it('draws merged edges between closed groups with their source edges', async () => {
    const graph = createGraph(40)
    const groups = [0, 1, 2, 3].map((group) => ({
      id: `g${group}`,
      nodeIds: graph.nodes
        .filter((_, index) => index % 4 === group)
        .map(({ id }) => id)
    }))
    const open = () => {
      const engine = createGraphEngine({
        graph,
        viewGroups: { groups, collapsedGroupIds: ['g0', 'g2'] }
      })
      const view = engine.viewSnapshot()
      engine.destroy()
      return { nodes: view.nodes, edges: view.edges, from: view.provenance }
    }
    const expected = open()
    await prepareGraph(graph)
    expect(open()).toEqual(expected)
  })
})
