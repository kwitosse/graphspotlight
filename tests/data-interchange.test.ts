import { describe, expect, it } from 'vitest'

import {
  GraphError,
  createGraphStore,
  createRawGraphFromRecords,
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  validateRawGraph
} from '@graphspotlight/core'

describe('raw graph JSON', () => {
  it('parses JSON and validates the canonical raw graph shape', () => {
    const graph = parseRawGraphJson<{ kind: string }, { weight: number }>(
      JSON.stringify({
        nodes: [
          {
            id: 1,
            label: 'API',
            position: { x: 12, y: -4 },
            attributes: { tags: ['public', null], active: true },
            data: { kind: 'service' }
          }
        ],
        edges: []
      })
    )

    expect(graph.nodes[0]).toEqual({
      id: 1,
      label: 'API',
      position: { x: 12, y: -4 },
      attributes: { tags: ['public', null], active: true },
      data: { kind: 'service' }
    })
  })

  it('reports JSON syntax and graph validation errors as GraphError diagnostics', () => {
    for (const json of [
      '{"nodes":',
      JSON.stringify({ nodes: [{ id: 'a', label: true }] }),
      JSON.stringify({
        nodes: [{ id: 'a' }],
        edges: [{ source: 'a', target: 'a', directed: 'yes' }]
      })
    ]) {
      expect(() => parseRawGraphJson(json)).toThrow(GraphError)
    }

    try {
      parseRawGraphJson('{"nodes":')
    } catch (error) {
      const graphError = error as GraphError
      expect(graphError).toMatchObject({ code: 'INVALID_GRAPH' })
      expect(graphError.issues[0]).toMatchObject({ field: 'json' })
    }
  })

  it('validates optional labels, directed flags and recursive attributes safely', () => {
    const shared = { values: [null, 'ok', 2, false] }
    validateRawGraph({
      nodes: [
        { id: 'a', attributes: { first: shared, second: shared } },
        { id: 'b' }
      ],
      edges: [
        {
          source: 'a',
          target: 'b',
          label: 'connects',
          directed: false,
          attributes: { nested: { value: null } }
        }
      ]
    })

    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(() =>
      validateRawGraph({
        nodes: [{ id: 'a', attributes: cyclic }]
      })
    ).toThrow(GraphError)
  })

  it('serializes JSON-safe data, omits optional undefined data and allows shared references', () => {
    const shared = { owner: 'platform' }
    const graph = {
      nodes: [
        { id: 'a', data: { primary: shared, secondary: shared } },
        { id: 'b', data: undefined }
      ],
      edges: [{ source: 'a', target: 'b' }]
    }

    const json = serializeRawGraph(graph, { space: 2 })
    expect(json).toContain('\n  "nodes"')
    expect(JSON.parse(json)).toEqual({
      nodes: [
        {
          id: 'a',
          data: {
            primary: { owner: 'platform' },
            secondary: { owner: 'platform' }
          }
        },
        { id: 'b' }
      ],
      edges: [{ source: 'a', target: 'b' }]
    })
    expect(
      parseRawGraphJson(serializeRawGraph(graph, { space: '\t' }))
    ).toEqual(JSON.parse(serializeRawGraph(graph)))
    expect(() => serializeRawGraph(graph, { space: '..' })).toThrow(
      /options\.space/
    )
  })

  it.each([
    ['nested undefined', { value: undefined }],
    ['function', { value: () => 1 }],
    ['symbol', { value: Symbol('value') }],
    ['bigint', { value: BigInt(1) }],
    ['non-finite number', { value: Number.NaN }],
    ['sparse array', new Array(1)],
    ['date', new Date('2026-09-10T00:00:00Z')],
    ['map', new Map([['value', 1]])]
  ])('rejects lossy opaque %s data', (_name, data) => {
    expect(() => serializeRawGraph({ nodes: [{ id: 'a', data }] })).toThrow(
      /Cannot serialize graph JSON: \$\.nodes\[0\]\.data/
    )
  })

  it('rejects cycles and accessor properties without invoking getters', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(() =>
      serializeRawGraph({ nodes: [{ id: 'a', data: cyclic }] })
    ).toThrow(/circular reference/)

    let getterCalls = 0
    const withGetter = {}
    Object.defineProperty(withGetter, 'value', {
      enumerable: true,
      get() {
        getterCalls += 1
        return 1
      }
    })
    expect(() =>
      serializeRawGraph({ nodes: [{ id: 'a', data: withGetter }] })
    ).toThrow(/accessor or non-enumerable property/)
    expect(getterCalls).toBe(0)
  })

  it('rejects custom array serialization without invoking toJSON', () => {
    let toJsonCalls = 0
    const withOwnToJson = [1]
    Object.defineProperty(withOwnToJson, 'toJSON', {
      enumerable: false,
      value: () => {
        toJsonCalls += 1
        return []
      }
    })
    class CustomArray extends Array<number> {
      toJSON(): number[] {
        toJsonCalls += 1
        return []
      }
    }

    for (const data of [withOwnToJson, new CustomArray(1)]) {
      expect(() => serializeRawGraph({ nodes: [{ id: 'a', data }] })).toThrow(
        /Cannot serialize graph JSON/
      )
    }
    expect(toJsonCalls).toBe(0)
  })
})

