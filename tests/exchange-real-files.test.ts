import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  parseGexf,
  serializeGexf,
  type GexfDocument
} from '@graphspotlight/adapter-gexf'
import {
  parseGraphMl,
  serializeGraphMl,
  type GraphMlDocument
} from '@graphspotlight/adapter-graphml'

const file = (name: string) =>
  readFileSync(new URL(`./fixtures/exchange/${name}`, import.meta.url), 'utf8')
function success<T extends { ok: boolean }>(
  result: T
): Extract<T, { ok: true }> {
  if (!result.ok) throw Error(JSON.stringify(result))
  return result as Extract<T, { ok: true }>
}
const messages = (result: { issues: readonly { message: string }[] }) =>
  result.issues.map(({ message }) => message).join('\n')
const graphml = (body: string, keys = '', attributes = '') =>
  `<graphml xmlns="http://graphml.graphdrawing.org/xmlns" ${attributes}>${keys}<graph edgedefault="directed">${body}</graph></graphml>`
const gexf = (nodes: string, edges = '', schema = '') =>
  `<gexf xmlns="http://gexf.net/1.3" xmlns:viz="http://gexf.net/1.3/viz" version="1.3"><graph>${schema}<nodes>${nodes}</nodes><edges>${edges}</edges></graph></gexf>`

