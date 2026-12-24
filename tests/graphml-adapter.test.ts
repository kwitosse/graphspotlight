import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createGraphStore } from '@graphspotlight/core'
import {
  parseGraphMl,
  serializeGraphMl,
  type GraphMlDocument,
  type GraphMlOptions
} from '@graphspotlight/adapter-graphml'
import {
  graphMlCompoundSample,
  graphMlMissingPortSample
} from '../apps/storybook/src/recipes/graphml-exchange.js'
const ns = 'http://graphml.graphdrawing.org/xmlns'
const wrap = (body: string, keys = '') =>
  `<graphml xmlns="${ns}">${keys}<graph id="G" edgedefault="directed">${body}</graph></graphml>`
const key = (id: string, type = 'string', domain = 'node', extra = '') =>
  `<key id="${id}" for="${domain}" attr.type="${type}">${extra}</key>`
const read = (xml: string, options?: GraphMlOptions) => {
  const result = parseGraphMl(xml, options)
  if (!result.ok) throw Error(JSON.stringify(result.issues))
  return result.document
}
const encoded = (document: GraphMlDocument, options?: GraphMlOptions) => {
  const result = serializeGraphMl(document, options)
  if (!result.ok) throw Error(JSON.stringify(result.issues))
  return result.xml
}
describe('GraphML scalar multigraph exchange', () => {
  it('keeps the parser optional and imports public functions without browser globals', () => {
    expect(typeof document).toBe('undefined')
    expect(typeof window).toBe('undefined')
    for (const name of [
      'core',
      'engine',
      'renderer',
      'layouts',
      'interactions',
      'react'
    ]) {
      const manifest = JSON.parse(
        readFileSync(
          new URL(`../packages/${name}/package.json`, import.meta.url),
          'utf8'
        )
      )
      expect(Object.keys(manifest.dependencies ?? {})).not.toContain(
        '@graphspotlight/adapter-graphml'
      )
      expect(Object.keys(manifest.dependencies ?? {})).not.toContain(
        '@federicocarboni/saxe'
      )
    }
    const manifest = JSON.parse(
      readFileSync(
        new URL('../packages/adapter-graphml/package.json', import.meta.url),
        'utf8'
      )
    )
    expect(manifest.dependencies).toEqual({
      '@graphspotlight/core': 'workspace:*',
      '@federicocarboni/saxe': '0.8.0'
    })
    expect(parseGraphMl(wrap('')).ok).toBe(true)
  })
  it('does not execute scalar-record accessors during export', () => {
    const document = read(wrap('<node id="n"/>', key('v'))),
      data = {}
    let calls = 0
    Object.defineProperty(data, 'v', {
      enumerable: true,
      get() {
        calls++
        return 'side effect'
      }
    })
    expect(
      serializeGraphMl({ ...document, graph: { nodes: [{ id: 'n', data }] } })
        .ok
    ).toBe(false)
    expect(calls).toBe(0)
  })
  it('reserves shared-default validation work before visiting an oversized export', () => {
    const document: GraphMlDocument = {
      keys: [
        {
          id: 'v',
          type: 'string',
          domain: 'node',
          defaultValue: 'x'.repeat(1000)
        }
      ],
      edgeDefault: 'directed',
      graphData: {},
      graph: {
        nodes: Array.from({ length: 10000 }, (_, i) => ({ id: 'n' + i }))
      }
    }
    const result = serializeGraphMl(document, { maxTextCharacters: 2000 })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0].code).toBe('GRAPHML_LIMIT')
      expect(result.issues[0].message).toContain('validation text')
    }
  })
  it('rejects raw attribute markup and raw CDATA-end text while preserving their legal reference forms', () => {
    expect(
      parseGraphMl(
        wrap('', '<key id="v" for="node" attr.type="string" attr.name="a<b"/>')
      ).ok
    ).toBe(false)
    const invalid = parseGraphMl(
      wrap('<node id="n"><data key="v">a]]>b</data></node>', key('v'))
    )
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.issues[0].code).toBe('XML_SYNTAX')
    const valid = read(
      wrap(
        '<node id="n"><data key="v">a]]&gt;b</data></node>',
        '<key id="v" for="node" attr.type="string" attr.name="a&lt;b"/>'
      )
    )
    expect(valid.keys[0].name).toBe('a<b')
    expect(valid.graph.nodes[0].data!.v).toBe('a]]>b')
    expect(read(encoded(valid))).toEqual(valid)
  })
  it('normalizes literal attribute whitespace while preserving referenced tab/newline and literal text references', () => {
    const document = read(
      wrap(
        '',
        '<key id="v" for="node" attr.type="string" attr.name="a\tb\nc&#9;d&#10;e"/>'
      )
    )
    expect(document.keys[0].name).toBe('a b c\td\ne')
    expect(read(encoded(document))).toEqual(document)
  })
  it('roundtrips mixed directed/undirected multiedges, self-loops, Unicode and independent node/edge ID namespaces', () => {
    const xml = wrap(
      '<edge id="001" source="001" target="é:β"/><node id="001"/><node id="é:β"/><edge id="second" source="001" target="é:β" directed="false"/><edge id="self" source="é:β" target="é:β"/>'
    )
    const document = read(xml)
    expect(document.graph.nodes.map((n) => n.id)).toEqual(['001', 'é:β'])
    expect(document.graph.edges?.map((e) => e.directed)).toEqual([
      true,
      false,
      true
    ])
    expect(read(encoded(document))).toEqual(document)
    expect(createGraphStore(document.graph).snapshot().edges).toHaveLength(3)
    expect(Object.isFrozen(document.graph.nodes)).toBe(true)
  })
  it('preserves scalar types/defaults, exact signed int64 extrema and signed floating zero', () => {
    const schema =
      key('name') +
      key('enabled', 'boolean', 'all', '<default>1</default>') +
      key('int', 'int') +
      key('long', 'long') +
      key('float', 'float') +
      key('double', 'double')
    const document = read(
      wrap(
        '<node id="n"><data key="name">  x &amp; é😀  </data><data key="int">-2147483648</data><data key="long">-9223372036854775808</data><data key="float">0.1</data><data key="double">-0</data></node><node id="m"><data key="long">9223372036854775807</data></node>',
        schema
      )
    )
    const data = document.graph.nodes[0].data!
    expect(data.name).toBe('  x & é😀  ')
    expect(data.enabled).toBe(true)
    expect(data.int).toBe(-2147483648)
    expect(data.long).toBe('-9223372036854775808')
    expect(document.graph.nodes[1].data!.long).toBe('9223372036854775807')
    expect(data.float).toBe(Math.fround(0.1))
    expect(Object.is(data.double, -0)).toBe(true)
    expect(document.graphData.enabled).toBe(true)
    const roundtrip = read(encoded(document))
    expect(roundtrip).toEqual(document)
    expect(Object.is(roundtrip.graph.nodes[0].data!.double, -0)).toBe(true)
  })
  it('accepts empty graphs/scalars, CDATA, numeric references and normalizes literal XML line endings only', () => {
    expect(read(wrap('')).graph.nodes).toEqual([])
    expect(read('\uFEFF' + wrap('')).graph.nodes).toEqual([])
    const data = read(
      wrap(
        '<node id="n"><data key="s">a\r\nb\rc&#13;<![CDATA[<ok>]]></data></node><node id="e"><data key="s"/></node>',
        key('s')
      )
    ).graph.nodes
    expect(data[0].data!.s).toBe('a\nb\nc\r<ok>')
    expect(data[1].data!.s).toBe('')
  })
  it('uses namespace URI rather than prefix and never fetches schema hints', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><g:graphml xmlns:g="${ns}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="https://example.invalid/external.xsd"><g:graph edgedefault="undirected"><g:node id="n"/><g:edge id="e" source="n" target="n"/></g:graph></g:graphml>`
    const result = parseGraphMl(xml)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.issues[0].code).toBe('SCHEMA_HINT_IGNORED')
      expect(result.document.graph.edges![0].directed).toBe(false)
      expect(encoded(result.document)).not.toContain('example.invalid')
    }
  })
  it.each([
    ['int', '2147483648'],
    ['int', '-2147483649'],
    ['int', '1.2'],
    ['long', '9223372036854775808'],
    ['long', '-9223372036854775809'],
    ['long', '1e3'],
    ['float', '3.5e38'],
    ['double', '1e999'],
    ['double', 'NaN'],
    ['double', 'INF'],
    ['double', '0x10'],
    ['boolean', 'TRUE']
  ])('rejects invalid %s value %s', (type, value) => {
    const result = parseGraphMl(
      wrap(`<node id="n"><data key="v">${value}</data></node>`, key('v', type))
    )
    expect(result.ok).toBe(false)
    expect(result).not.toHaveProperty('document')
  })
  it('does not coerce public long numbers or invent labels/positions/styles', () => {
    const document = read(
      wrap('<node id="n"><data key="v">42</data></node>', key('v', 'long'))
    )
    expect(
      serializeGraphMl({
        ...document,
        graph: { nodes: [{ id: 'n', data: { v: 42 } }] }
      }).ok
    ).toBe(false)
    for (const extra of [
      { label: '' },
      { position: { x: 1, y: 2 } },
      { attributes: { fill: 'red' } }
    ]) {
      const result = serializeGraphMl({
        ...document,
        graph: { nodes: [{ ...document.graph.nodes[0], ...extra }] }
      })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.issues[0].code).toBe('GRAPHML_UNSUPPORTED')
    }
  })
  it('escapes raw strings on export and preserves own prototype-like data keys', () => {
    const document = read(
      wrap(
        '<node id="n"><data key="__proto__">&lt;/data&gt;&lt;evil/&gt;&amp;&quot;</data></node>',
        key('__proto__')
      )
    )
    expect(Object.getPrototypeOf(document.graph.nodes[0].data!)).toBeNull()
    const xml = encoded(document)
    expect(xml).not.toContain('<evil')
    expect(read(xml)).toEqual(document)
    expect(Object.prototype).not.toHaveProperty('evil')
  })
  it.each([
    '<node id="n"><port name="p"/></node>',
    '<node id="n"><graph edgedefault="directed"/></node>',
    '<hyperedge id="h"/>',
    '<locator/>',
    '<node id="n" custom="x"/>',
    '<node id="n"><desc>text</desc></node>',
    '<node id="n"/><edge source="n" target="n"/>',
    '<node id="n"/><edge id="e" source="n" target="n" sourceport="p"/>',
    '<node id="n"><data key="x"><foreign/></data></node>'
  ])(
    'rejects unsupported structure without returning a partial graph: %s',
    (body) => {
      const result = parseGraphMl(wrap(body, key('x')))
      expect(result.ok).toBe(false)
      expect(result).not.toHaveProperty('document')
      if (!result.ok) expect(result.issues[0].code).toBe('GRAPHML_UNSUPPORTED')
    }
  )
  it.each([
    wrap('<node id="n" id="other"/>'),
    `<graphml xmlns="${ns}" xmlns:a="${ns}" xmlns:b="${ns}" a:id="one" b:id="two"><graph edgedefault="directed"/></graphml>`,
    '<g:graphml/>',
    wrap('<node id="n"/>') + wrap(''),
    wrap('') + 'junk',
    wrap('<node id="n">\u0000</node>'),
    wrap('<node id="n"><data key="x">&#0;</data></node>', key('x')),
    wrap('<node id="n"><data key="x">&#xD800;</data></node>', key('x')),
    wrap('<!-- broken--comment -->'),
    wrap('<node id="n">'),
    wrap('<node id=unquoted/>'),
    `<!DOCTYPE graphml SYSTEM "https://example.invalid/entity">${wrap('')}`,
    `<!DOCTYPE graphml [<!ENTITY a "boom">]>${wrap('<node id="n"><data key="x">&a;</data></node>', key('x'))}`,
    wrap('<node id="n"><data key="x">&unknown;</data></node>', key('x')),
    `<?xml version="1.1"?>${wrap('')}`,
    `<?xml version="1.0" encoding="UTF-16"?>${wrap('')}`,
    ` ${'<?xml version="1.0"?>'}${wrap('')}`,
    wrap('') + '<?xml version="1.0"?>'
  ])('fails XML/parser admission case %#', (xml) => {
    expect(parseGraphMl(xml).ok).toBe(false)
  })
  it.each([
    wrap('<node id="n"/><node id="n"/>'),
    wrap('<node id="n"/><edge id="e" source="n" target="missing"/>'),
    wrap('<node id="n"><data key="missing">x</data></node>'),
    wrap(
      '<node id="n"><data key="x">a</data><data key="x">b</data></node>',
      key('x')
    ),
    wrap(
      '<node id="n"><data key="x">a</data></node>',
      key('x', 'string', 'edge')
    ),
    wrap('<node id=" n "/>')
  ])('reports identity/reference errors %#', (xml) => {
    const result = parseGraphMl(xml)
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(['GRAPHML_ID', 'GRAPHML_REFERENCE']).toContain(
        result.issues[0].code
      )
  })
  it('counts defaults before expansion, including graph/all domains', () => {
    const xml = wrap(
      '<node id="n"/><node id="m"/>',
      key('x', 'string', 'all', '<default>x</default>')
    )
    expect(parseGraphMl(xml, { maxDataEntries: 2 }).ok).toBe(false)
    const document = read(xml, { maxDataEntries: 3 })
    expect(serializeGraphMl(document, { maxDataEntries: 2 }).ok).toBe(false)
    expect(serializeGraphMl(document, { maxDataEntries: 3 }).ok).toBe(true)
  })
  it.each([
    ['maxBytes', 16],
    ['maxElements', 2],
    ['maxDepth', 2],
    ['maxNodes', 1],
    ['maxEdges', 1],
    ['maxKeys', 1],
    ['maxDataEntries', 1],
    ['maxTextCharacters', 10],
    ['maxValueCharacters', 2],
    ['maxIdCharacters', 1],
    ['maxAttributes', 1]
  ] as const)(
    'enforces %s before successful materialization',
    (name, limit) => {
      const xml = wrap(
        '<node id="node"><data key="x">long</data><data key="y">long</data></node><node id="other"/><edge id="e" source="node" target="other"/><edge id="f" source="node" target="other"/>',
        key('x') + key('y')
      )
      const document = read(xml),
        options = { [name]: limit }
      expect(parseGraphMl(xml, options).ok).toBe(false)
      expect(serializeGraphMl(document, options).ok).toBe(false)
    }
  )
  it('applies the per-scalar budget independently of attribute lengths on import and export', () => {
    const options = { maxValueCharacters: 1 }
    const document = read(
      wrap('<node id="sample"><data key="x">7</data></node>', key('x', 'int')),
      options
    )
    expect(read(encoded(document, options), options)).toEqual(document)
    expect(
      serializeGraphMl(
        {
          ...document,
          graph: { nodes: [{ id: 'sample', data: { x: 12 } }] }
        },
        options
      )
    ).toMatchObject({ ok: false, issues: [{ code: 'GRAPHML_LIMIT' }] })
  })

  it('roundtrips application-defined geometry and group references as flat typed data', () => {
    const keys = [
      key('x', 'double'),
      key('y', 'double'),
      key('width', 'float'),
      key('height', 'int'),
      key('group'),
      key('application-field')
    ].join('')
    const document = read(
      wrap(
        '<node id="rack"/><node id="card"><data key="x">-5.5</data><data key="y">0</data><data key="width">80.25</data><data key="height">40</data><data key="group">rack</data><data key="application-field">host-defined</data></node>',
        keys
      )
    )
    const card = document.graph.nodes[1]
    expect(card).toEqual({
      id: 'card',
      data: {
        x: -5.5,
        y: 0,
        width: 80.25,
        height: 40,
        group: 'rack',
        'application-field': 'host-defined'
      }
    })
    expect(read(encoded(document))).toEqual(document)
  })

  it('rejects the complete compound document even after reading a valid flat node', () => {
    const result = parseGraphMl(graphMlCompoundSample)
    expect(result).toEqual({
      ok: false,
      issues: [
        {
          code: 'GRAPHML_UNSUPPORTED',
          severity: 'error',
          itemId: 'region-01',
          message: 'Nested graphs are outside the flat GraphML subset.'
        }
      ],
      issuesTruncated: false
    })
  })

  it.each(['sourceport', 'targetport'])(
    'rejects an unresolved %s at the edge without downgrading to a node edge',
    (attribute) => {
      const result = parseGraphMl(
        graphMlMissingPortSample.replace('targetport', attribute)
      )
      expect(result).toMatchObject({
        ok: false,
        issues: [
          {
            code: 'GRAPHML_UNSUPPORTED',
            itemId: 'request',
            message: 'Edge port references are outside the flat GraphML subset.'
          }
        ]
      })
      expect(result).not.toHaveProperty('document')
    }
  )

  it('rejects port declarations at the owning node', () => {
    const result = parseGraphMl(
      wrap('<node id="outside"/><node id="sender"><port name="out"/></node>')
    )
    expect(result).toMatchObject({
      ok: false,
      issues: [
        {
          code: 'GRAPHML_UNSUPPORTED',
          itemId: 'sender',
          message: 'Port declarations are outside the flat GraphML subset.'
        }
      ]
    })
    expect(result).not.toHaveProperty('document')
  })

  it.each([
    { maxBytes: 64 },
    { maxElements: 4 },
    { maxDepth: 3 },
    { maxNodes: 1 }
  ])('keeps budgets in force on the compound sample: %j', (budget) => {
    const result = parseGraphMl(graphMlCompoundSample, budget)
    expect(result).toMatchObject({
      ok: false,
      issues: [{ code: 'GRAPHML_LIMIT' }]
    })
    expect(result).not.toHaveProperty('document')
  })

  it('rejects application group and port metadata on export without returning XML', () => {
    const document = read(
      wrap(
        '<node id="team"/><node id="sender"/><node id="receiver"/>' +
          '<edge id="request" source="sender" target="receiver" directed="true"/>'
      )
    )
    const [team, sender, receiver] = document.graph.nodes
    const [request] = document.graph.edges!
    const nodesWithGroup = [
      team,
      { ...sender, attributes: { groupId: 'team' } },
      receiver
    ]
    const nodesWithPort = [
      team,
      {
        ...sender,
        attributes: { ports: [{ id: 'out', side: 'right' }] }
      },
      receiver
    ]
    const edgesWithPort = [
      { ...request, attributes: { sourcePort: 'out', targetPort: 'missing' } }
    ]
    for (const graph of [
      { ...document.graph, nodes: nodesWithGroup },
      { ...document.graph, nodes: nodesWithPort },
      { ...document.graph, edges: edgesWithPort }
    ]) {
      const result = serializeGraphMl({ ...document, graph })
      expect(result).toMatchObject({
        ok: false,
        issues: [{ code: 'GRAPHML_UNSUPPORTED' }]
      })
      expect(result).not.toHaveProperty('xml')
    }
    expect(read(encoded(document))).toEqual(document)
  })

  it.each([
    [
      '<node id="rack"><graph edgedefault="directed"/></node>',
      'GRAPHML_UNSUPPORTED',
      { itemId: 'rack' }
    ],
    [
      '<node id="card"><data key="size">2</data></node>',
      'GRAPHML_REFERENCE',
      { itemId: 'card', keyId: 'size' }
    ],
    [
      '<node id="card"><data key="shape"><geometry/></data></node>',
      'GRAPHML_UNSUPPORTED',
      { itemId: 'card', keyId: 'shape' }
    ],
    [
      '<node id="card"/><edge id="flow" source="card" target="card" directed="both"/>',
      'GRAPHML_VALUE',
      { itemId: 'flow' }
    ]
  ] as const)(
    'identifies the owning item on rejected input: %s',
    (body, code, context) => {
      const result = parseGraphMl(wrap(body, key('shape')))
      expect(result).toMatchObject({
        ok: false,
        issues: [{ code, ...context }]
      })
      expect(result).not.toHaveProperty('document')
    }
  )

  it('checks UTF-8 bytes rather than only UTF-16 length and reserves a terminal issue slot', () => {
    const xml = wrap(
      '<node id="n"><data key="x">' + '😀'.repeat(20) + '</data></node>',
      key('x')
    )
    expect(parseGraphMl(xml, { maxBytes: xml.length }).ok).toBe(false)
    const failed = parseGraphMl(
      `<graphml xmlns="${ns}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="unused"><graph edgedefault="directed"><port/></graph></graphml>`,
      { maxIssues: 1 }
    )
    expect(failed.ok).toBe(false)
    expect(failed.issues).toHaveLength(1)
    expect(failed.issues[0].severity).toBe('error')
    expect(failed.issuesTruncated).toBe(true)
  })
  it('normalizes only numeric item IDs and rejects invalid XML IDs without renaming', () => {
    const document: GraphMlDocument = {
      keys: [],
      edgeDefault: 'undirected',
      graphData: {},
      graph: {
        nodes: [{ id: 0 }],
        edges: [{ id: 0, source: 0, target: 0, directed: false }]
      }
    }
    const out = serializeGraphMl(document)
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(out.report.normalizedNumericIds).toBe(2)
      const parsed = read(out.xml)
      expect(parsed.graph.nodes[0].id).toBe('0')
      expect(parsed.graph.edges![0].id).toBe('0')
    }
    for (const id of ['', 'space id', 'bad<id', Infinity])
      expect(
        serializeGraphMl({ ...document, graph: { nodes: [{ id }] } }).ok
      ).toBe(false)
  })
  it('handles parser chunks crossing scalar references/Unicode and long text buffers', () => {
    const payload = 'é😀 & < > "\r\n'.repeat(1500)
    const document: GraphMlDocument = {
      keys: [{ id: 'v', domain: 'node', type: 'string' }],
      edgeDefault: 'directed',
      graphData: {},
      graph: { nodes: [{ id: 'n', data: { v: payload } }] }
    }
    expect(read(encoded(document)).graph.nodes[0].data!.v).toBe(payload)
    const large = wrap(
      `<node id="n"><data key="v">${'a'.repeat(70000)}</data></node>`,
      key('v')
    )
    expect(
      read(large, { maxValueCharacters: 100000 }).graph.nodes[0].data!.v
    ).toHaveLength(70000)
  })
  it('rejects unknown export metadata and invalid option ceilings rather than losing extensions', () => {
    const document = read(wrap('<node id="n"/>'))
    expect(
      serializeGraphMl({ ...document, extension: 'proprietary' } as never).ok
    ).toBe(false)
    for (const options of [
      { maxBytes: 8388609 },
      { maxDepth: 0 },
      { maxNodes: NaN },
      { unknown: 1 }
    ])
      expect(parseGraphMl(wrap(''), options as GraphMlOptions).ok).toBe(false)
  })
  it('names the item and key that export rejects', () => {
    const document = read(wrap('<node id="a"/>', key('flag', 'boolean')))
    const issue = (node: GraphMlDocument['graph']['nodes'][number]) =>
      serializeGraphMl({ ...document, graph: { nodes: [node] } }).issues[0]
    expect(issue({ id: 'a', data: { flag: 'yes' } })).toMatchObject({
      code: 'GRAPHML_VALUE',
      itemId: 'a',
      keyId: 'flag'
    })
    expect(issue({ id: 'a', label: 'A' })).toMatchObject({
      code: 'GRAPHML_UNSUPPORTED',
      itemId: 'a'
    })
  })
})
