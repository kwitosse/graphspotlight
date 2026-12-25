import { describe, expect, it } from 'vitest'
import { LIMITS, parse } from '../examples/playground/src/parse'

const edges = (text: string, choice = {}) =>
  parse(text, choice).edges.map(
    ({ source, target, directed, label }) =>
      `${source} ${directed ? '>' : '-'} ${target}${label ? ` (${label})` : ''}`
  )
const nodes = (text: string) =>
  parse(text).nodes.map(({ id, label, data }) => ({ id, label, data }))

describe('playground: lists', () => {
  it('reads chains, directions, labels and fields', () => {
    const text = `# comment
Web -> Gateway -> Orders: calls, load=3
A <- B
A -- "x -> y"
Orders: Order service, team=Shop, zip=007
Alone`
    expect(edges(text)).toEqual([
      'Web > Gateway (calls)',
      'Gateway > Orders (calls)',
      'B > A',
      'A - x -> y'
    ])
    const parsed = parse(text)
    expect(parsed.format).toBe('list')
    expect(parsed.edges[0]!.data).toEqual({ load: 3 })
    expect(parsed.nodes.find(({ id }) => id === 'Orders')).toEqual({
      id: 'Orders',
      label: 'Order service',
      data: { team: 'Shop', zip: '007' }
    })
    expect(parsed.nodes.at(-1)!.id).toBe('Alone')
    expect(parsed.nodeLines.get('Orders')).toEqual([2, 5])
    expect(parsed.edgeLines.get('B-A')).toBe(3)
  })

  it('keeps names with hyphens, URLs and arrows in labels', () => {
    expect(edges('my-app -> my--db: a -> b\nhttp://a.test -> b')).toEqual([
      'my-app > my--db (a -> b)',
      'http://a.test > b'
    ])
  })

  it('reads pairs and reports an incomplete line', () => {
    expect(edges('1 2\n2 3 0.5')).toEqual(['1 - 2', '2 - 3'])
    expect(parse('A -> B\nC ->').issues).toEqual([
      { level: 'note', message: expect.stringContaining('missing'), line: 2 }
    ])
  })

  it('gives repeated connections their own ID', () => {
    expect(parse('A -> B\nA -> B').edges.map(({ id }) => id)).toEqual([
      'A-B',
      'A-B-2'
    ])
  })
})

describe('playground: tables', () => {
  it('finds columns, separators and a node table', () => {
    const text = `from;to;relation;since
001;1;knows;2020

id;name;team
001;Ada;Core
1;Ben;Web`
    expect(edges(text)).toEqual(['001 > 1 (knows)'])
    expect(nodes(text)).toEqual([
      { id: '001', label: 'Ada', data: { team: 'Core' } },
      { id: '1', label: 'Ben', data: { team: 'Web' } }
    ])
    expect(parse(text).edgeLines.get('001-1')).toBe(2)
    expect(parse(text).nodeLines.get('1')).toEqual([6, 2])
  })

  it('draws an org chart from names in a manager column', () => {
    expect(edges('id,name,manager\n1,Ada,\n2,Ben,Ada\n3,Cem,2')).toEqual([
      '1 > 2',
      '2 > 3'
    ])
  })

  it('works without a header and with chosen columns', () => {
    expect(edges('a,b\nb,c')).toEqual(['a > b', 'b > c'])
    expect(parse('a,b\nb,c').edgeLines.get('a-b')).toBe(1)
    const text = 'city,country,river\nBonn,Germany,Rhine'
    expect(edges(text)).toEqual(['Bonn > Germany'])
    expect(edges(text, { source: 'river', target: 'city' })).toEqual([
      'Rhine > Bonn'
    ])
  })

  it('keeps quoted line breaks and names the line of an error', () => {
    expect(edges('source,target\n"a\n\nb",c')).toEqual(['a\n\nb > c'])
    const parsed = parse('source,target\na,b\nc')
    expect(parsed.nodes).toEqual([])
    expect(parsed.issues[0]).toMatchObject({ level: 'error', line: 3 })
  })
})