describe('GraphML files from other tools', () => {
  it('imports a NetworkX multigraph with spaces, repeated keys and nan', () => {
    const result = success(parseGraphMl(file('networkx-multigraph.graphml')))
    const { nodes, edges } = result.document.graph
    expect(nodes.map(({ id }) => id)).toEqual(['New York', 'Paris, FR', '3'])
    expect(nodes[0]!.data).toEqual({ d2: 8.4, d3: false, d4: 'NYC' })
    expect(edges!.map(({ id }) => id)).toEqual([
      '0',
      '1',
      'graphml:edge:0',
      'graphml:edge:1'
    ])
    expect(edges![3]!.data).toEqual({})
    expect(result.report.generatedEdgeIds).toEqual([
      { ordinal: 2, id: 'graphml:edge:0', originalId: '0' },
      { ordinal: 3, id: 'graphml:edge:1', originalId: '0' }
    ])
    expect(result.issues.every(({ severity }) => severity === 'info')).toBe(
      true
    )
    expect(result.issues).toContainEqual({
      code: 'GRAPHML_VALUE',
      severity: 'info',
      message: 'Left out the value nan, which is not a finite number.',
      itemId: 'graphml:edge:1',
      keyId: 'd7'
    })
    const output = success(serializeGraphMl(result.document))
    expect(output.issues).toMatchObject([
      { code: 'GRAPHML_ID', severity: 'info', itemId: 'New York' }
    ])
    expect(success(parseGraphMl(output.xml)).document).toEqual(result.document)
  })

  it('imports igraph edges without IDs, the same way every time', () => {
    const result = success(parseGraphMl(file('igraph.graphml')))
    expect(result.document.graph.edges!.map(({ id }) => id)).toEqual([
      'graphml:edge:0',
      'graphml:edge:1',
      'graphml:edge:2'
    ])
    expect(parseGraphMl(file('igraph.graphml'))).toEqual(result)
    const output = success(serializeGraphMl(result.document))
    const again = success(parseGraphMl(output.xml))
    expect(again.document).toEqual(result.document)
    expect(again.report.generatedEdgeIds).toEqual([])
    expect(createGraphStore(result.document.graph).getEdges()).toHaveLength(3)
  })

  it('never gives a generated ID that the file uses later', () => {
    const { document } = success(
      parseGraphMl(
        graphml(
          '<node id="n"/><edge source="n" target="n"/><edge id="graphml:edge:0" source="n" target="n"/><edge source="n" target="n"/>'
        )
      )
    )
    expect(document.graph.edges!.map(({ id }) => id)).toEqual([
      'graphml:edge:1',
      'graphml:edge:0',
      'graphml:edge:2'
    ])
  })

  it('reads labels, geometry and colors from yEd and names the rest', () => {
    const result = success(parseGraphMl(file('yed.graphml')))
    const [first, second] = result.document.graph.nodes
    expect(first).toEqual({
      id: 'n0',
      label: 'API & Gateway',
      position: { x: 140, y: -40 },
      attributes: {
        'graphora:nodeSize': { width: 80, height: 40 },
        'graphora:style': {
          fill: '#FFCC00',
          stroke: '#000000',
          strokeWidth: 2,
          shape: 'rounded-rect'
        }
      },
      data: { d2: 'https://example.invalid/api' }
    })
    expect(second).not.toHaveProperty('label')
    expect(second!.position).toEqual({ x: 15, y: 15 })
    expect(result.document.graph.edges![0]).toEqual({
      id: 'e0',
      source: 'n0',
      target: 'n1',
      directed: true,
      label: 'reads',
      attributes: { 'graphora:style': { stroke: '#808080', strokeWidth: 1.5 } },
      data: {}
    })
    // Extension keys are not scalar data and stay out of the schema.
    expect(result.document.keys.map(({ id }) => id)).toEqual(['d0', 'd2'])
    const text = messages(result)
    for (const skipped of [
      'yfiles-common/1.0/java',
      'portgraphics',
      'extension data in <graphml>',
      'GenericNode',
      '<Path>',
      '<Point> in <Path>',
      '<Arrows>',
      '<BendStyle>',
      '<LabelModel> in <NodeLabel>',
      'line type "dashed"',
      '<Fill> without a visible color',
      'label placement'
    ])
      expect(text).toContain(skipped)
    expect(
      result.issues.find(({ message }) => message.includes('GenericNode'))
    ).toMatchObject({ itemId: 'n1' })
    expect(
      createGraphStore(result.document.graph).getNode('n0')?.position
    ).toEqual({ x: 140, y: -40 })
    // The scalar writer has no place for them, so it says so instead of dropping.
    expect(serializeGraphMl(result.document)).toMatchObject({
      ok: false,
      issues: [{ code: 'GRAPHML_UNSUPPORTED', itemId: 'n0' }]
    })
  })

  it('names skipped attributes, descriptions, untyped and structured data', () => {
    const result = success(
      parseGraphMl(
        graphml(
          '<desc>notes</desc><node id="n" labels=":Person"><v:tag><v:deep/></v:tag><data key="free">text</data><data key="list"><v:List/></data></node>',
          '<key id="free" for="node"/><key id="list" for="node"/>',
          'xmlns:v="urn:vendor"'
        )
      )
    )
    expect(result.document.graph.nodes[0]!.data).toEqual({ free: 'text' })
    const named = result.issues.map(({ message, itemId, keyId }) => [
      message,
      itemId,
      keyId
    ])
    expect(named).toEqual([
      [
        'Content in the namespace "urn:vendor" is not imported.',
        undefined,
        undefined
      ],
      ['The key has no attr.type and is read as string.', undefined, 'free'],
      ['The key has no attr.type and is read as string.', undefined, 'list'],
      ['Skipped <desc> in <graph>.', undefined, undefined],
      ['Skipped attribute labels on <node>.', 'n', undefined],
      ['Skipped <v:tag> in <node>.', 'n', undefined],
      ['Skipped <v:List> in <data>.', 'n', 'list']
    ])
    expect(parseGraphMl(file('yed.graphml'), { maxIssues: 3 })).toMatchObject({
      ok: true,
      issues: { length: 3 },
      issuesTruncated: true
    })
  })

  it('does not replace a left-out value with the default of its key', () => {
    const key = (type: string) =>
      `<key id="v" for="node" ${type}><default>1</default></key>`
    for (const xml of [
      graphml(
        '<node id="n"><data key="v">NaN</data></node>',
        key('attr.type="double"')
      ),
      graphml(
        '<node id="n"><data key="v"><x:a xmlns:x="urn:x"/></data></node>',
        key('')
      )
    ])
      expect(parseGraphMl(xml)).toMatchObject({
        ok: false,
        issues: [{ severity: 'error', itemId: 'n', keyId: 'v' }]
      })
  })

  it('keeps every budget for skipped content', () => {
    const deep = graphml(
      `<node id="n">${'<x:a>'.repeat(6)}${'</x:a>'.repeat(6)}</node>`,
      '',
      'xmlns:x="urn:x"'
    )
    for (const [xml, options] of [
      [deep, {}],
      [deep, { maxDepth: 16, maxElements: 8 }],
      [file('yed.graphml'), { maxTextCharacters: 1000 }],
      [file('yed.graphml'), { maxAttributes: 16 }],
      [file('yed.graphml'), { maxKeys: 5 }]
    ] as const)
      expect(parseGraphMl(xml, options)).toMatchObject({
        ok: false,
        issues: expect.arrayContaining([
          expect.objectContaining({ code: 'GRAPHML_LIMIT' })
        ])
      })
    expect(parseGraphMl(deep, { maxDepth: 16 }).ok).toBe(true)
  })
})

