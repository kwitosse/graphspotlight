import { describe, expect, it } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import {
  createConnectionHighlight,
  createDirectedPathHighlight,
  createDirectNeighborhoodHighlight,
  createSearchHighlight
} from '../examples/react/explorer/src/highlighting.js'

const source = createGraphStore({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'isolated' }],
  edges: [
    { id: 'a-b', source: 'a', target: 'b', directed: true },
    { id: 'b-c', source: 'b', target: 'c', directed: true }
  ]
}).snapshot()

describe('explorer highlighting', () => {
  it('maps a directed shortest path to explicit node and edge IDs', () => {
    expect(createDirectedPathHighlight(source, source, 'a', 'c')).toMatchObject(
      {
        status: 'path',
        nodeIds: ['a', 'b', 'c'],
        edgeIds: ['a-b', 'b-c'],
        highlight: {
          highlightedNodeIds: ['a', 'b', 'c'],
          highlightedEdgeIds: ['a-b', 'b-c']
        }
      }
    )
  })

  it('clears results for filtered endpoints and missing directed paths', () => {
    const filtered = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'a-b', source: 'a', target: 'b', directed: true }]
    }).snapshot()

    expect(
      createDirectedPathHighlight(source, filtered, 'a', 'c')
    ).toMatchObject({
      status: 'filtered',
      nodeIds: [],
      edgeIds: []
    })
    expect(createDirectedPathHighlight(source, source, 'c', 'a')).toMatchObject(
      { status: 'no-path', nodeIds: [], edgeIds: [] }
    )
  })

  it('returns a visible direct neighborhood with connecting edges', () => {
    expect(createDirectNeighborhoodHighlight(source, 'b')).toMatchObject({
      status: 'neighborhood',
      nodeIds: ['b', 'a', 'c'],
      edgeIds: ['a-b', 'b-c']
    })
  })

  it('highlights search matches and only the connections between them', () => {
    expect(createSearchHighlight(source, ['a', 'b'])).toMatchObject({
      highlightedNodeIds: ['a', 'b'],
      highlightedEdgeIds: ['a-b']
    })
    expect(createSearchHighlight(source, ['a', 'c'])).toMatchObject({
      highlightedNodeIds: ['a', 'c'],
      highlightedEdgeIds: []
    })
  })

  it('does not dim the graph when a search matches nothing or everything', () => {
    expect(createSearchHighlight(source, [])).toBeNull()
    expect(createSearchHighlight(source, ['missing'])).toBeNull()
    expect(
      createSearchHighlight(source, ['a', 'b', 'c', 'isolated'])
    ).toBeNull()
  })

  it('keeps a selected connection and both endpoints in context', () => {
    expect(createConnectionHighlight(source, 'b-c')).toMatchObject({
      highlightedNodeIds: ['b', 'c'],
      highlightedEdgeIds: ['b-c']
    })
    expect(createConnectionHighlight(source, 'missing')).toBeNull()
  })
})
