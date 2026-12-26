import {
  createGraphStore,
  reconcileGraph,
  snapshotToRawGraph
} from '@graphspotlight/core'
import {
  neo4jToGraph,
  neo4jValue,
  type Neo4jGraph,
  type Neo4jGraphOptions,
  type Neo4jGraphResult,
  type Neo4jIssue,
  type Neo4jNodeData,
  type Neo4jNodeInfo,
  type Neo4jQueryApiData,
  type Neo4jRelationshipData,
  type Neo4jRelationshipInfo,
  type Neo4jResult,
  type Neo4jValue
} from '@graphspotlight/adapter-neo4j'
import { describe, expect, it } from 'vitest'

const person = (id: number, name: string, more = {}) => ({
  elementId: `4:db:${id}`,
  labels: ['Person'],
  properties: { name, ...more }
})
const knows = (id: number, from: number, to: number) => ({
  elementId: `5:db:${id}`,
  type: 'KNOWS',
  startNodeElementId: `4:db:${from}`,
  endNodeElementId: `4:db:${to}`,
  properties: { since: 2012 }
})
/** Real records of the driver are in neo4j-driver-records.test.ts. */
const row = (values: Record<string, unknown>) => values

const ada = person(1, 'Ada')
const bob = person(2, 'Bob')
const cleo = person(3, 'Cleo')

const outline = ({ graph }: Neo4jGraphResult) => ({
  nodes: graph.nodes.map(({ id, label }) => `${id} ${label}`),
  edges: graph.edges?.map((edge) => `${edge.id} ${edge.source}>${edge.target}`)
})
const complete = {
  nodes: ['4:db:1 Ada', '4:db:2 Bob', '4:db:3 Cleo'],
  edges: ['5:db:7 4:db:1>4:db:2', '5:db:8 4:db:3>4:db:2']
}

describe('Query API', () => {
  // Shapes from https://neo4j.com/docs/query-api/current/result-formats/
  it('reads plain JSON, also paths as alternating lists', () => {
    const data: Neo4jQueryApiData = {
      fields: ['p', 'name'],
      values: [[[ada, knows(7, 1, 2), bob, knows(8, 3, 2), cleo], 'Ada']]
    }
    const body: Neo4jResult = { data, errors: [] }
    expect(outline(neo4jToGraph(body))).toEqual(complete)
    const eager = { records: [{ p: data.values[0]![0] }] } satisfies Neo4jResult
    expect(eager.records).toHaveLength(1)
    expect(outline(neo4jToGraph(eager))).toEqual(complete)
  })

  it('reads typed JSON', () => {
    const typed = ($type: string, _value: unknown) => ({ $type, _value })
    const { graph } = neo4jToGraph({
      data: {
        fields: ['n', 'r'],
        values: [
          [
            typed('Node', {
              _element_id: '4:db:1',
              _labels: ['Person'],
              _properties: {
                name: typed('String', 'Ada'),
                big: typed('Integer', '9007199254740993'),
                age: typed('Integer', '36'),
                score: typed('Float', '3.2E9'),
                born: typed('Date', '1815-12-10'),
                home: typed('Point', 'SRID=9157;POINT Z (1.0 2.5 3.0)'),
                tags: typed('List', [typed('String', 'a')]),
                vector: typed('Vector', {
                  coordinatesType: 'INT8',
                  coordinates: ['1', '-5']
                })
              }
            }),
            typed('List', [
              typed('Relationship', {
                _element_id: '5:db:7',
                _start_node_element_id: '4:db:1',
                _end_node_element_id: '4:db:1',
                _type: 'KNOWS',
                _properties: {}
              })
            ])
          ]
        ]
      }
    })
    expect(graph.nodes[0]?.data?.properties).toEqual({
      name: 'Ada',
      big: '9007199254740993',
      age: 36,
      score: 3.2e9,
      born: '1815-12-10',
      home: { srid: 9157, x: 1, y: 2.5, z: 3 },
      tags: ['a'],
      vector: [1, -5]
    })
    expect(graph.edges).toMatchObject([
      { source: '4:db:1', target: '4:db:1', label: 'KNOWS' }
    ])
  })

  it('throws the message of a failed query', () => {
    const errors = [{ code: 'Neo.ClientError', message: 'Invalid input' }]
    expect(() => neo4jToGraph({ errors } as unknown as Neo4jResult)).toThrow(
      'Neo4j reported an error: Invalid input'
    )
  })
})

