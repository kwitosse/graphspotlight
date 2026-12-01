import { describe, expect, it } from 'vitest'

import {
  DEFAULT_HOVER_STATE,
  DEFAULT_SELECTION_STATE,
  clearSelection,
  createHoverState,
  createSelectionState,
  deselectItem,
  replaceSelection,
  selectItem,
  selectionToInteractionRenderState,
  toggleSelection
} from '@graphspotlight/interactions'

describe('selection interactions', () => {
  it('creates immutable empty and seeded selection state', () => {
    expect(createSelectionState()).toBe(DEFAULT_SELECTION_STATE)
    expect(Object.isFrozen(DEFAULT_SELECTION_STATE)).toBe(true)
    expect(Object.isFrozen(DEFAULT_SELECTION_STATE.selectedNodeIds)).toBe(true)

    const selection = createSelectionState({
      selectedNodeIds: ['a', 'a', 'b'],
      selectedEdgeIds: ['ab', 'ab']
    })

    expect(selection).toEqual({
      selectedNodeIds: ['a', 'b'],
      selectedEdgeIds: ['ab']
    })
    expect(Object.isFrozen(selection.selectedNodeIds)).toBe(true)
    expect(Object.isFrozen(selection.selectedEdgeIds)).toBe(true)
  })

  it('selects and deselects node and edge items idempotently', () => {
    const empty = createSelectionState()
    const nodeUpdate = selectItem(empty, { type: 'node', nodeId: 'a' })
    const edgeUpdate = selectItem(nodeUpdate.state, {
      type: 'edge',
      edgeId: 'ab'
    })

    expect(nodeUpdate).toMatchObject({
      previousState: empty,
      state: { selectedNodeIds: ['a'], selectedEdgeIds: [] },
      changed: true
    })
    expect(selectItem(nodeUpdate.state, { type: 'node', nodeId: 'a' })).toEqual(
      {
        previousState: nodeUpdate.state,
        state: nodeUpdate.state,
        changed: false
      }
    )
    expect(edgeUpdate.state).toEqual({
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ab']
    })

    const deselectedNode = deselectItem(edgeUpdate.state, {
      type: 'node',
      nodeId: 'a'
    })

    expect(deselectedNode).toMatchObject({
      state: { selectedNodeIds: [], selectedEdgeIds: ['ab'] },
      changed: true
    })
    expect(
      deselectItem(deselectedNode.state, { type: 'node', nodeId: 'missing' })
        .changed
    ).toBe(false)
  })

  it('toggles and replaces selection while preserving deterministic order', () => {
    const first = toggleSelection(createSelectionState(), {
      type: 'node',
      nodeId: 'a'
    }).state
    const second = toggleSelection(first, { type: 'node', nodeId: 'b' }).state
    const third = toggleSelection(second, { type: 'node', nodeId: 'a' }).state

    expect(first.selectedNodeIds).toEqual(['a'])
    expect(second.selectedNodeIds).toEqual(['a', 'b'])
    expect(third.selectedNodeIds).toEqual(['b'])

    const replaced = replaceSelection(third, {
      selectedNodeIds: ['c', 'c', 'a'],
      selectedEdgeIds: ['ca']
    })

    expect(replaced).toMatchObject({
      state: { selectedNodeIds: ['c', 'a'], selectedEdgeIds: ['ca'] },
      changed: true
    })
    expect(replaceSelection(replaced.state, replaced.state).changed).toBe(false)
  })

  it('clears selection and keeps hover state separate', () => {
    const hover = createHoverState({ type: 'node', nodeId: 'hovered' })
    const selection = createSelectionState({
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ab']
    })
    const cleared = clearSelection(selection)

    expect(cleared).toMatchObject({
      previousState: selection,
      state: DEFAULT_SELECTION_STATE,
      changed: true
    })
    expect(clearSelection(DEFAULT_SELECTION_STATE).changed).toBe(false)
    expect(hover).toEqual({ hoveredNodeId: 'hovered', hoveredEdgeId: null })
    expect(DEFAULT_HOVER_STATE).toEqual({
      hoveredNodeId: null,
      hoveredEdgeId: null
    })
    expect(Object.keys(cleared.state)).toEqual([
      'selectedNodeIds',
      'selectedEdgeIds'
    ])
  })

  it('maps selection into renderer interaction state without changing hover', () => {
    const selection = createSelectionState({
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ab']
    })
    const interaction = selectionToInteractionRenderState(selection, {
      hoveredNodeId: 'hovered',
      hoveredEdgeId: null,
      selectedNodeIds: [],
      selectedEdgeIds: [],
      focusedNodeId: null,
      focusedEdgeId: null,
      draggingNodeId: null,
      highlightedNodeIds: [],
      highlightedEdgeIds: []
    })

    expect(interaction).toMatchObject({
      hoveredNodeId: 'hovered',
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ab']
    })
    expect(Object.isFrozen(interaction)).toBe(true)
  })
})