describe('GEXF files from other tools', () => {
  it('imports a Gephi export with positions, sizes and colors', () => {
    const result = success(parseGexf(file('gephi.gexf')))
    const { nodes, edges } = result.document.graph
    expect(nodes[0]).toEqual({
      id: '11',
      label: 'Valjean',
      position: { x: -87.93029, y: 6.8120565 },
      attributes: { 'graphora:style': { fill: '#f55b5b', radius: 100 } },
      data: { modularity_class: '1', tags: '[lead, convict]' }
    })
    expect(nodes[1]!.attributes).toEqual({
      'graphora:style': { fill: 'rgba(91, 245, 91, 0.6)', radius: 61.600006 }
    })
    expect(edges![0]!.attributes).toEqual({
      'graphora:style': { stroke: '#999999', strokeWidth: 1.5 }
    })
    expect(result.document.meta!.lastmodifieddate).toBe('2026-03-20')
    const text = messages(result)
    for (const changed of [
      'http://gexf.net/1.3',
      'lastmodifieddate',
      '"liststring" are kept as text',
      'Left out the value NaN',
      'z coordinate'
    ])
      expect(text).toContain(changed)
    const output = success(serializeGexf(result.document))
    expect(output.xml).toContain('xmlns:viz="http://gexf.net/1.3/viz"')
    const again = success(parseGexf(output.xml))
    expect(again.document).toEqual(result.document)
    expect(again.issues).toEqual([])
  })

  it('imports GEXF 1.2 from NetworkX', () => {
    const viz = success(parseGexf(file('networkx-viz.gexf')))
    expect(viz.document.graph.nodes[1]).toEqual({
      id: '1',
      label: 'n1',
      position: { x: 1.5, y: -2 },
      attributes: {
        'graphora:style': {
          fill: 'rgba(10, 20, 30, 0.5)',
          radius: 6.5,
          shape: 'circle'
        }
      },
      data: {}
    })
    expect(viz.issues).toContainEqual(
      expect.objectContaining({
        message: 'Skipped the edge shape "dotted".',
        itemId: '0'
      })
    )
    expect(messages(viz)).toContain('Read as GEXF 1.2.')

    const multi = success(parseGexf(file('networkx-multigraph.gexf')))
    expect(multi.document.graph.edges).toHaveLength(4)
    expect(multi.document.edgeMetadata['3']).toEqual({})
    expect(messages(multi)).toContain('Parallel edge without its own kind')
    expect(serializeGexf(multi.document).ok).toBe(false)
    const edgeMetadata = Object.fromEntries(
      multi.document.graph.edges!.map(({ id }) => [id, { kind: String(id) }])
    )
    const output = success(serializeGexf({ ...multi.document, edgeMetadata }))
    expect(success(parseGexf(output.xml)).document.graph).toEqual(
      multi.document.graph
    )
  })

  it('names invalid or repeated visual values and keeps the first', () => {
    const { document, issues } = success(
      parseGexf(
        gexf(
          '<node id="a"><viz:color r="0" g="0" b="256"/><viz:size value="2"/><viz:size value="9"/><viz:position x="nan" y="0"/><viz:shape value="image" uri="x.png"/><viz:glow/></node>'
        )
      )
    )
    expect(document.graph.nodes[0]).toEqual({
      id: 'a',
      attributes: { 'graphora:style': { radius: 2 } },
      data: {}
    })
    expect(issues.map(({ message }) => message)).toEqual([
      'Skipped an unsupported or repeated <viz:color>.',
      'Skipped an unsupported or repeated <viz:size>.',
      'Skipped an incomplete or repeated <viz:position>.',
      'Skipped attribute uri on <viz:shape>.',
      'Skipped an unsupported or repeated <viz:shape>.',
      'Skipped <viz:glow> in <node>.'
    ])
    expect(issues.every(({ itemId }) => itemId === 'a')).toBe(true)
  })

  it('exports only visual values that GEXF can hold', () => {
    const { document } = success(parseGexf(gexf('<node id="a"/>')))
    const write = (node: object) =>
      serializeGexf({
        ...document,
        graph: { nodes: [{ id: 'a', ...node }] }
      } as GexfDocument)
    expect(write({ position: null, attributes: {} }).ok).toBe(true)
    for (const node of [
      { position: { x: 1, y: Infinity } },
      { attributes: { team: 'a' } },
      { attributes: { 'graphora:style': { opacity: 0.5 } } },
      { attributes: { 'graphora:style': { fill: 'red"/>' } } },
      { attributes: { 'graphora:style': { fill: 'rgba(1, 2, 999, 1)' } } },
      { attributes: { 'graphora:style': { shape: 'pill' } } },
      { attributes: { 'graphora:style': { radius: -1 } } }
    ])
      expect(write(node)).toMatchObject({
        ok: false,
        issues: [{ itemId: 'a' }]
      })
  })

  it('still rejects dynamic graphs and says why', () => {
    expect(
      parseGexf(gexf('<node id="a" start="2020"/>')).issues[0]
    ).toMatchObject({
      code: 'GEXF_UNSUPPORTED',
      message:
        'Dynamic graphs are not supported: <node> has the attribute start.'
    })
  })
})

