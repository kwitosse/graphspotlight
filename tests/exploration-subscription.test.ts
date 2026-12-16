import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphExploration } from '@graphspotlight/interactions'
import { subscribeExplorationChanges } from '../examples/vanilla/exploration/src/subscribe-exploration-changes.js'

it('avoids search on hover frames and refreshes the real exploration inputs', () => {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    renderer: {
      mount() {},
      unmount() {},
      destroy() {},
      resize() {},
      render() {},
      pick: () => null
    }
  })
  let hostTerm = 'old term'
  const nodeText = vi.fn(() => hostTerm)
  const edgeText = vi.fn(() => '')
  const exploration = createGraphExploration(engine, {
    nodeText,
    edgeText,
    subscribe: (refresh) => subscribeExplorationChanges(engine, refresh)
  })
  try {
    engine.setInteractionState({
      focusedNodeId: 'a',
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ab']
    })
    engine.render()
    expect(exploration.getState()).toMatchObject({
      focus: { type: 'node', nodeId: 'a' },
      selectedCount: 2
    })
    nodeText.mockClear()
    edgeText.mockClear()
    for (let frame = 0; frame < 100; frame++) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        hoveredNodeId: frame % 2 === 0 ? 'a' : 'b'
      })
      engine.render()
    }
    expect(nodeText).not.toHaveBeenCalled()
    expect(edgeText).not.toHaveBeenCalled()

    engine.setInteractionState({
      focusedEdgeId: 'ab',
      selectedEdgeIds: ['ab']
    })
    engine.render()
    expect(nodeText).toHaveBeenCalled()
    expect(edgeText).toHaveBeenCalled()
    expect(exploration.getState()).toMatchObject({
      focus: { type: 'edge', edgeId: 'ab' },
      selectedCount: 1
    })

    engine.setViewFilters([
      {
        id: 'hide-beta',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'b'
      }
    ])
    expect(exploration.getState()).toMatchObject({
      visibleCount: 1,
      hiddenCount: 2
    })
    engine.setViewFilters([])
    expect(exploration.getState().visibleCount).toBe(3)
    engine.store.addNode({ id: 'c', label: 'Gamma' })
    expect(exploration.getState().items).toContainEqual(
      expect.objectContaining({ label: 'Gamma' })
    )

    exploration.setQuery('new term')
    expect(exploration.getState().items).toHaveLength(0)
    hostTerm = 'new term'
    exploration.refresh()
    expect(exploration.getState().items).toHaveLength(3)
  } finally {
    exploration.destroy()
    engine.destroy()
  }
})
