import { describe, expect, it } from 'vitest'

import { createGraphStore } from '@graphora/core'
import {
  createDirectedPathHighlight,
  createDirectNeighborhoodHighlight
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
})
