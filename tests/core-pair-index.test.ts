import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  reconcileGraph,
  snapshotToRawGraph,
  type GraphId,
  type GraphStore
} from '@graphspotlight/core'

function expectPairsMatchEdgeScan(
  store: GraphStore,
  ids: readonly GraphId[],
  stage: string
): void {
  const edges = store.getEdges()

  for (const source of ids) {
    for (const target of ids) {
      const forward = edges.filter(
        (edge) =>
          String(edge.source) === String(source) &&
          String(edge.target) === String(target)
      )
      const eitherDirection = edges.filter(
        (edge) =>
          (String(edge.source) === String(source) &&
            String(edge.target) === String(target)) ||
          (String(edge.source) === String(target) &&
            String(edge.target) === String(source))
      )
      const pair = JSON.stringify([source, target])
      expect(
        store.getEdgesBetween(source, target),
        `${stage}: ${pair}`
      ).toEqual(forward)
      expect(
        store.getEdgesBetween(source, target, { directed: false }),
        `${stage}: ${pair} in either direction`
      ).toEqual(eitherDirection)
    }
  }
}

describe('GraphStore pair index', () => {
  it.each(['->', '<->'])(
    'keeps pairs with %s in node IDs distinct',
    (separator) => {
      const left = `a${separator}b`
      const right = `b${separator}c`
      const escaped = '"\\\n\u0000'
      const nodes = ['a', left, right, 'c', 7, '', escaped].map((id) => ({
        id
      }))
      const queryIds = [...nodes.map((node) => node.id), '7']
      const first = { id: 'first', source: left, target: 'c' }
      const second = { id: 'second', source: 'a', target: right }

      const store = createGraphStore({
        nodes,
        edges: [first, second, { source: '7', target: 7 }]
      })
      expectPairsMatchEdgeScan(store, queryIds, 'load')
      expect(snapshotToRawGraph(store.snapshot()).edges?.at(-1)).toMatchObject({
        id: '__edge:7->7:2',
        source: '7',
        target: 7
      })

      store.removeEdge(first.id)
      expectPairsMatchEdgeScan(store, queryIds, 'remove')

      store.addEdge(first)
      store.addEdge({ ...first, id: 'parallel', directed: false })
      expectPairsMatchEdgeScan(store, queryIds, 'add parallel')

      store.applyBatch([
        {
          type: 'update-edge-endpoints',
          id: 'parallel',
          source: right,
          target: 'a'
        }
      ])
      expectPairsMatchEdgeScan(store, queryIds, 'rewire')

      store.applyBatch([
        { type: 'remove-edge', id: second.id },
        { type: 'add-edge', edge: { id: 'loop', source: left, target: left } },
        { type: 'add-edge', edge: { id: 'reverse', source: 'c', target: left } }
      ])
      expectPairsMatchEdgeScan(store, queryIds, 'batch')

      reconcileGraph(store, {
        nodes,
        edges: [second, { ...first, source: '', target: escaped }]
      })
      expectPairsMatchEdgeScan(store, queryIds, 'reconcile')
    }
  )
})
