import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { changedPlaces } from '../packages/engine/src/group-index.js'

const store = () =>
  createGraphStore({
    nodes: Array.from({ length: 5 }, (_, index) => ({
      id: `n${index}`,
      position: { x: index, y: 0 }
    })),
    edges: [
      { id: 'a', source: 'n0', target: 'n1' },
      { id: 'b', source: 'n1', target: 'n2' }
    ]
  })

describe('places of replaced items between two lists', () => {
  it('knows what changed between one list and the next', () => {
    const graph = store()
    const first = graph.getNodes()
    // The first list that readers get after loading has no one before it.
    expect(changedPlaces(first, first)).toBeUndefined()
    graph.updateNodePosition('n3', { x: 9, y: 9 })
    const second = graph.getNodes()
    expect(changedPlaces(first, second)).toEqual([3])
    graph.updateNodePosition('n1', { x: 9, y: 9 })
    graph.updateNodePosition('n1', { x: 8, y: 9 })
    const third = graph.getNodes()
    expect(changedPlaces(second, third)).toEqual([1])
    // Two steps apart, in the wrong order, or not from this graph.
    expect(changedPlaces(first, third)).toBeUndefined()
    expect(changedPlaces(third, second)).toBeUndefined()
    expect(changedPlaces([...second], third)).toBeUndefined()
    expect(changedPlaces(store().getNodes(), third)).toBeUndefined()
  })

  it('claims nothing after items came, went or all moved', () => {
    const graph = store()
    let before = graph.getNodes()
    const changed = () => {
      const after = graph.getNodes()
      const places = changedPlaces(before, after)
      before = after
      return places
    }
    graph.updateNodePosition('n0', { x: 1, y: 1 })
    graph.addNode({ id: 'new' })
    expect(changed()).toBeUndefined()
    graph.removeNode('n2')
    graph.updateNodePosition('n4', { x: 1, y: 1 })
    expect(changed()).toBeUndefined()
    graph.updateNodePosition('n4', { x: 2, y: 1 })
    expect(changed()).toEqual([3])

    const large = createGraphStore({
      nodes: Array.from({ length: 3_000 }, (_, id) => ({
        id,
        position: { x: 0, y: 0 }
      }))
    })
    const all = large.getNodes()
    large.updateNodePositions(
      all.map(({ id }) => ({ id, position: { x: 1, y: 1 } }))
    )
    expect(changedPlaces(all, large.getNodes())).toBeUndefined()
  })
})