it('roundtrips random graphs in both formats', () => {
  let seed = 7
  const random = (limit: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * limit)
  }
  const words = ['a', 'New York', '<&">', 'é😀', '__proto__', '0', '  x ', '\t']
  const word = () => words[random(words.length)]!
  for (let run = 0; run < 150; run++) {
    const nodes = Array.from({ length: 1 + random(8) }, (_, i) => ({
      id: `${i}${word()}`,
      data: random(2) ? { v: random(1e6) / 7, s: word() } : {}
    }))
    const edges = Array.from({ length: random(12) }, (_, i) => ({
      id: `${word()}${i}`,
      source: nodes[random(nodes.length)]!.id,
      target: nodes[random(nodes.length)]!.id,
      directed: random(2) === 1,
      data: {}
    }))
    const graphMl: GraphMlDocument = {
      graph: { nodes, edges },
      keys: [
        { id: 'v', domain: 'node', type: 'double' },
        { id: 's', domain: 'node', type: 'string' }
      ],
      edgeDefault: 'directed',
      graphData: {}
    }
    expect(
      success(parseGraphMl(success(serializeGraphMl(graphMl)).xml)).document
    ).toEqual(graphMl)
    const channel = () => random(256)
    const document: GexfDocument = {
      graph: {
        nodes: nodes.map((node) => ({
          ...node,
          ...(random(2)
            ? { position: { x: random(1e6) / 3 - 1e5, y: -random(1e3) / 9 } }
            : {}),
          ...(random(2)
            ? {
                attributes: {
                  'graphora:style': {
                    fill: `rgba(${channel()}, ${channel()}, ${channel()}, ${random(999) / 1000})`,
                    radius: random(100) / 3
                  }
                }
              }
            : {})
        })),
        edges: edges.map((edge) => ({
          ...edge,
          ...(random(2)
            ? {
                attributes: {
                  'graphora:style': {
                    stroke: '#' + channel().toString(16).padStart(6, '0'),
                    strokeWidth: random(9)
                  }
                }
              }
            : {})
        }))
      },
      attributes: [
        { id: 'v', domain: 'node', title: 'v', type: 'double' },
        { id: 's', domain: 'node', title: 's', type: 'string' }
      ],
      edgeDefault: 'undirected',
      edgeMetadata: Object.fromEntries(
        edges.map(({ id }, i) => [
          id,
          { kind: `k${i}`, weight: random(50) / 7 }
        ])
      )
    }
    const again = success(parseGexf(success(serializeGexf(document)).xml))
    expect(again.document).toEqual(document)
    expect(again.issues).toEqual([])
  }
})
