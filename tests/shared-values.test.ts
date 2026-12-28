import { describe, expect, it } from 'vitest'
import {
  connectSharedValues,
  createGraphStore,
  getSharedValue,
  mergeNeighbors,
  sharedValueNodeId,
  type RawGraph,
  type RawGraphInput
} from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  parseSavedView,
  restoreSavedView
} from '@graphspotlight/engine'

interface Contact {
  readonly city?: string
  readonly phones?: readonly (string | number)[]
}
const people: RawGraph<Contact> = {
  nodes: [
    { id: 'ada', data: { city: 'Oslo', phones: ['11', '22'] } },
    { id: 'bo', data: { city: 'Oslo', phones: [22] } },
    { id: 3, data: { city: 'Rome' } },
    { id: 'dee', data: { city: ' ', phones: [] } },
    { id: 'eli' }
  ],
  edges: [{ id: 'ada-bo', source: 'ada', target: 'bo' }]
}
const byCity = (graph: RawGraphInput<Contact> = people) =>
  connectSharedValues(graph, {
    id: 'city',
    nodeValue: ({ data }) => data?.city
  })
const oslo = sharedValueNodeId('city', 'Oslo')
const ids = (items: readonly { readonly id: unknown }[]) =>
  items.map(({ id }) => id)

describe('connectSharedValues', () => {
  it('makes a node for each value that several nodes have', () => {
    const before = structuredClone(people)
    const graph = byCity()
    expect(ids(graph.nodes)).toEqual(['ada', 'bo', 3, 'dee', 'eli', oslo])
    const added = graph.nodes.at(-1)!
    expect(added.label).toBe('Oslo')
    expect(getSharedValue(added)).toEqual({
      id: 'city',
      value: 'Oslo',
      count: 2
    })
    expect(getSharedValue(graph.nodes[0]!)).toBeUndefined()
    expect(
      graph.edges!.slice(1).map(({ source, target, directed }) => ({
        source,
        target,
        directed
      }))
    ).toEqual([
      { source: 'ada', target: oslo, directed: false },
      { source: 'bo', target: oslo, directed: false }
    ])
    expect(people).toEqual(before)
    expect(graph.nodes[0]).toBe(people.nodes[0])
  })

  it('takes several values per node, once each, and compares them by text', () => {
    const graph = connectSharedValues(people, {
      id: 'phone',
      nodeValue: ({ data }) => [
        ...(data?.phones ?? []),
        ...(data?.phones ?? [])
      ],
      minNodes: 1
    })
    expect(graph.nodes.slice(5).map(getSharedValue)).toEqual([
      { id: 'phone', value: '11', count: 1 },
      { id: 'phone', value: '22', count: 2 }
    ])
    expect(graph.edges).toHaveLength(4)
  })

  it.each([null, undefined, '', '  ', Number.NaN, []])(
    'takes %j as no value',
    (value) => {
      const graph = connectSharedValues(people, {
        id: 'x',
        nodeValue: () => value,
        minNodes: 1
      })
      expect(graph.nodes).toEqual(people.nodes)
    }
  )

  it.each([0, false])('takes %j as a value', (value) => {
    const graph = connectSharedValues(people, {
      id: 'x',
      nodeValue: () => value
    })
    expect(graph.nodes.at(-1)!.label).toBe(String(value))
  })

  it('lets you describe the new nodes and edges, but not their ends', () => {
    const graph = connectSharedValues(people, {
      id: 'city',
      nodeValue: ({ data }) => data?.city,
      node: (value, nodes) => ({
        label: `${value}: ${nodes.length}`,
        attributes: { country: 'Norway' }
      }),
      edge: () => ({ label: 'lives in', directed: true })
    })
    expect(graph.nodes.at(-1)).toMatchObject({
      id: oslo,
      label: 'Oslo: 2',
      attributes: { country: 'Norway' }
    })
    expect(getSharedValue(graph.nodes.at(-1)!)?.count).toBe(2)
    expect(graph.edges!.at(-1)).toMatchObject({
      label: 'lives in',
      directed: true,
      source: 'bo',
      target: oslo
    })
  })

  it('keeps several kinds of value apart, also with the same text', () => {
    const graph = connectSharedValues(byCity(), {
      id: 'home',
      nodeValue: (node) =>
        getSharedValue(node) ? undefined : (node.data as Contact)?.city
    })
    expect(ids(graph.nodes).slice(5)).toEqual([
      oslo,
      sharedValueNodeId('home', 'Oslo')
    ])
    const store = createGraphStore<Contact>()
    store.loadGraph(graph)
    expect(store.snapshot().edges).toHaveLength(5)
  })

  it('names the option that is wrong', () => {
    const nodeValue = () => 'x'
    expect(() => connectSharedValues(people, { id: ' ', nodeValue })).toThrow(
      /nonempty id/
    )
    for (const minNodes of [0, 1.5, Number.NaN])
      expect(() =>
        connectSharedValues(people, { id: 'x', nodeValue, minNodes })
      ).toThrow(/minNodes/)
  })
})

