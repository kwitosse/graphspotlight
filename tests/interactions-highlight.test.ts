import { describe, expect, it } from 'vitest'

import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  clearHighlight,
  createHighlightState,
  highlightNeighborhood,
  highlightToInteractionRenderState,
  replaceHighlight
} from '@graphspotlight/interactions'
import { mergeInteractionRenderState } from '@graphspotlight/renderer'

const graph = createGraphStore({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
  edges: [
    { id: 'a-b', source: 'a', target: 'b', directed: true },
    { id: 'c-a', source: 'c', target: 'a', directed: true },
    { id: 'a-d', source: 'a', target: 'd', directed: false }
  ]
}).snapshot()

describe('highlight interactions', () => {
  it('creates, replaces, and clears immutable explicit highlight state', () => {
    const initial = createHighlightState({
      highlightedNodeIds: ['a', 'a', 'b'],
      highlightedEdgeIds: ['a-b'],
      source: 'programmatic'
    })
    const replaced = replaceHighlight(initial, {
      highlightedNodeIds: ['c'],
      source: 'focus'
    })

    expect(initial).toEqual({
      highlightedNodeIds: ['a', 'b'],
      highlightedEdgeIds: ['a-b'],
      source: 'programmatic'
    })
    expect(Object.isFrozen(initial)).toBe(true)
    expect(Object.isFrozen(initial.highlightedNodeIds)).toBe(true)
    expect(replaced.highlightedNodeIds).toEqual(['c'])
    expect(clearHighlight(replaced)).toEqual({
      highlightedNodeIds: [],
      highlightedEdgeIds: [],
      source: null
    })
  })

  it('computes bounded directed and direct neighborhoods', () => {
    expect(
      highlightNeighborhood(graph, { nodeId: 'a', mode: 'outbound' })
    ).toMatchObject({
      highlightedNodeIds: ['a', 'b', 'd'],
      highlightedEdgeIds: ['a-b', 'a-d']
    })
    expect(
      highlightNeighborhood(graph, { nodeId: 'a', mode: 'inbound' })
    ).toMatchObject({
      highlightedNodeIds: ['a', 'c', 'd'],
      highlightedEdgeIds: ['c-a', 'a-d']
    })
    expect(
      highlightNeighborhood(graph, { nodeId: 'a', mode: 'direct' })
    ).toMatchObject({
      highlightedNodeIds: ['a', 'b', 'c', 'd'],
      highlightedEdgeIds: ['a-b', 'c-a', 'a-d']
    })
  })

  it('updates highlights without overwriting other interaction state', () => {
    const interaction = mergeInteractionRenderState({
      hoveredNodeId: 'hovered',
      focusedEdgeId: 'focused',
      selectedNodeIds: ['selected'],
      draggingNodeId: 'dragged'
    })
    const composed = highlightToInteractionRenderState(
      createHighlightState({ highlightedNodeIds: ['path'] }),
      interaction
    )

    expect(composed).toMatchObject({
      hoveredNodeId: 'hovered',
      focusedEdgeId: 'focused',
      selectedNodeIds: ['selected'],
      draggingNodeId: 'dragged',
      highlightedNodeIds: ['path']
    })
  })

  it('resolves mixed raw endpoint representations through canonical keys', () => {
    const mixed = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ id: 'edge', source: '1', target: '2', directed: true }]
    }).snapshot()

    expect(highlightNeighborhood(mixed, { nodeId: '1' })).toMatchObject({
      highlightedNodeIds: [1, 2],
      highlightedEdgeIds: ['edge']
    })
  })

  it('preserves ordered neighborhood semantics for duplicate keys and dense edge cases', () => {
    const base = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 'missing-shadow' }],
      edges: [
        { id: 'loop', source: 1, target: 1, directed: true },
        { id: 'out', source: '1', target: 2, directed: true },
        { id: 'parallel', source: 1, target: '2', directed: true },
        { id: 'in', source: 3, target: 1, directed: true },
        { id: 'undirected-in', source: 3, target: '1', directed: false },
        { id: 'missing', source: 1, target: 'missing-shadow', directed: true }
      ]
    }).snapshot()
    const duplicateFirst = {
      ...base.nodes[0],
      id: 'first-id',
      key: '1'
    }
    const duplicateLater = {
      ...base.nodes[0],
      id: 'later-id',
      key: '1'
    }
    const snapshot: GraphSnapshot = {
      ...base,
      nodes: [duplicateFirst, duplicateLater, base.nodes[1], base.nodes[2]],
      edges: base.edges
    }

    expect(
      highlightNeighborhood(snapshot, { nodeId: 1, mode: 'outbound' })
    ).toMatchObject({
      highlightedNodeIds: ['first-id', 2, 3],
      highlightedEdgeIds: [
        'loop',
        'out',
        'parallel',
        'undirected-in',
        'missing'
      ]
    })
    expect(
      highlightNeighborhood(snapshot, { nodeId: '1', mode: 'inbound' })
    ).toMatchObject({
      highlightedNodeIds: ['first-id', 3],
      highlightedEdgeIds: ['loop', 'in', 'undirected-in']
    })
    expect(
      highlightNeighborhood(snapshot, { nodeId: '1', mode: 'all' })
    ).toMatchObject({
      highlightedNodeIds: ['first-id', 2, 3],
      highlightedEdgeIds: [
        'loop',
        'out',
        'parallel',
        'in',
        'undirected-in',
        'missing'
      ]
    })
  })

  it('returns an empty highlight for an absent target', () => {
    expect(
      highlightNeighborhood(graph, { nodeId: 'absent', source: 'focus' })
    ).toEqual({
      highlightedNodeIds: [],
      highlightedEdgeIds: [],
      source: 'focus'
    })
  })
})
