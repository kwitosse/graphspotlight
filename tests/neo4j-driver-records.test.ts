import { createGraphStore } from '@graphspotlight/core'
import {
  neo4jToGraph,
  neo4jValue,
  type Neo4jGraphResult,
  type Neo4jResult,
  type Neo4jValue
} from '@graphspotlight/adapter-neo4j'
import neo4j, { type EagerResult, type Record as Row } from 'neo4j-driver'
import { describe, expect, it } from 'vitest'

const { types, int } = neo4j

const person = (id: number, name: string, more = {}) =>
  new types.Node(int(id), ['Person'], { name, ...more }, `4:db:${id}`)
const knows = (id: number, from: number, to: number, properties = {}) =>
  new types.Relationship(
    int(id),
    int(from),
    int(to),
    'KNOWS',
    properties,
    `5:db:${id}`,
    `4:db:${from}`,
    `4:db:${to}`
  )
const row = (values: Record<string, unknown>) =>
  new types.Record(Object.keys(values), Object.values(values))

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

describe('driver records', () => {
  it('reads RETURN n, r, m without copies', () => {
    const result = neo4jToGraph([
      row({ n: ada, r: knows(7, 1, 2, { since: int(2012) }), m: bob }),
      row({ n: bob, r: knows(8, 3, 2), m: cleo }),
      row({ n: ada, r: knows(7, 1, 2), m: null })
    ])
    expect(outline(result)).toEqual(complete)
    expect(result.issues).toEqual([])
    expect(result.graph.nodes[0]).toEqual({
      id: '4:db:1',
      label: 'Ada',
      data: { labels: ['Person'], properties: { name: 'Ada' } }
    })
    expect(result.graph.edges?.[0]).toEqual({
      id: '5:db:7',
      source: '4:db:1',
      target: '4:db:2',
      directed: true,
      label: 'KNOWS',
      data: { type: 'KNOWS', properties: { since: 2012 } }
    })
    expect(createGraphStore(result.graph).getEdges()).toHaveLength(2)
  })

  it('reads paths in path order and the result of executeQuery', () => {
    const first = knows(7, 1, 2)
    const second = knows(8, 3, 2)
    const path = new types.Path(ada, cleo, [
      new types.PathSegment(ada, first, bob),
      new types.PathSegment(bob, second, cleo)
    ])
    const eager: EagerResult = {
      keys: ['p'],
      records: [row({ p: path })],
      summary: {} as EagerResult['summary']
    }
    expect(outline(neo4jToGraph(eager))).toEqual(complete)
    const single = new types.Path(ada, ada, [])
    expect(neo4jToGraph([row({ p: single })]).graph.nodes).toHaveLength(1)
  })

  it('finds values inside lists and maps, and in toObject() rows', () => {
    const nested = {
      people: [ada, [bob]],
      detail: { best: cleo, links: [knows(7, 1, 2), { r: knows(8, 3, 2) }] },
      count: int(3)
    }
    expect(outline(neo4jToGraph([row(nested)]))).toEqual(complete)
    expect(outline(neo4jToGraph([row(nested).toObject()]))).toEqual(complete)
  })

  it('reads records after JSON, as a server sends them to a browser', () => {
    const born = new types.Date(int(1815), int(12), int(10))
    const records: Row[] = [
      row({ n: person(1, 'Ada', { born, age: int(36) }), r: knows(7, 1, 2) }),
      row({ n: bob, r: knows(8, 3, 2), m: cleo })
    ]
    const direct = neo4jToGraph(records)
    for (const sent of [records, records.map((record) => record.toObject())])
      expect(
        neo4jToGraph(JSON.parse(JSON.stringify(sent)) as Neo4jResult).graph
      ).toEqual({
        ...direct.graph,
        nodes: expect.arrayContaining(direct.graph.nodes)
      })
    expect(direct.graph.nodes[0]?.data?.properties).toEqual({
      name: 'Ada',
      born: '1815-12-10',
      age: 36
    })
  })

  it('works for servers without elementId', () => {
    const old = new types.Relationship(1, 1, 2, 'KNOWS', {})
    const { graph } = neo4jToGraph([
      { n: new types.Node(1, ['Person'], {}), r: old },
      { r: { identity: 9, start: 2, end: 1, type: 'KNOWS', properties: {} } }
    ])
    expect(graph.edges?.map(({ source, target }) => [source, target])).toEqual([
      ['1', '2'],
      ['2', '1']
    ])
  })
})

describe('property values', () => {
  it.each<[string, unknown, Neo4jValue]>([
    ['integer', int(42), 42],
    ['negative integer', int(-42), -42],
    ['unsafe integer', int('9007199254740993'), '9007199254740993'],
    [
      'smallest integer',
      neo4j.int('-9223372036854775808'),
      '-9223372036854775808'
    ],
    ['bigint', 5n, 5],
    ['unsafe bigint', 9007199254740993n, '9007199254740993'],
    ['list', [int(1), 'a', null], [1, 'a', null]],
    ['undefined', undefined, null],
    ['date', new types.Date(2024, 2, 9), '2024-02-09'],
    ['time', new types.Time(1, 2, 3, 0, -19800), '01:02:03-05:30'],
    ['local time', new types.LocalTime(1, 2, 3, 40), '01:02:03.00000004'],
    [
      'local date and time',
      new types.LocalDateTime(2024, 2, 9, 1, 2, 3, 500_000_000),
      '2024-02-09T01:02:03.5'
    ],
    [
      'date and time',
      new types.DateTime(2024, 2, 9, 1, 2, 3, 0, 0),
      '2024-02-09T01:02:03Z'
    ],
    [
      'date and time with zone',
      new types.DateTime(2024, 2, 9, 1, 2, 3, 0, 3600, 'Europe/Berlin'),
      '2024-02-09T01:02:03+01:00[Europe/Berlin]'
    ],
    ['duration', new types.Duration(14, 3, 3725, 0), 'P1Y2M3DT1H2M5S'],
    ['short duration', new types.Duration(0, 0, -1, 500_000_000), 'PT-0.5S'],
    ['empty duration', new types.Duration(0, 0, 0, 0), 'PT0S'],
    [
      'point',
      new types.Point(int(4326), 13.4, 52.5),
      { srid: 4326, x: 13.4, y: 52.5 }
    ],
    [
      'point in space',
      new types.Point(int(9157), 1, 2, 3),
      { srid: 9157, x: 1, y: 2, z: 3 }
    ],
    ['vector', neo4j.vector(Float32Array.of(0.5, 2)), [0.5, 2]],
    ['bytes', Int8Array.of(1, -2), [1, -2]],
    [
      'UUID',
      neo4j.uuid('0f8fad5b-d9cb-469f-a165-70867728950e'),
      '0f8fad5b-d9cb-469f-a165-70867728950e'
    ],
    ['JavaScript date', new Date(0), '1970-01-01T00:00:00.000Z']
  ])('turns a %s into plain data', (_name, value, expected) => {
    expect(neo4jValue(value)).toEqual(expected)
  })
})

it('leaves out a relationship that does not know its ends', () => {
  const unbound = new types.UnboundRelationship(1, 'KNOWS', {}, '5:db:1')
  const { graph, issues } = neo4jToGraph([row({ r: unbound })])
  expect(graph.edges).toEqual([])
  expect(issues).toMatchObject([{ code: 'INCOMPLETE_RELATIONSHIP' }])
})