describe('mergeNeighbors', () => {
  const back = (graph: RawGraphInput<Contact>) =>
    mergeNeighbors(graph, {
      nodes: (node) => getSharedValue(node)?.id === 'city',
      merge: (node, neighbors) => ({
        data: { ...node.data, city: neighbors[0]!.node.label }
      })
    })

  it('undoes connectSharedValues', () => {
    expect(back(byCity())).toEqual(people)
  })

  it('takes neighbors into the data and leaves the given graph alone', () => {
    const graph: RawGraph<{ readonly rooms?: readonly unknown[] }> = {
      nodes: [{ id: 'house' }, { id: 'kitchen' }, { id: 'attic' }, { id: 'x' }],
      edges: [
        { id: 1, source: 'house', target: 'kitchen' },
        { id: 2, source: 'kitchen', target: 'house' },
        { id: 3, source: 'attic', target: 'kitchen' },
        { id: 4, source: 'house', target: 'x' }
      ]
    }
    const before = structuredClone(graph)
    const merged = mergeNeighbors(graph, {
      nodes: ({ id }) => id === 'kitchen' || id === 'attic',
      into: ({ id }) => id === 'house',
      merge: (_, neighbors) => ({
        data: {
          rooms: neighbors.map(({ node, edges }) => [node.id, ids(edges)])
        }
      })
    })
    // The attic has no house next to it, so it stays.
    expect(merged).toEqual({
      nodes: [
        { id: 'house', data: { rooms: [['kitchen', [1, 2]]] } },
        { id: 'attic' },
        { id: 'x' }
      ],
      edges: [{ id: 4, source: 'house', target: 'x' }]
    })
    expect(graph).toEqual(before)
    expect(merged.nodes[2]).toBe(graph.nodes[3])
  })

  it('never changes the ID and works without edges', () => {
    const graph = {
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    }
    const options = {
      nodes: ({ id }: { readonly id: unknown }) => id === 'b',
      merge: () => ({ id: 'other', label: 'A' }) as object
    }
    expect(mergeNeighbors(graph, options)).toEqual({
      nodes: [{ id: 'a', label: 'A' }],
      edges: []
    })
    expect(mergeNeighbors({ nodes: graph.nodes }, options).nodes).toEqual(
      graph.nodes
    )
  })
})

describe('shared values in an engine', () => {
  const visible = (engine: ReturnType<typeof open>) =>
    ids(engine.viewSnapshot().nodes)
  const open = () => createGraphEngine<Contact>({ graph: byCity() })
  const onlyCities = {
    id: 'cities',
    kind: 'node-filter' as const,
    predicate: (node: Parameters<typeof getSharedValue>[0]) =>
      getSharedValue(node) !== undefined
  }

  it('works with filters, groups and saved views, and turns off again', () => {
    const engine = open()
    engine.setViewFilters([onlyCities])
    expect(visible(engine)).toEqual([oslo])
    engine.setViewFilters([])

    engine.setViewGroups({
      groups: [{ id: 'north', label: 'North', nodeIds: [oslo] }]
    })
    expect(engine.viewSnapshot().nodes).toHaveLength(6)
    expect(engine.viewSnapshot().groups).toBeDefined()

    engine.setPinnedNodeIds([oslo])
    const saved = captureSavedView(engine)
    const second = open()
    restoreSavedView(second, parseSavedView(JSON.stringify(saved)))
    expect(visible(second)).toEqual(visible(engine))
    expect(second.getPinnedNodeIds()).toEqual([oslo])
    second.destroy()

    engine.setViewGroups(undefined)
    engine.loadGraph(people)
    expect(visible(engine)).toEqual(['ada', 'bo', 3, 'dee', 'eli'])
    expect(engine.snapshot().edges).toHaveLength(1)
    engine.destroy()
  })
})