describe('incomplete results', () => {
  const onlyRelationships = [
    row({ r: knows(7, 1, 2) }),
    row({ r: knows(8, 3, 2) })
  ]

  it('stands in for missing nodes and reports each once', () => {
    const { graph, issues } = neo4jToGraph([
      row({ n: ada }),
      ...onlyRelationships
    ])
    expect(graph.nodes.map(({ data }) => data?.placeholder)).toEqual([
      undefined,
      true,
      true
    ])
    const [missing] = issues
    if (missing?.code !== 'MISSING_NODE') throw new Error('Missing issue')
    expect(missing.message).toContain(missing.nodeId)
    expect(missing.relationshipIds).toHaveLength(2)
    expect(issues).toMatchObject([
      {
        code: 'MISSING_NODE',
        nodeId: '4:db:2',
        relationshipIds: ['5:db:7', '5:db:8']
      },
      { code: 'MISSING_NODE', nodeId: '4:db:3', relationshipIds: ['5:db:8'] }
    ] satisfies Partial<Neo4jIssue>[])
    expect(createGraphStore(graph).getEdges()).toHaveLength(2)
  })

  it('can leave those relationships out', () => {
    const options: Neo4jGraphOptions = { missingNodes: 'skip' }
    const { graph, issues } = neo4jToGraph(
      [row({ n: ada, m: bob }), ...onlyRelationships],
      options
    )
    expect(graph.nodes).toHaveLength(2)
    expect(graph.edges?.map(({ id }) => id)).toEqual(['5:db:7'])
    expect(issues).toMatchObject([{ nodeId: '4:db:3' }])
  })

  it('can keep them for a store that has the nodes', () => {
    const store = createGraphStore(
      neo4jToGraph([row({ n: ada, m: bob, o: cleo })]).graph
    )
    const { graph } = neo4jToGraph(onlyRelationships, { missingNodes: 'keep' })
    expect(graph.nodes).toEqual([])
    reconcileGraph(store, graph, { mode: 'upsert' })
    expect(store.getEdges()).toHaveLength(2)
  })

  it('explains a result without nodes and a relationship without ends', () => {
    expect(neo4jToGraph([]).issues).toEqual([])
    const [nothing] = neo4jToGraph([row({ name: 'Ada' })]).issues
    expect(nothing).toMatchObject({
      code: 'NO_GRAPH_VALUES'
    } satisfies Partial<Neo4jIssue>)
    if (nothing?.code !== 'NO_GRAPH_VALUES') return
    expect(nothing.message).toContain('RETURN n, r, m')
    const { graph, issues } = neo4jToGraph([
      { r: { elementId: '5:db:1', type: 'KNOWS', properties: {} } }
    ])
    expect(graph.edges).toEqual([])
    const [incomplete] = issues
    expect(incomplete).toMatchObject({
      code: 'INCOMPLETE_RELATIONSHIP'
    } satisfies Partial<Neo4jIssue>)
    if (incomplete?.code !== 'INCOMPLETE_RELATIONSHIP') return
    expect(incomplete.relationshipId).toBe('5:db:1')
    expect(incomplete.message).toContain('5:db:1')
  })

  it('converts single values, such as a count or a point', () => {
    expect(neo4jValue({ low: 3, high: 0 })).toBe(3)
    const point = { srid: { low: 4326, high: 0 }, x: 13.4, y: 52.5, z: null }
    const expected: Neo4jValue = { srid: 4326, x: 13.4, y: 52.5 }
    expect(neo4jValue([point])).toEqual([expected])
    const record = neo4jValue({ x: 1 })
    if (typeof record !== 'object' || record === null || Array.isArray(record))
      throw new Error('Expected an object')
    expect(record['x']).toBe(1)
  })

  it('rejects input that is not a query result', () => {
    for (const input of [undefined, 'MATCH (n) RETURN n', {}, { data: [] }])
      expect(() => neo4jToGraph(input as unknown as Neo4jResult)).toThrow(
        /Expected Neo4j records/
      )
    expect(() =>
      neo4jToGraph(Promise.resolve([]) as unknown as Neo4jResult)
    ).toThrow(/Await the query/)
    expect(() => neo4jToGraph([], { missingNodes: 'drop' as 'skip' })).toThrow(
      /missingNodes/
    )
  })
})

describe('adding a second result', () => {
  it('merges it, keeps positions and fills placeholders', () => {
    const first = neo4jToGraph([row({ n: ada, r: knows(7, 1, 2) })]).graph
    const arranged: Neo4jGraph = {
      ...first,
      nodes: first.nodes.map((node, index) => ({
        ...node,
        position: { x: index * 100, y: 0 }
      }))
    }
    const before = structuredClone(arranged)
    // Ada is not in this result, but the graph already has her.
    const next = neo4jToGraph(
      [row({ r: knows(7, 1, 2), m: bob }), row({ r: knows(8, 3, 2), m: cleo })],
      { addTo: arranged }
    )
    expect(outline(next)).toEqual(complete)
    expect(next.issues).toEqual([])
    expect(next.graph.nodes[1]).toEqual({
      id: '4:db:2',
      label: 'Bob',
      position: { x: 100, y: 0 },
      data: { labels: ['Person'], properties: { name: 'Bob' } }
    })
    expect(arranged).toEqual(before)
  })

  it('never turns a known node back into a placeholder', () => {
    const { graph } = neo4jToGraph([row({ n: ada, m: bob })])
    const again = neo4jToGraph([row({ r: knows(7, 1, 2) })], { addTo: graph })
    expect(again.graph.nodes).toEqual(graph.nodes)
    expect(again.graph.edges?.[0]?.data?.properties.since).toBe(2012)
  })

  it('updates a store through reconcileGraph', () => {
    const store = createGraphStore<Neo4jNodeData, Neo4jRelationshipData>(
      neo4jToGraph([row({ n: ada })]).graph
    )
    const { graph } = neo4jToGraph([row({ r: knows(7, 1, 2), m: bob })], {
      addTo: snapshotToRawGraph(store.snapshot())
    })
    const result = reconcileGraph(store, graph)
    expect(result.addedNodeIds).toEqual(['4:db:2'])
    expect(result.removedNodeIds).toEqual([])
  })
})

it('lets the app choose the texts', () => {
  const { graph } = neo4jToGraph(
    [row({ n: person(1, '', { nick: 'A' }), r: knows(7, 1, 2), m: bob })],
    {
      nodeLabel: ({ id, properties, labels }: Neo4jNodeInfo) =>
        `${labels[0]} ${String(properties.nick ?? id)}`,
      relationshipLabel: (edge: Neo4jRelationshipInfo) =>
        edge.source === '4:db:1' ? undefined : edge.id + edge.target
    }
  )
  expect(graph.nodes.map(({ label }) => label)).toEqual([
    'Person A',
    'Person 4:db:2'
  ])
  expect(graph.edges?.[0]).not.toHaveProperty('label')
  const [unnamed] = neo4jToGraph([row({ n: person(1, ' ') })]).graph.nodes
  expect(unnamed?.label).toBe('Person')
})
