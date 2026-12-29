import { describe, expect, it } from 'vitest'
import { createGraphStore, type GraphId } from '@graphspotlight/core'

const nodes = [{ id: 'a' }, { id: 'b' }, { id: 3 }]
const edge = (id: GraphId | undefined) => ({
  ...(id === undefined ? {} : { id }),
  source: 'a',
  target: 'b'
})
const load = (ids: readonly (GraphId | undefined)[]) =>
  createGraphStore({ nodes, edges: ids.map(edge) })

const lists: Record<string, readonly (GraphId | undefined)[]> = {
  'ids that count up': Array.from({ length: 1_200 }, (_, index) => `e${index}`),
  'numbers that count up': Array.from({ length: 120 }, (_, index) => index),
  'numbers and texts': [1, '2', 10, '11', 'e1'],
  'ids in any order': ['x', 'b', 'e10', 'e9', 7],
  'an id that is missing': ['e1', undefined, 'e3'],
  'ids that are not in the order of their text': ['e9', 'e10', 'e11', 'f1']
}

describe('edges with ids that count up', () => {
  for (const [name, ids] of Object.entries(lists))
    it(`finds edges with ${name}, also after changes`, () => {
      const store = load(ids)
      const check = () => {
        const edges = store.getEdges()
        edges.forEach((item, index) => {
          expect(item.index).toBe(index)
          expect(store.getEdge(item.id)).toBe(item)
        })
        for (const id of ['', 'e', 'e00', 'e99999', 'zzzz', -1, 1.5])
          expect(store.getEdge(id)).toBeUndefined()
        return edges.length
      }
      expect(check()).toBe(ids.length)
      const first = store.getEdges()[0].id
      store.updateEdgeData(first, 'new' as never)
      expect(store.getEdge(first)?.data).toBe('new')
      store.addEdge(edge('last-of-all'))
      store.addEdge(edge('aa'))
      expect(check()).toBe(ids.length + 2)
      expect(() => store.addEdge(edge(first))).toThrow(/already|exist|dupl/i)
      store.removeEdge(store.getEdges()[1].id)
      expect(check()).toBe(ids.length + 1)
      store.removeNode('b')
      expect(check()).toBe(0)
    })

  it('still reports an id that is there twice', () => {
    for (const ids of [
      ['e1', 'e1'],
      ['e1', 'e2', 'e1'],
      [1, '1'],
      ['e1', 'e2', 'e2', 'e3']
    ])
      expect(() => load(ids)).toThrow(/duplicates existing edge id/)
    expect(() => load(['e1', 'edge:a->b:1', undefined])).not.toThrow()
  })

  it('keeps the type of the ids that edges point to', () => {
    const store = createGraphStore({
      nodes,
      edges: [{ id: 'e1', source: '3', target: 3 }]
    })
    expect(store.getEdge('e1')).toMatchObject({
      source: '3',
      target: 3,
      sourceKey: '3',
      targetKey: '3'
    })
  })
})
