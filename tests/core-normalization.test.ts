import { describe, expect, it } from 'vitest'

import {
  GraphError,
  createGraphStore,
  type GraphErrorCode,
  type RawGraph
} from '@graphspotlight/core'

function expectGraphError(
  callback: () => unknown,
  expectedCodes: readonly GraphErrorCode[]
): GraphError {
  try {
    callback()
  } catch (error) {
    expect(error).toBeInstanceOf(GraphError)

    const graphError = error as GraphError
    expect(graphError.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([...expectedCodes])
    )

    return graphError
  }

  throw new Error('Expected callback to throw GraphError.')
}

describe('raw graph normalization', () => {
  it('starts an empty store at version 0', () => {
    const store = createGraphStore()

    expect(store.getVersion()).toBe(0)
    expect(store.getNodes()).toEqual([])
    expect(store.getEdges()).toEqual([])
    expect(store.getBounds()).toBeNull()
  })

  it('loads an empty graph and increments version', () => {
    const store = createGraphStore({ nodes: [] })

    expect(store.getVersion()).toBe(1)
    expect(store.snapshot()).toEqual({
      version: 1,
      nodes: [],
      edges: [],
      bounds: null
    })
  })

  it('loads nodes without edges and defaults missing edges to an empty array', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a', label: 'Alpha' }]
    })

    expect(store.getNodes()).toHaveLength(1)
    expect(store.getEdges()).toEqual([])
    expect(store.getNode('a')).toMatchObject({
      id: 'a',
      key: 'a',
      label: 'Alpha',
      attributes: {},
      position: null,
      needsLayout: true,
      index: 0
    })
  })

  it('copies attributes that several items share', () => {
    const shared = { team: 'data' }
    const other = { team: 'web' }
    const store = createGraphStore({
      nodes: [
        { id: 'a', attributes: shared },
        { id: 'b', attributes: shared },
        { id: 'c' },
        { id: 'd', attributes: other }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b', attributes: other },
        { id: 'bc', source: 'b', target: 'c', attributes: shared }
      ]
    })
    shared.team = 'changed'
    other.team = 'changed'

    expect(store.getNodes().map(({ attributes }) => attributes.team)).toEqual([
      'data',
      'data',
      undefined,
      'web'
    ])
    expect(store.getEdges().map(({ attributes }) => attributes.team)).toEqual([
      'web',
      'data'
    ])
    expect(
      store.getNodes().every((node) => Object.isFrozen(node.attributes))
    ).toBe(true)
  })

  it('still names every item with the same invalid attributes', () => {
    const attributes = { when: () => 1 } as never
    const error = expectGraphError(
      () =>
        createGraphStore({
          nodes: [
            { id: 'a', attributes },
            { id: 'b', attributes }
          ]
        }),
      []
    )
    expect(error.issues.map(({ itemId }) => itemId)).toEqual(['a', 'b'])
  })

  it('preserves deterministic node and edge order', () => {
    const store = createGraphStore({
      nodes: [{ id: 'b' }, { id: 'a' }, { id: 'c' }],
      edges: [
        { id: 'ba', source: 'b', target: 'a' },
        { id: 'ac', source: 'a', target: 'c' }
      ]
    })

    expect(store.getNodes().map((node) => [node.id, node.index])).toEqual([
      ['b', 0],
      ['a', 1],
      ['c', 2]
    ])
    expect(store.getEdges().map((edge) => [edge.id, edge.index])).toEqual([
      ['ba', 0],
      ['ac', 1]
    ])
  })

  it('normalizes runtime edge records', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [
        {
          id: 'edge',
          source: 1,
          target: 2,
          label: 'Edge',
          directed: false,
          attributes: { color: 'red' },
          data: { weight: 3 }
        }
      ]
    })

    expect(store.getEdge('edge')).toMatchObject({
      id: 'edge',
      key: 'edge',
      source: 1,
      target: 2,
      sourceKey: '1',
      targetKey: '2',
      label: 'Edge',
      directed: false,
      attributes: { color: 'red' },
      data: { weight: 3 },
      generatedId: false,
      index: 0
    })
  })

  it('generates deterministic edge IDs for edges without explicit IDs', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }]
    })
    const generatedId = '__edge:a->b:0'
    const edge = store.getEdge(generatedId)

    expect(edge).toMatchObject({
      id: generatedId,
      key: generatedId,
      generatedId: true,
      directed: true
    })
    expect(store.getEdges().map((item) => item.id)).toEqual([generatedId])
  })

  it('looks up nodes by public string and numeric IDs after normalization', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: '2' }]
    })

    expect(store.getNode(1)?.key).toBe('1')
    expect(store.getNode('1')?.id).toBe(1)
    expect(store.getNode(2)?.id).toBe('2')
  })

  it('looks up explicit and generated edges by public ID', () => {
    const graph: RawGraph = {
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'explicit', source: 'a', target: 'b' },
        { source: 'b', target: 'a' }
      ]
    }
    const store = createGraphStore(graph)
    const generatedId = '__edge:b->a:1'

    expect(store.getEdge('explicit')?.generatedId).toBe(false)
    expect(store.getEdge(generatedId)?.generatedId).toBe(true)
  })

  it('builds incoming, outgoing, incident, neighbor, and pair selectors', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ca', source: 'c', target: 'a' },
        { id: 'ba', source: 'b', target: 'a' }
      ]
    })

    expect(store.getOutgoingEdges('a').map((edge) => edge.id)).toEqual(['ab'])
    expect(store.getIncomingEdges('a').map((edge) => edge.id)).toEqual([
      'ca',
      'ba'
    ])
    expect(store.getIncidentEdges('a').map((edge) => edge.id)).toEqual([
      'ab',
      'ca',
      'ba'
    ])
    expect(store.getNeighbors('a', 'out').map((node) => node.id)).toEqual(['b'])
    expect(store.getNeighbors('a', 'in').map((node) => node.id)).toEqual([
      'c',
      'b'
    ])
    expect(store.getNeighbors('a').map((node) => node.id)).toEqual(['b', 'c'])
    expect(store.getEdgesBetween('a', 'b').map((edge) => edge.id)).toEqual([
      'ab'
    ])
    expect(
      store
        .getEdgesBetween('a', 'b', { directed: false })
        .map((edge) => edge.id)
    ).toEqual(['ab', 'ba'])
    expect(store.getOutgoingEdges('missing')).toEqual([])
    expect(store.getEdgesBetween('missing', 'b')).toEqual([])
  })

  it('accepts self-loops and parallel edges', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'self', source: 'a', target: 'a' },
        { id: 'ab-1', source: 'a', target: 'b' },
        { id: 'ab-2', source: 'a', target: 'b' }
      ]
    })

    expect(store.getIncidentEdges('a').map((edge) => edge.id)).toEqual([
      'self',
      'ab-1',
      'ab-2'
    ])
    expect(store.getEdgesBetween('a', 'b').map((edge) => edge.id)).toEqual([
      'ab-1',
      'ab-2'
    ])
  })

  it('calculates null bounds when no positioned nodes exist', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }]
    })

    expect(store.getBounds()).toBeNull()
  })

  it('calculates bounds from positioned nodes only', () => {
    const store = createGraphStore({
      nodes: [
        { id: 'a', position: { x: 2, y: 4 } },
        { id: 'b' },
        { id: 'c', position: { x: -1, y: 9 } }
      ]
    })

    expect(store.getBounds()).toEqual({
      minX: -1,
      minY: 4,
      maxX: 2,
      maxY: 9,
      width: 3,
      height: 5
    })
    expect(store.snapshot()).toMatchObject({
      version: 1,
      bounds: {
        minX: -1,
        minY: 4,
        maxX: 2,
        maxY: 9,
        width: 3,
        height: 5
      }
    })
  })

  it('returns readonly arrays and records from selectors', () => {
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    })

    expect(Object.isFrozen(store.getNodes())).toBe(true)
    expect(Object.isFrozen(store.getEdges())).toBe(true)
    expect(Object.isFrozen(store.getNode('a'))).toBe(true)
    expect(Object.isFrozen(store.getEdge('ab'))).toBe(true)
  })

  it('reports duplicate node IDs and normalized numeric/string collisions', () => {
    const error = expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 1 }, { id: '1' }, { id: 1 }]
        }),
      ['DUPLICATE_NODE_ID']
    )

    expect(error.issues).toHaveLength(2)
  })

  it('reports duplicate explicit edge IDs', () => {
    expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 'a' }, { id: 'b' }],
          edges: [
            { id: 'same', source: 'a', target: 'b' },
            { id: 'same', source: 'b', target: 'a' }
          ]
        }),
      ['DUPLICATE_EDGE_ID']
    )
  })

  it('reports generated edge ID collisions with explicit edge IDs', () => {
    const generatedId = '__edge:a->b:0'

    expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 'a' }, { id: 'b' }],
          edges: [
            { source: 'a', target: 'b' },
            { id: generatedId, source: 'b', target: 'a' }
          ]
        }),
      ['GENERATED_EDGE_ID_COLLISION']
    )
  })

  it('reports missing edge source and target endpoints', () => {
    expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 'a' }],
          edges: [
            { id: 'missing-source', source: 'missing', target: 'a' },
            { id: 'missing-target', source: 'a', target: 'missing' }
          ]
        }),
      ['MISSING_EDGE_SOURCE', 'MISSING_EDGE_TARGET']
    )
  })

  it('names the edge and both ends when a node is missing', () => {
    const nodes = [{ id: 'a' }]
    expect(() =>
      createGraphStore({
        nodes,
        edges: [{ id: 'link', source: 'a', target: 'missing' }]
      })
    ).toThrow(
      'Edge target "missing" does not reference an existing node. Check edge "link" from "a" to "missing".'
    )
    expect(() =>
      createGraphStore({ nodes, edges: [{ source: 7, target: 'a' }] })
    ).toThrow(
      'Edge source 7 does not reference an existing node. Check the edge from 7 to "a".'
    )
    const store = createGraphStore({ nodes })
    const edge = { id: 'late', source: 'missing', target: 'a' }
    const message = 'Check edge "late" from "missing" to "a".'
    expect(() => store.addEdge(edge)).toThrow(message)
    expect(() => store.applyBatch([{ type: 'add-edge', edge }])).toThrow(
      message
    )
  })

  it('reports invalid node positions', () => {
    expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 'a', position: { x: Number.NaN, y: 1 } }]
        }),
      ['INVALID_POSITION']
    )
  })

  it('reports invalid raw graph, node, and edge shapes', () => {
    expectGraphError(
      () => createGraphStore(null as unknown as RawGraph),
      ['INVALID_GRAPH']
    )
    expectGraphError(
      () => createGraphStore({ nodes: 'invalid' } as unknown as RawGraph),
      ['INVALID_GRAPH']
    )
    expectGraphError(
      () =>
        createGraphStore({
          nodes: [null],
          edges: 'invalid'
        } as unknown as RawGraph),
      ['INVALID_NODE', 'INVALID_GRAPH']
    )
    expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 'a' }],
          edges: [null]
        } as unknown as RawGraph),
      ['INVALID_EDGE']
    )
  })

  it('reports invalid ID values', () => {
    expectGraphError(
      () =>
        createGraphStore({
          nodes: [{ id: 'a' }],
          edges: [
            {
              id: false,
              source: { complex: true },
              target: Number.NaN
            }
          ]
        } as unknown as RawGraph),
      ['INVALID_EDGE']
    )
  })

  it('normalizes IDs with String(id)', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 'a' }]
    })

    expect(store.getNode(1)?.key).toBe('1')
    expect(store.getNode('a')?.key).toBe('a')
  })
})
