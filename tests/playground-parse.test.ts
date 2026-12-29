import { beforeAll, describe, expect, it } from 'vitest'
import { LIMITS, loadReader, parse } from '../examples/playground/src/parse'

beforeAll(async () => {
  await loadReader('mermaid')
  await loadReader('xml')
})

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
          message: expect.stringContaining('Only flowcharts can be read.')
        }
      ]
    })
  })
  it('leaves out a line with a mistake and names differences', () => {
    const parsed = parse(
      'flowchart BT\nA[(Orders)] --> B\nB -> C\nB:::hot --> C\nclassDef hot fill:#f96'
    )
    expect(parsed.direction).toBe('BT')
    expect(parsed.edges).toHaveLength(2)
    expect(parsed.nodes[1]!.look).toEqual({ fill: '#f96' })
    expect(parsed.issues).toEqual([
      {
        level: 'note',
        message: 'The shape "cyl" is drawn as pill.',
        line: 2,
        isDetail: true
      },
      { level: 'note', message: expect.stringContaining('Left out'), line: 3 }
    ])
  })
  it('finds a flowchart in Markdown and keeps its line numbers', () => {
    const fence = '```'
    const parsed = parse(
      `# Notes\n\n${fence}mermaid\npie title Pets\n"Dogs": 3\n${fence}\n\n${fence}mermaid\nflowchart LR\n  A --> B\n${fence}\nThe end -> here`
    )
    expect(parsed.edgeLines.get('A-B')).toBe(10)
    expect(parsed.nodes).toHaveLength(2)
    expect(parsed.issues[0]!.message).toContain('One more diagram')
  })
  it('keeps everyday words as names', () => {
    expect(edges('timeline\ntimeline -> release')).toEqual([
      'timeline > release'
    ])
    expect(edges('journey -> map')).toEqual(['journey > map'])
  })
})

describe('playground: Graphviz, GraphML and GEXF', () => {
  it('recognizes a file behind many comments without a long search', () => {
    const comments = '/**/'.repeat(4000)
    expect(parse(`${comments} digraph { a -> b }`).format).toBe('dot')
    const start = performance.now()
    parse(`${comments} a`)
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it('reads an XML file with comments that never end without a long search', () => {
    const start = performance.now()
    parse(`<graphml>${'<!--'.repeat(200_000)}`)
    expect(performance.now() - start).toBeLessThan(1000)
    const file =
      '<!-- a --><!-- <gexf> --><graphml><graph edgedefault="directed"><node id="a"/></graph></graphml>'
    expect(parse(file).nodes).toHaveLength(1)
  })

  it('reads a DOT file with its clusters, colors and own values', () => {
    const parsed = parse(`// from a build
digraph {
  rankdir=RL
  subgraph cluster_a { label="Web"; a [shape=box, style=filled, fillcolor=red, load=3] }
  a -> b [style=dotted]
}`)
    expect(parsed).toMatchObject({ format: 'dot', direction: 'RL', issues: [] })
    expect(parsed.nodes[0]).toEqual({
      id: 'a',
      label: 'a',
      data: { group: 'Web', load: 3 },
      look: { shape: 'square', fill: 'red' }
    })
    expect(parsed.edges[0]!.look).toEqual({ strokeDash: [2, 4] })
    expect(parsed.edgeLines.get('a-b')).toBe(5)
    expect(parse('digraph { a -> ').issues[0]).toMatchObject({ level: 'error' })
  })
  it('names the columns of GraphML files', () => {
    const parsed = parse(
      '<?xml version="1.0"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="d0" for="node" attr.name="name" attr.type="string"/><key id="d1" for="node" attr.name="load" attr.type="int"/><graph edgedefault="undirected"><node id="a"><data key="d0">Ada</data><data key="d1">3</data></node><node id="b"/><edge source="a" target="b"/></graph></graphml>'
    )
    expect(parsed.format).toBe('xml')
    expect(parsed.nodes).toEqual([
      { id: 'a', label: 'Ada', data: { load: 3 } },
      { id: 'b', label: 'b', data: {} }
    ])
    expect(parsed.edges[0]!.directed).toBe(false)
  })
  it('reads GEXF with colors and weights, without the sizes of Gephi', () => {
    const parsed = parse(
      '<gexf xmlns="http://gexf.net/1.3" xmlns:viz="http://gexf.net/1.3/viz" version="1.3"><graph defaultedgetype="directed"><nodes><node id="0" label="Ada"><viz:color r="255" g="0" b="0"/><viz:size value="40"/></node><node id="1" label="Ben"/></nodes><edges><edge id="0" source="0" target="1" weight="2"/></edges></graph></gexf>'
    )
    expect(parsed.nodes[0]!.label).toBe('Ada')
    expect(Object.keys(parsed.nodes[0]!.look!)).toEqual(['fill'])
    expect(parsed.edges[0]!.data).toEqual({ weight: 2 })
  })
  it('keeps the first part of a diagram that is too large', () => {
    const parsed = parse(
      `graph {${Array.from({ length: 3000 }, (_, i) => `n${i} -- m${i};`).join(' ')}}`
    )
    expect(parsed.nodes).toHaveLength(LIMITS.nodes)
    expect(parsed.edges).toHaveLength(1000)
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