describe('playground: JSON', () => {
  it.each([
    [
      'GraphSpotlight',
      {
        nodes: [{ id: 'a', label: 'A' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }]
      }
    ],
    [
      'D3 with IDs',
      {
        nodes: [{ id: 'a' }, { id: 'b' }],
        links: [{ source: 'a', target: 'b', value: 2 }]
      }
    ],
    [
      'D3 with positions',
      {
        nodes: [{ name: 'a' }, { name: 'b' }],
        links: [{ source: 0, target: 1 }]
      }
    ],
    [
      'vis-network',
      { nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'b' }] }
    ],
    [
      'Cytoscape',
      {
        elements: [
          { data: { id: 'a' } },
          { data: { id: 'b' } },
          { data: { id: 'e', source: 'a', target: 'b' } }
        ]
      }
    ],
    [
      'Cytoscape groups',
      {
        elements: {
          nodes: [{ data: { id: 'a' } }],
          edges: [{ data: { source: 'a', target: 'b' } }]
        }
      }
    ],
    [
      'React Flow',
      {
        nodes: [{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } }],
        edges: [
          { id: 'e', source: 'a', target: 'b', animated: true, type: 'step' }
        ]
      }
    ],
    [
      'Graphology',
      {
        nodes: [{ key: 'a', attributes: { label: 'A' } }],
        edges: [{ key: 'e', source: 'a', target: 'b', attributes: {} }]
      }
    ],
    ['rows', [{ from: 'a', to: 'b' }]],
    ['pairs', [['a', 'b']]],
    ['adjacency', { a: ['b'], b: [] }],
    ['tree', { name: 'a', children: [{ name: 'b' }] }],
    ['parents', [{ id: 'a' }, { id: 'b', parent: 'a' }]]
  ])('reads %s', (_, value) => {
    const parsed = parse(JSON.stringify(value))
    expect(parsed.nodes.map(({ id }) => id).sort()).toEqual(['a', 'b'])
    expect(edges(JSON.stringify(value))).toEqual(['a > b'])
    expect(parsed.issues.filter(({ level }) => level === 'error')).toEqual([])
  })

  it('explains broken and unknown JSON', () => {
    expect(parse('{\n"nodes": [}\n').issues[0]!.level).toBe('error')
    expect(parse('{"a": 1}').issues[0]!.message).toContain('"nodes"')
    expect(parse('[]').issues[0]!.level).toBe('error')
  })

  it('does not change prototypes', () => {
    parse('{"nodes":[{"id":"a","__proto__":{"x":1},"data":{"__proto__":"y"}}]}')
    parse('a: __proto__=1')
    expect(({} as Record<string, unknown>).x).toBeUndefined()
  })
})

describe('playground: Mermaid', () => {
  it('reads shapes, labels, chains and subgraphs', () => {
    const text = `flowchart LR
  subgraph Build
    A[Write code] --> B{Tests pass?}
  end
  B -->|yes| C([Release]) & D
  B -- no --> A
  C -.-> E["Done (really)"]
  classDef red fill:#f00
  E --- F-1:::red;`
    const parsed = parse(text)
    expect(parsed).toMatchObject({
      format: 'mermaid',
      direction: 'LR',
      issues: []
    })
    expect(edges(text)).toEqual([
      'A > B',
      'B > C (yes)',
      'B > D (yes)',
      'B > A (no)',
      'C > E',
      'E - F-1'
    ])
    expect(nodes(text).slice(0, 3)).toEqual([
      { id: 'A', label: 'Write code', data: { group: 'Build' } },
      { id: 'B', label: 'Tests pass?', data: { group: 'Build' } },
      { id: 'C', label: 'Release', data: {} }
    ])
  })
  it('reads links without spaces', () => {
    expect(edges('graph TD;\nA-->B;\nB-->C;')).toEqual(['A > B', 'B > C'])
  })
  it.each([
    'sequenceDiagram\n  Alice->>John: Hello\n  John-->>Alice: Hi',
    '%% login\nstateDiagram-v2\n  [*] --> Still',
    '---\ntitle: Shop\n---\nerDiagram\n  CUSTOMER ||--o{ ORDER : places',
    'classDiagram\n  Animal <|-- Duck',
    'pie title Pets\n  "Dogs" : 386',
    'mindmap\n  root\n    Origins'
  ])('says that it reads flowcharts only: %j', (text) => {
    expect(parse(text)).toMatchObject({
      format: 'mermaid',
      nodes: [],
      issues: [
        {
          level: 'error',
          message: 'Of the Mermaid diagrams, only flowcharts can be read here.'
        }
      ]
    })
  })
  it('keeps everyday words as names', () => {
    expect(edges('timeline\ntimeline -> release')).toEqual([
      'timeline > release'
    ])
    expect(edges('journey -> map')).toEqual(['journey > map'])
  })
})

it('reads an empty field as an empty graph', () => {
  expect(parse(' \n')).toMatchObject({ nodes: [], edges: [], issues: [] })
})

it('stops at the limits and never throws', () => {
  const many = Array.from({ length: 3000 }, (_, i) => `n${i} -> m${i}`)
  const parsed = parse(many.join('\n'))
  expect(parsed.nodes).toHaveLength(LIMITS.nodes)
  expect(parsed.issues[0]!.message).toContain('Only the first')
  for (const text of [
    '',
    ' ',
    '->',
    ':',
    '[',
    '"',
    ',',
    ',\n,',
    '\t',
    '{}',
    'null',
    'graph TD\n-->',
    'a -> ',
    '-- --'
  ])
    expect(() => parse(text)).not.toThrow()
})

describe('playground: text from strangers', () => {
  // A shared link opens such a text at once, so it must not block the page.
  const gap = ' '.repeat(LIMITS.characters - 100)
  it.each([
    ['a Mermaid link', `graph TD\na -- ${gap}x`],
    ['a Mermaid link with text', `graph TD\na -- x${gap}y --> b`],
    ['a field', `a -> b: x${gap}y`]
  ])('reads a long gap in %s quickly', (_, text) => {
    const start = performance.now()
    parse(text)
    expect(performance.now() - start).toBeLessThan(2_000)
  })

  it('still reads link texts and fields with spaces around them', () => {
    expect(edges('graph TD\na --   two words   --> b')).toEqual([
      'a > b (two words)'
    ])
    expect(parse('a -> b: calls, load per day  =  3').edges[0]).toMatchObject({
      label: 'calls',
      data: { 'load per day': 3 }
    })
    expect(edges('a -> b: x =')).toEqual(['a > b (x =)'])
  })
})
