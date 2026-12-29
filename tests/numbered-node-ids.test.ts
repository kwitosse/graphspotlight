import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphId,
  type RawGraph
} from '@graphspotlight/core'

/** Loads a ring of these nodes and returns the places of all edge ends. */
function ring(ids: readonly GraphId[], ends: readonly GraphId[] = ids) {
  const graph: RawGraph = {
    nodes: ids.map((id) => ({ id })),
    edges: ends.map((source, index) => ({
      source,
      target: ends[(index + 1) % ends.length]
    }))
  }
  const store = createGraphStore(graph)
  const { nodes, edges } = store.snapshot()
  const places = new Map(nodes.map((node) => [node.key, node.index]))
  for (const id of ids) expect(store.getNode(id)?.id).toBe(id)
  return edges.map((edge) => [
    places.get(edge.sourceKey),
    places.get(edge.targetKey)
  ])
}

const codesOf = (graph: RawGraph) => {
  try {
    createGraphStore(graph)
  } catch (error) {
    return (error as GraphError).issues.map(({ code }) => code)
  }
  return []
}

describe('nodes whose ids are numbered', () => {
  it.each<[string, GraphId[]]>([
    ['counting up', ['n1', 'n2', 'n3', 'n10', 'n11']],
    ['in any order', ['n11', 'n2', 'n10', 'n1', 'n3']],
    ['as numbers', [7, 5, 6]],
    ['as numbers and texts', [7, '5', 6]],
    ['with a sign or fraction', [-1, 1, 1.5]],
    ['with leading zeros', ['n1', 'n01', 'n001']],
    ['far apart', ['n1', 'n900000000', 'n12345678901234567890']],
    ['with different texts', ['a1', 'b1', 'c1']],
    ['without a number', ['n', 'n1', 'n2']],
    ['with a number in the text', ['v2-1', 'v2-2', 'v2-3']],
    ['with a line break', ['a\n1', 'a\n2']]
  ])('finds them %s', (_, ids) => {
    expect(ring(ids)).toEqual(
      ids.map((_, index) => [index, (index + 1) % ids.length])
    )
  })

  it('finds numbers by their text and the other way round', () => {
    expect(ring([1, 2, 3], ['1', '3'])).toEqual([
      [0, 2],
      [2, 0]
    ])
    expect(ring(['1', '2', '3'], [3, 2])).toEqual([
      [2, 1],
      [1, 2]
    ])
  })

  it('reports missing and repeated nodes', () => {
    const nodes = [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }]
    for (const source of ['n0', 'n4', 'n02', 'n', 'm1', 'n1 ', 2, 'n-1'])
      expect(codesOf({ nodes, edges: [{ source, target: 'n1' }] })).toEqual([
        'MISSING_EDGE_SOURCE'
      ])
    expect(codesOf({ nodes: [...nodes, { id: 'n2' }], edges: [] })).toEqual([
      'DUPLICATE_NODE_ID'
    ])
    expect(codesOf({ nodes: [{ id: 0 }, { id: -0 }], edges: [] })).toEqual([
      'DUPLICATE_NODE_ID'
    ])
  })

  it('still finds nodes after changes', () => {
    const store = createGraphStore({
      nodes: Array.from({ length: 50 }, (_, index) => ({ id: `n${index}` })),
      edges: []
    })
    store.removeNode('n7')
    store.addNode({ id: 'late' })
    store.addNode({ id: 'n7', label: 'back' })
    expect(store.getNode('n7')?.label).toBe('back')
    expect(store.getNode('n49')?.index).toBe(48)
    expect(store.getNode('late')?.index).toBe(49)
    expect(store.getNode('n50')).toBeUndefined()
  })
})

it('reads a very long id once', () => {
  const start = performance.now()
  createGraphStore({ nodes: [{ id: `${'1'.repeat(400_000)}x` }], edges: [] })
  expect(performance.now() - start).toBeLessThan(1000)
})
