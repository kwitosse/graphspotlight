import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createGraphStore } from '@graphspotlight/core'
import {
  parseGexf,
  serializeGexf,
  type GexfDocument,
  type GexfOptions
} from '@graphspotlight/adapter-gexf'
import { checkXmlParserAdmission } from './helpers/xml-parser-admission.js'
const ns = 'http://gexf.net/1.3'
const wrap = (nodes = '', edges = '', schema = '', attrs = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><gexf xmlns="${ns}" version="1.3"><graph ${attrs}>${schema}<nodes>${nodes}</nodes><edges>${edges}</edges></graph></gexf>`
const definition = (id: string, type = 'string', domain = 'node', extra = '') =>
  `<attributes class="${domain}"><attribute id="${id}" title="${id}" type="${type}">${extra}</attribute></attributes>`
const read = (xml: string, options?: GexfOptions) => {
  const result = parseGexf(xml, options)
  if (!result.ok) throw Error(JSON.stringify(result.issues))
  return result.document
}
const encoded = (doc: GexfDocument, options?: GexfOptions) => {
  const result = serializeGexf(doc, options)
  if (!result.ok) throw Error(JSON.stringify(result.issues))
  return result.xml
}
const nodes = '<node id="a"/><node id="b"/>'
const rich = () =>
  wrap(
    nodes,
    '<edge id="e1" source="a" target="b" kind="http" weight="-0"/><edge id="e2" source="a" target="b" kind="queue"/><edge id="e3" source="b" target="a" kind="reverse"/>',
    definition('team', 'string', 'node', '<default>service</default>') +
      definition(
        'requests',
        'long',
        'edge',
        '<default>9223372036854775807</default>'
      ),
    'defaultedgetype="directed"'
  )
describe('bounded static GEXF exchange', () => {
  it('shares the admitted pinned parser in the standard unit gate and stays optional/SSR-safe', () => {
    expect(typeof window).toBe('undefined')
    expect(typeof document).toBe('undefined')
    expect(checkXmlParserAdmission()).toMatchObject({
      parser: '@federicocarboni/saxe@0.8.0',
      rejected: 21,
      chunkSizes: 5,
      nodeWithoutDom: true
    })
    for (const name of ['adapter-graphml', 'adapter-gexf']) {
      const json = JSON.parse(
        readFileSync(
          new URL(`../packages/${name}/package.json`, import.meta.url),
          'utf8'
        )
      )
      expect(json.dependencies['@federicocarboni/saxe']).toBe('0.8.0')
    }
    for (const name of [
      'core',
      'engine',
      'renderer',
      'layouts',
      'interactions',
      'react'
    ]) {
      const json = JSON.parse(
        readFileSync(
          new URL(`../packages/${name}/package.json`, import.meta.url),
          'utf8'
        )
      )
      expect(Object.keys(json.dependencies ?? {})).not.toContain(
        '@graphspotlight/adapter-gexf'
      )
      expect(Object.keys(json.dependencies ?? {})).not.toContain(
        '@federicocarboni/saxe'
      )
    }
  })
  it('roundtrips static typed mixed multigraphs with kinds, weights and original IDs', () => {
    const doc = read(rich()),
      again = read(encoded(doc))
    expect(again).toEqual(doc)
    expect(doc.edgeDefault).toBe('directed')
    expect(Object.is(doc.edgeMetadata.e1.weight, -0)).toBe(true)
    expect(doc.edgeMetadata.e2).toEqual({ kind: 'queue' })
    expect(doc.graph.edges![0].data!.requests).toBe('9223372036854775807')
    expect(doc.graph.nodes[0].data!.team).toBe('service')
    expect(Object.isFrozen(doc.graph.nodes[0].data)).toBe(true)
    expect(Object.isFrozen(doc)).toBe(true)
    expect(createGraphStore(doc.graph).snapshot().edges).toHaveLength(3)
  })
  it('supports an empty graph, omitted static mode and default undirected direction', () => {
    expect(read(wrap()).graph).toEqual({ nodes: [], edges: [] })
    const doc = read(wrap(nodes, '<edge id="0" source="a" target="b"/>'))
    expect(doc.edgeDefault).toBe('undirected')
    expect(doc.graph.edges![0].directed).toBe(false)
    expect(read(encoded(doc))).toEqual(doc)
  })
  it('retains empty/zero/leading-zero IDs and disjoint node/edge/schema namespaces', () => {
    const doc = read(
      wrap(
        '<node id=""/><node id="00"/>',
        '<edge id="" source="" target="00"/>',
        definition('', 'boolean', 'node', '<default>1</default>') +
          definition('', 'integer', 'edge', '<default>+0007</default>')
      )
    )
    expect(doc.graph.nodes[0].data!['']).toBe(true)
    expect(doc.graph.edges![0].data!['']).toBe('7')
    expect(read(encoded(doc))).toEqual(doc)
    const result = serializeGexf({
      ...doc,
      graph: { nodes: [{ id: 0 }], edges: [{ id: 0, source: 0, target: '0' }] },
      edgeMetadata: {}
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.report.normalizedNumericIds).toBe(3)
      expect(read(result.xml).graph.nodes[0].id).toBe('0')
    }
  })
  it('applies scalar and identifier limits independently on import and export', () => {
    const scalar = 'a'.repeat(65)
    const options = { maxIdCharacters: 64, maxValueCharacters: 65 }
    const schema = definition('note', 'string', 'edge')
    const edge =
      '<edge id="link" source="a" target="b"><attvalues><attvalue for="note" value="' +
      scalar +
      '"/></attvalues></edge>'
    const xml = wrap(nodes, edge, schema)
    const doc = read(xml, options)
    expect(doc.graph.edges?.[0].data?.note).toBe(scalar)
    expect(read(encoded(doc, options), options)).toEqual(doc)

    const valueLimit = { maxIdCharacters: 128, maxValueCharacters: 64 }
    for (const result of [
      parseGexf(xml, valueLimit),
      serializeGexf(doc, valueLimit)
    ])
      expect(result).toMatchObject({
        ok: false,
        issues: [expect.objectContaining({ code: 'GEXF_LIMIT' })]
      })

    const largeId = 'i'.repeat(65)
    const graph = { nodes: [{ id: largeId }], edges: [] }
    const longId = wrap('<node id="' + largeId + '"/>')
    for (const result of [
      parseGexf(longId, options),
      serializeGexf({ ...doc, graph, edgeMetadata: {} }, options)
    ])
      expect(result).toMatchObject({
        ok: false,
        issues: [expect.objectContaining({ code: 'GEXF_LIMIT' })]
      })
  })
  it('allocates missing edge IDs globally after explicit IDs and exports stable canonical IDs', () => {
    const result = parseGexf(
      wrap(
        nodes,
        '<edge source="a" target="b" kind="x"/><edge id="gexf:edge:0" source="a" target="b" kind="y"/><edge source="b" target="a" kind="z"/>',
        '',
        'defaultedgetype="directed"'
      )
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.generatedEdgeIds).toEqual([
      { ordinal: 0, id: 'gexf:edge:1' },
      { ordinal: 2, id: 'gexf:edge:2' }
    ])
    const again = parseGexf(encoded(result.document))
    expect(again.ok).toBe(true)
    if (again.ok) {
      expect(again.document).toEqual(result.document)
      expect(again.report.generatedEdgeIds).toEqual([])
    }
  })
  it('accepts distinct undirected/reverse/self kinds and explicit direction overrides', () => {
    const doc = read(
      wrap(
        nodes,
        '<edge id="x" source="b" target="a" kind="x"/><edge id="y" source="a" target="b" kind="y" type="directed"/><edge id="z" source="a" target="a"/>'
      )
    )
    expect(doc.graph.edges!.map((e) => e.directed)).toEqual([
      false,
      true,
      false
    ])
    expect(read(encoded(doc))).toEqual(doc)
  })
  it.each([
    '<edge id="x" source="a" target="b"/><edge id="y" source="a" target="b"/>',
    '<edge id="x" source="a" target="b" kind="x"/><edge id="y" source="a" target="b"/>',
    '<edge id="x" source="a" target="b" kind="same"/><edge id="y" source="b" target="a" kind="same"/>',
    '<edge id="x" source="a" target="b" kind="same"/><edge id="y" source="b" target="a" kind="same" type="directed"/>',
    '<edge id="x" source="a" target="a" kind="same"/><edge id="y" source="a" target="a" kind="same"/>'
  ])(
    'imports ambiguous parallel slots, but does not invent kinds on export %#',
    (edges) => {
      const result = parseGexf(wrap(nodes, edges))
      expect(result).toMatchObject({
        ok: true,
        issues: [{ code: 'GEXF_UNSUPPORTED', severity: 'info' }]
      })
      if (!result.ok) return
      expect(result.document.graph.edges).toHaveLength(2)
      expect(serializeGexf(result.document)).toMatchObject({
        ok: false,
        issues: [{ code: 'GEXF_UNSUPPORTED', itemId: expect.any(String) }]
      })
    }
  )
  it('retains metadata and XML-normalized token labels but preserves scalar string whitespace', () => {
    const xml = wrap(
      '<node id="a" label=" a&#x9;  b "><attvalues><attvalue for="s" value="a&#x9;&#xA;b &amp; &lt; &#x1f680;"/></attvalues></node>',
      '',
      definition('s')
    ).replace(
      '<graph ',
      '<meta lastmodifieddate="2024-02-29"><creator>A &amp; B</creator><description><![CDATA[ x < y ]]></description><keywords>x</keywords></meta><graph '
    )
    const result = parseGexf(xml)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.normalizedTokens).toBe(1)
    expect(result.document.graph.nodes[0].label).toBe('a b')
    expect(result.document.graph.nodes[0].data!.s).toBe('a\t\nb & < 🚀')
    expect(read(encoded(result.document))).toEqual(result.document)
    expect(encoded(result.document)).toContain('&#9;')
  })
  it.each([
    ['integer', '+000123', '123'],
    ['integer', '-000', '0'],
    ['integer', '9'.repeat(200), '9'.repeat(200)],
    ['long', '-9223372036854775808', '-9223372036854775808'],
    ['boolean', '0', false],
    ['float', '0.1', Math.fround(0.1)],
    ['double', '-0', -0]
  ])(
    'handles declared scalar %s/%s exactly within the model',
    (type, value, expected) => {
      const doc = read(
        wrap(
          '<node id="a"/>',
          '',
          definition('v', String(type), 'node', `<default>${value}</default>`)
        )
      )
      expect(doc.graph.nodes[0].data!.v).toBe(expected)
      expect(read(encoded(doc))).toEqual(doc)
    }
  )
  it.each([
    ['long', '9223372036854775808'],
    ['long', '-9223372036854775809'],
    ['integer', '1.5'],
    ['boolean', 'yes'],
    ['float', '1e100'],
    ['double', 'NaN'],
    ['double', 'INF']
  ])('rejects invalid scalar %s/%s', (type, value) => {
    expect(
      parseGexf(
        wrap(
          '<node id="a"/>',
          '',
          definition('v', type, 'node', `<default>${value}</default>`)
        )
      ).ok
    ).toBe(false)
  })
  it.each([
    'liststring',
    'biginteger',
    'bigdecimal',
    'short',
    'byte',
    'char',
    'anyURI'
  ])('keeps values of the type %s as text and says so', (type) => {
    const result = parseGexf(
      wrap(
        '<node id="a"/>',
        '',
        definition('v', type, 'node', '<default>1|2</default>')
      )
    )
    expect(result).toMatchObject({
      ok: true,
      document: {
        attributes: [{ id: 'v', type: 'string', defaultValue: '1|2' }],
        graph: { nodes: [{ data: { v: '1|2' } }] }
      },
      issues: [{ code: 'GEXF_UNSUPPORTED', severity: 'info', keyId: 'v' }]
    })
  })
  it('keeps prototype-like schema/record keys as own scalar data', () => {
    const doc = read(
      wrap(
        '<node id="__proto__"/>',
        '<edge id="__proto__" source="__proto__" target="__proto__"/>',
        definition('__proto__', 'string', 'node', '<default>safe</default>')
      )
    )
    expect(Object.getPrototypeOf(doc.graph.nodes[0].data)).toBe(null)
    expect(doc.graph.nodes[0].data!.__proto__).toBe('safe')
    expect(read(encoded(doc))).toEqual(doc)
  })
  it.each([
    (x: string) => x.replace('version="1.3"', 'version="2.0"'),
    (x: string) => x.replace('<graph ', '<graph mode="dynamic" '),
    (x: string) => x.replace('<graph ', '<graph mode="slice" '),
    (x: string) => x.replace('<graph ', '<graph start="0" '),
    (x: string) => x.replace('<graph ', '<graph idtype="date" '),
    (x: string) => x.replace('<node id="a"', '<node pid="b" id="a"'),
    (x: string) =>
      x.replace(
        '<node id="a"/>',
        '<node id="a"><parents><parent for="b"/></parents></node>'
      ),
    (x: string) => x.replace('<node id="a"/>', '<node id="a"><nodes/></node>'),
    (x: string) => x.replace('<graph ', '<graph defaultedgetype="mutual" '),
    (x: string) => x.replace('</graph>', '<vendor/></graph>'),
    (x: string) => x.replace('<node id="a"/>', '<node id="a"><spells/></node>')
  ])(
    'rejects unsupported context without successful partial data %#',
    (transform) => {
      const result = parseGexf(transform(wrap(nodes)))
      expect(result.ok).toBe(false)
      expect(result).not.toHaveProperty('document')
    }
  )
  it('imports a graph that declares extensions or integer IDs and says so', () => {
    const plain = read(wrap(nodes))
    for (const [from, to, notices] of [
      ['<gexf ', '<gexf xmlns:viz="http://gexf.net/1.3/viz" ', 0],
      ['<gexf ', '<gexf xmlns:v="https://example.invalid/v" ', 1],
      ['<graph ', '<graph idtype="integer" ', 1]
    ] as const) {
      const result = parseGexf(wrap(nodes).replace(from, to))
      expect(result).toMatchObject({ ok: true, document: plain })
      expect(result.issues).toHaveLength(notices)
    }
  })
  it.each([
    '<node id="a"/><node id="a"/>',
    '<node/>',
    '<node id="a"><attvalues><attvalue for="missing" value="x"/></attvalues></node>',
    '<node id="a"><attvalues><attvalue for="s" value="x"/><attvalue for="s" value="y"/></attvalues></node>'
  ])('rejects invalid IDs/schema references %#', (badNodes) => {
    expect(parseGexf(wrap(badNodes, '', definition('s'))).ok).toBe(false)
  })
  it('rejects duplicate schema/edge IDs, unknown endpoints and lying count hints', () => {
    for (const xml of [
      wrap(nodes, '', definition('s') + definition('s')),
      wrap(
        nodes,
        '<edge id="e" source="a" target="b"/><edge id="e" source="b" target="a"/>'
      ),
      wrap(nodes, '<edge id="e" source="missing" target="b"/>'),
      wrap(nodes).replace('<nodes>', '<nodes count="3">')
    ])
      expect(parseGexf(xml).ok).toBe(false)
  })
  it('supports prefixed namespaces/BOM/chunk boundaries while rejecting XML lexical violations', () => {
    const xml = wrap(
      '<node id="a"><attvalues><attvalue for="s" value="' +
        'x'.repeat(3980) +
        '🚀 &amp; safe"/></attvalues></node>',
      '',
      definition('s')
    )
    expect(
      read(
        '\ufeff' +
          xml
            .replace('<gexf xmlns=', '<q:gexf xmlns:q=')
            .replace('</gexf>', '</q:gexf>')
            .replace(
              /<(\/?)(graph|nodes|node|edges|attributes|attribute|attvalues|attvalue)(?=[ >\x2f])/g,
              '<$1q:$2'
            ),
        { maxIdCharacters: 4096 }
      )
    ).toBeDefined()
    for (const invalid of [
      '<r/>',
      '<!DOCTYPE gexf SYSTEM "https://example.invalid/x">' + wrap(),
      wrap().replace('<graph ', '<?custom x?><graph '),
      wrap('<node id="x<y"/>'),
      wrap().replace('</graph>', 'a]]>b</graph>'),
      wrap('<node id="a" label="&#0;"/>'),
      wrap().slice(0, -2)
    ])
      expect(parseGexf(invalid).ok).toBe(false)
  })
  it('reports inert schema hints and preserves the terminal error when issue capacity is full', () => {
    const xml = wrap().replace(
        '<gexf ',
        '<gexf xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://gexf.net/1.3 ignored" '
      ),
      ok = parseGexf(xml)
    expect(ok.ok).toBe(true)
    expect(ok.issues[0].code).toBe('SCHEMA_HINT_IGNORED')
    const bad = parseGexf(xml.replace('<nodes>', '<vendor>'), { maxIssues: 1 })
    expect(bad.ok).toBe(false)
    expect(bad.issues[0].severity).toBe('error')
    expect(bad.issuesTruncated).toBe(true)
  })
  it.each([
    'maxBytes',
    'maxElements',
    'maxDepth',
    'maxNodes',
    'maxEdges',
    'maxKeys',
    'maxDataEntries',
    'maxTextCharacters',
    'maxValueCharacters',
    'maxIdCharacters',
    'maxAttributes'
  ] as const)('enforces parse/export limit %s', (name) => {
    expect(parseGexf(rich(), { [name]: 1 }).ok).toBe(false)
    expect(serializeGexf(read(rich()), { [name]: 1 }).ok).toBe(false)
  })
  it('bounds default expansion including long shared strings before retaining a large cross product', () => {
    const xml = wrap(
      nodes,
      '',
      definition(
        'x',
        'string',
        'node',
        '<default>' + 'x'.repeat(2000) + '</default>'
      )
    )
    expect(parseGexf(xml, { maxTextCharacters: 3500 }).ok).toBe(false)
    expect(parseGexf(xml, { maxDataEntries: 1 }).ok).toBe(false)
    const doc = read(xml)
    expect(read(encoded(doc))).toEqual(doc)
  })
  it('rejects invalid options and data accessors without invoking them or caller serializers', () => {
    const getter = vi.fn(() => 1),
      opt = {}
    Object.defineProperty(opt, 'maxBytes', { get: getter })
    expect(parseGexf(wrap(), opt).ok).toBe(false)
    expect(getter).not.toHaveBeenCalled()
    for (const opt of [
      { maxBytes: 8388609 },
      { maxIssues: 0 },
      { maxDepth: Infinity },
      { unknown: 1 },
      null
    ])
      expect(parseGexf(wrap(), opt as GexfOptions).ok).toBe(false)
    const doc = read(wrap('<node id="a"/>')),
      node = { id: 'a' }
    Object.defineProperty(node, 'data', { get: getter })
    expect(serializeGexf({ ...doc, graph: { nodes: [node] } }).ok).toBe(false)
    expect(getter).not.toHaveBeenCalled()
    const json = vi.fn(() => '<unsafe/>'),
      iterator = vi.fn(() => {
        throw Error('iterator')
      })
    const callerNodes = [{ id: 'a' }]
    Object.defineProperty(callerNodes, Symbol.iterator, { value: iterator })
    Object.defineProperty(callerNodes, 'toJSON', { get: json })
    expect(
      serializeGexf({ ...doc, graph: { nodes: callerNodes }, edgeMetadata: {} })
        .ok
    ).toBe(true)
    expect(json).not.toHaveBeenCalled()
    expect(iterator).not.toHaveBeenCalled()
  })
  it('rejects unrepresentable export fields, nested data and missing parallel kinds atomically', () => {
    const doc = read(rich()),
      before = encoded(doc)
    for (const bad of [
      { ...doc, graph: { nodes: [{ id: 'a', position: { x: 1, y: 2 } }] } },
      {
        ...doc,
        graph: { nodes: [{ id: 'a', data: { team: { nested: true } } }] }
      },
      { ...doc, edgeMetadata: {} },
      { ...doc, edgeMetadata: { missing: { kind: 'x' } } },
      { ...doc, meta: { lastmodifieddate: '2023-02-29' } },
      { ...doc, unknown: true }
    ])
      expect(serializeGexf(bad as GexfDocument).ok).toBe(false)
    expect(
      serializeGexf({ ...doc, unknown: true } as GexfDocument).issues[0].code
    ).toBe('GEXF_UNSUPPORTED')
    expect(encoded(doc)).toBe(before)
  })
  it('classifies valid hierarchical containers as unsupported rather than malformed static input', () => {
    for (const child of ['nodes', 'edges']) {
      const result = parseGexf(wrap(`<node id="a"><${child}/></node>`))
      expect(result.ok).toBe(false)
      expect(result.issues[0].code).toBe('GEXF_UNSUPPORTED')
    }
  })
  it.each(
    Object.entries({
      maxBytes: 8388608,
      maxElements: 250000,
      maxDepth: 16,
      maxNodes: 20000,
      maxEdges: 50000,
      maxKeys: 512,
      maxDataEntries: 250000,
      maxTextCharacters: 4194304,
      maxValueCharacters: 131072,
      maxIdCharacters: 4096,
      maxAttributes: 64,
      maxIssues: 1000
    })
  )('permits the hard ceiling and rejects larger %s', (name, ceiling) => {
    expect(parseGexf(wrap(), { [name]: ceiling }).ok).toBe(true)
    expect(parseGexf(wrap(), { [name]: ceiling + 1 }).ok).toBe(false)
    expect(serializeGexf(read(wrap()), { [name]: ceiling + 1 }).ok).toBe(false)
  })
  it('caps retained diagnostics even for an app-owned record inspection error', () => {
    const bad = new Proxy(
        {},
        {
          getPrototypeOf() {
            throw Error('x'.repeat(2000))
          }
        }
      ),
      result = serializeGexf(bad as GexfDocument)
    expect(result.ok).toBe(false)
    expect(result.issues[0].message).toHaveLength(1024)
    expect(result.issuesTruncated).toBe(true)
  })
  it('names the item and attribute of a rejected value', () => {
    const issue = (nodes: string, edges = '', schema = '') =>
      parseGexf(wrap(nodes, edges, schema)).issues[0]
    const flag = definition('flag', 'boolean')
    const value = '<attvalues><attvalue for="flag" value="maybe"/></attvalues>'
    expect(
      issue(`<node id="a"/><node id="b">${value}</node>`, '', flag)
    ).toMatchObject({ code: 'GEXF_VALUE', itemId: 'b', keyId: 'flag' })
    expect(issue('<node id="a"><parents/></node>')).toMatchObject({
      code: 'GEXF_UNSUPPORTED',
      itemId: 'a'
    })
    expect(
      issue(nodes, '<edge id="e" source="a" target="b" weight="heavy"/>')
    ).toMatchObject({ code: 'GEXF_VALUE', itemId: 'e' })
    expect(
      issue('', '', definition('n', 'long', 'node', '<default>x</default>'))
    ).toMatchObject({ code: 'GEXF_VALUE', keyId: 'n' })

    const document = read(wrap('<node id="a"/>', '', flag))
    expect(
      serializeGexf({
        ...document,
        graph: { nodes: [{ id: 'a', data: { flag: 'yes' } }] }
      }).issues[0]
    ).toMatchObject({ code: 'GEXF_VALUE', itemId: 'a', keyId: 'flag' })
  })
})