describe('snapshot conversion', () => {
  it('preserves raw fields and generated IDs while copying structural containers', () => {
    const nodeData = { kind: 'service' }
    const edgeData = { weight: 3 }
    const store = createGraphStore({
      nodes: [
        {
          id: 1,
          label: 'One',
          position: { x: 10, y: 20 },
          attributes: { tags: ['a', null] },
          data: nodeData
        },
        { id: '2', label: 'Two' }
      ],
      edges: [
        {
          source: '1',
          target: '2',
          label: 'generated',
          directed: false,
          attributes: { weight: 3 },
          data: edgeData
        },
        { id: 7, source: 1, target: '2', directed: true }
      ]
    })
    const snapshot = store.snapshot()
    const raw = snapshotToRawGraph(snapshot)

    expect(raw.nodes).not.toBe(snapshot.nodes)
    expect(raw.nodes[0]?.position).not.toBe(snapshot.nodes[0]?.position)
    expect(raw.nodes[0]?.attributes).not.toBe(snapshot.nodes[0]?.attributes)
    expect(raw.nodes[0]?.data).toBe(nodeData)
    expect(raw.nodes[1]).not.toHaveProperty('position')
    expect(raw.edges?.[0]).toMatchObject({
      id: '__edge:1->2:0',
      source: '1',
      target: '2',
      label: 'generated',
      directed: false,
      attributes: { weight: 3 }
    })
    expect(raw.edges?.[0]?.data).toBe(edgeData)
    expect(raw.edges?.[1]?.id).toBe(7)

    const reloaded = createGraphStore(
      parseRawGraphJson(serializeRawGraph(raw))
    ).snapshot()
    expect(reloaded.nodes.map((node) => node.id)).toEqual([1, '2'])
    expect(reloaded.edges.map((edge) => edge.id)).toEqual(['__edge:1->2:0', 7])
    expect(reloaded.edges[0]).toMatchObject({
      source: '1',
      target: '2',
      directed: false,
      label: 'generated'
    })
  })
})

describe('business record mapping', () => {
  it('maps iterables without mutation and preserves accessor-returned data references', () => {
    const users = Object.freeze([
      Object.freeze({ id: 'a', name: 'Ada', kind: 'person' }),
      Object.freeze({ id: 'b', name: 'Build bot', kind: 'service' })
    ])
    const links = Object.freeze([
      Object.freeze({ from: 'a', to: 'b', relationship: 'owns' })
    ])
    const graph = createRawGraphFromRecords({
      nodes: users.values(),
      edges: links.values(),
      node: {
        id: (user) => user.id,
        label: (user) => user.name,
        data: (user) => user,
        attributes: (user) => ({ kind: user.kind })
      },
      edge: {
        id: (_link, index) => `link-${index}`,
        source: (link) => link.from,
        target: (link) => link.to,
        label: (link) => link.relationship,
        data: (link) => link,
        directed: () => true
      }
    })

    expect(graph.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(graph.nodes[0]?.data).toBe(users[0])
    expect(graph.edges?.[0]?.data).toBe(links[0])
    expect(graph.edges?.[0]).toMatchObject({
      id: 'link-0',
      source: 'a',
      target: 'b',
      label: 'owns',
      directed: true
    })
    expect(users[0]).toEqual({ id: 'a', name: 'Ada', kind: 'person' })
    expect(links[0]).toEqual({ from: 'a', to: 'b', relationship: 'owns' })
  })

  it('omits edges when no edge source is supplied', () => {
    const graph = createRawGraphFromRecords({
      nodes: [{ id: 'a' }],
      node: { id: (node) => node.id, data: (node) => node }
    })

    expect(graph).toEqual({
      nodes: [{ id: 'a', data: graph.nodes[0]?.data }]
    })
    expect(graph).not.toHaveProperty('edges')
  })

  it('reports missing, invalid and throwing edge accessors without mutating inputs', () => {
    const links = [{ from: 'missing', to: 'a' }]
    expect(() =>
      createRawGraphFromRecords({
        nodes: [{ id: 'a' }],
        edges: links,
        node: { id: (node) => node.id }
      })
    ).toThrow(/edge mapper is required/)

    expect(() =>
      createRawGraphFromRecords({
        nodes: [{ id: 'a' }],
        edges: links,
        node: { id: (node) => node.id },
        edge: {
          source: (link) => link.from,
          target: (link) => link.to,
          label: (() => 7) as unknown as () => string
        }
      })
    ).toThrow(GraphError)

    expect(() =>
      createRawGraphFromRecords({
        nodes: [{ id: 'a' }],
        node: {
          id: () => {
            throw new Error('accessor failed')
          }
        }
      })
    ).toThrow('accessor failed')
    expect(links).toEqual([{ from: 'missing', to: 'a' }])
  })
})
