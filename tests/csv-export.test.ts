import { describe, expect, it } from 'vitest'
import {
  compareGraphSnapshots,
  createGraphStore,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import {
  parseCsvGraph,
  parseCsvTable,
  serializeCsvGraph
} from '@graphspotlight/adapter-csv'
import { exportCsvSelection } from '../apps/storybook/src/recipes/csv-export'

describe('CSV export recipe', () => {
  it.each([false, true])(
    'matches mixed-type endpoints with Hide Archive set to %s',
    (hideArchive) => {
      const result = exportCsvSelection('visible', hideArchive)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(
        result.graph.edges?.map(({ source, target }) => [source, target])
      ).toEqual([
        ...(hideArchive ? [] : [['003', '42']]),
        ['42', '001'],
        ['42', '001']
      ])
    }
  )

  it('keeps the generated ID of a parallel edge after earlier rows are filtered out', () => {
    const source = exportCsvSelection('source', true)
    const visible = exportCsvSelection('visible', true)
    expect(source.ok && visible.ok).toBe(true)
    if (!source.ok || !visible.ok) return
    const peerId = (result: typeof source) =>
      result.graph.edges?.find(
        ({ source, directed }) => source === '42' && !directed
      )?.id
    expect(peerId(source)).toBe('__edge:42->001:2')
    expect(peerId(visible)).toBe(peerId(source))
  })
})

describe('serializeCsvGraph', () => {
  const graph: RawGraph = {
    nodes: [
      { id: '001', label: ' Café; "北",\r\nnext ', data: { private: true } },
      { id: 1, label: '' },
      { id: '\ufeffID,;"\n行' }
    ],
    edges: [
      { id: 'path', source: '001', target: 1, label: 'A\rB' },
      { id: 'path-2', source: '001', target: 1, directed: false, label: '' },
      { source: '\ufeffID,;"\n行', target: '\ufeffID,;"\n行' },
      { id: 0, source: 1, target: '001', directed: true }
    ]
  }

  it.each([{}, { delimiter: ';' }])(
    'round-trips IDs, ordered endpoints, direction and labels with %j',
    (options) => {
      const original = structuredClone(graph)
      const result = serializeCsvGraph(graph, options)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      const separator = options.delimiter ?? ','
      expect(result.nodes.text).toBe(
        `id${separator}label\r\n001${separator}" Café; ""北"",\r\nnext "\r\n1${separator}\r\n"\ufeffID,;""\n行"${separator}\r\n`
      )
      expect(result.edges.text).toMatch(
        new RegExp(
          `^id${separator}source${separator}target${separator}directed${separator}label\\r\\n`
        )
      )
      const restored = parseCsvGraph(result, options)
      expect(restored.ok).toBe(true)
      if (!restored.ok) return
      expect(restored.graph.nodes.map(({ id, label }) => [id, label])).toEqual([
        ['001', ' Café; "北",\r\nnext '],
        ['1', ''],
        ['\ufeffID,;"\n行', '']
      ])
      const expected = createGraphStore(graph).getEdges()
      expect(
        restored.graph.edges?.map(({ id, source, target, directed, label }) => [
          id,
          source,
          target,
          directed,
          label
        ])
      ).toEqual(
        expected.map(({ id, source, target, directed, label }) => [
          String(id),
          String(source),
          String(target),
          directed,
          label ?? ''
        ])
      )
      expect(restored.graph.nodes[0].data).not.toHaveProperty('private')
      expect(graph).toEqual(original)
    }
  )

  it('includes importable headers for empty tables', () => {
    const result = serializeCsvGraph({ nodes: [] })
    expect(result).toMatchObject({
      ok: true,
      nodes: { text: 'id,label\r\n' },
      edges: { text: 'id,source,target,directed,label\r\n' }
    })
    if (!result.ok) return
    expect(parseCsvGraph(result)).toEqual({
      ok: true,
      graph: { nodes: [], edges: [] }
    })
  })

  it('changes formula-like text only in explicit spreadsheet mode', () => {
    const labels = [
      '=A1',
      '+A1',
      '-A1',
      '@A1',
      '\ttext',
      '\rtext',
      '\ntext',
      '  ＝A1',
      'hello'
    ]
    const formulaGraph = {
      nodes: labels.map((label, index) => ({
        id: index === 0 ? '=node' : `id${index}`,
        label
      })),
      edges: [{ id: '+edge', source: '=node', target: 'id1', label: '@name' }]
    }
    const plain = serializeCsvGraph(formulaGraph)
    const safe = serializeCsvGraph(formulaGraph, { spreadsheetSafe: true })
    expect(plain.ok && safe.ok).toBe(true)
    if (!plain.ok || !safe.ok) return
    const plainNodes = parseCsvTable(plain.nodes.text)
    const safeNodes = parseCsvTable(safe.nodes.text)
    expect(plainNodes.ok && safeNodes.ok).toBe(true)
    if (!plainNodes.ok || !safeNodes.ok) return
    expect(plainNodes.table.rows.map(({ values }) => values.label)).toEqual(
      labels
    )
    expect(safeNodes.table.rows.map(({ values }) => values.label)).toEqual([
      ...labels.slice(0, -1).map((label) => "'" + label),
      'hello'
    ])
    expect(safeNodes.table.rows[0].values.id).toBe("'=node")
    expect(safe.edges.text).toContain("'+edge,'=node,id1,true,'@name")
    expect(parseCsvGraph(plain)).toMatchObject({
      ok: true,
      graph: { edges: [{ id: '+edge', source: '=node', label: '@name' }] }
    })
  })

  it.each([
    {
      graph: {
        nodes: [{ id: -1 }, { id: "'-1" }],
        edges: [{ source: -1, target: "'-1" }]
      },
      code: 'DUPLICATE_NODE_ID',
      table: 'nodes',
      itemType: 'node'
    },
    {
      graph: {
        nodes: [{ id: 'root' }],
        edges: [
          { id: -1, source: 'root', target: 'root' },
          { id: "'-1", source: 'root', target: 'root' }
        ]
      },
      code: 'DUPLICATE_EDGE_ID',
      table: 'edges',
      itemType: 'edge'
    }
  ])(
    'rejects a transformed ID collision in $table without returning either table',
    ({ graph, code, table, itemType }) => {
      const plain = serializeCsvGraph(graph)
      expect(plain.ok && parseCsvGraph(plain).ok).toBe(true)
      const safe = serializeCsvGraph(graph, { spreadsheetSafe: true })
      expect(safe).toMatchObject({
        ok: false,
        issues: [
          {
            code,
            table,
            itemType,
            itemId: "'-1",
            field: 'id',
            message: expect.stringContaining('Spreadsheet protection')
          }
        ],
        issuesTruncated: false
      })
      expect(safe).not.toHaveProperty('nodes')
      expect(safe).not.toHaveProperty('edges')
    }
  )

  it('preserves generated edge ID bytes and reimports the ID as explicit', () => {
    const graph: RawGraph = {
      nodes: [
        { id: '001', label: '' },
        { id: '002', label: '' }
      ],
      edges: [{ source: '001', target: '002', label: '' }]
    }
    const before = createGraphStore(graph).snapshot()
    const exported = serializeCsvGraph(graph)
    expect(exported.ok).toBe(true)
    if (!exported.ok) return
    const restored = parseCsvGraph(exported)
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    const after = createGraphStore(restored.graph).snapshot()
    expect(before.edges[0]).toMatchObject({
      id: '__edge:001->002:0',
      generatedId: true
    })
    expect(after.edges[0]).toMatchObject({
      id: before.edges[0].id,
      generatedId: false
    })
    expect(serializeCsvGraph(restored.graph)).toEqual(exported)
    expect(() => compareGraphSnapshots(before, after)).toThrow(
      /requires explicit stable edge IDs/
    )

    const materialized = createGraphStore(snapshotToRawGraph(before)).snapshot()
    const compared = compareGraphSnapshots(materialized, after, {
      equalEdgeData: () => true
    })
    expect(compared.edgeIds.unchanged).toEqual([before.edges[0].id])
  })

  it('rejects an invalid graph or options without partial tables', () => {
    expect(
      serializeCsvGraph({
        nodes: [{ id: 'a' }],
        edges: [{ source: 'a', target: 'missing' }]
      })
    ).toMatchObject({
      ok: false,
      issues: [{ code: 'MISSING_EDGE_TARGET', table: 'edges' }]
    })
    const blank = serializeCsvGraph({
      nodes: [{ id: ' ' }, { id: 'a' }],
      edges: [{ id: '', source: 'a', target: 'a' }]
    })
    expect(blank).toMatchObject({
      ok: false,
      issues: [
        { code: 'INVALID_NODE', table: 'nodes', itemId: ' ', field: 'id' },
        { code: 'INVALID_EDGE', table: 'edges', itemId: '', field: 'id' }
      ]
    })
    expect(blank).not.toHaveProperty('nodes')
    expect(blank).not.toHaveProperty('edges')
    expect(serializeCsvGraph(graph, { delimiter: '::' })).toMatchObject({
      ok: false,
      issues: [{ code: 'CSV_OPTIONS', field: 'delimiter' }]
    })
    expect(
      serializeCsvGraph(graph, { spreadsheetSafe: 'true' as never })
    ).toMatchObject({
      ok: false,
      issues: [{ code: 'CSV_OPTIONS', field: 'spreadsheetSafe' }]
    })
  })
})

describe('serializeCsvGraph with data fields', () => {
  const day = new Date('2026-05-04T03:02:01Z')
  const graph: RawGraph = {
    nodes: [
      { id: 'a', label: 'A', data: { team: 'Web, shop', cpu: -0.5, up: true } },
      { id: 'b', data: { team: '=1+1', since: day, tags: ['x', 'y'] } },
      { id: 'c', data: { cpu: 7n, team: null, owner: { name: 'Zoë' } } },
      { id: 'd' }
    ],
    edges: [
      { id: 'ab', source: 'a', target: 'b', data: { since: 2020 } },
      { id: 'bc', source: 'b', target: 'c' }
    ]
  }
  const nodeIssue = (value: unknown, nodeFields: 'all' | string[] = 'all') =>
    serializeCsvGraph({ nodes: [{ id: 'a', data: { value } }] }, { nodeFields })

  it('names the data that is not in the tables', () => {
    const result = serializeCsvGraph(graph)
    if (!result.ok) throw new Error('No export')
    expect(result.nodes.text).toBe('id,label\r\na,A\r\nb,\r\nc,\r\nd,\r\n')
    expect(result.omittedFields).toEqual({
      nodes: ['team', 'cpu', 'up', 'since', 'tags', 'owner'],
      edges: ['since']
    })
  })

  it('writes every field, and reads it back as text', () => {
    const result = serializeCsvGraph(graph, {
      nodeFields: 'all',
      edgeFields: 'all'
    })
    if (!result.ok) throw new Error('No export')
    expect(result.nodes.text.split('\r\n')).toEqual([
      'id,label,team,cpu,up,since,tags,owner',
      'a,A,"Web, shop",-0.5,true,,,',
      'b,,=1+1,,,2026-05-04T03:02:01.000Z,"[""x"",""y""]",',
      'c,,,7,,,,"{""name"":""Zoë""}"',
      'd,,,,,,,',
      ''
    ])
    expect(result.edges.text).toBe(
      'id,source,target,directed,label,since\r\nab,a,b,true,,2020\r\nbc,b,c,true,,\r\n'
    )
    expect(result.omittedFields).toEqual({ nodes: [], edges: [] })
    const again = parseCsvGraph(result)
    if (!again.ok) throw new Error('No import')
    expect(again.graph.nodes[0]!.data).toMatchObject({
      team: 'Web, shop',
      cpu: '-0.5'
    })
    // An imported graph has its columns as data. They are not written twice.
    const second = serializeCsvGraph(again.graph, {
      nodeFields: 'all',
      edgeFields: 'all'
    })
    expect(second).toEqual(result)
  })

  it('writes a chosen list in its order', () => {
    const result = serializeCsvGraph(graph, {
      nodeFields: ['cpu', 'team', 'cpu', 'unknown'],
      spreadsheetSafe: true
    })
    if (!result.ok) throw new Error('No export')
    // Numbers stay numbers. Only text can be a formula.
    expect(result.nodes.text).toBe(
      'id,label,cpu,team,unknown\r\na,A,-0.5,"Web, shop",\r\nb,,,\'=1+1,\r\nc,,7,,\r\nd,,,,\r\n'
    )
    expect(result.omittedFields).toEqual({
      nodes: ['up', 'since', 'tags', 'owner'],
      edges: ['since']
    })
  })

  it('never writes two columns of one name', () => {
    const result = serializeCsvGraph(
      {
        nodes: [
          { id: 1, label: 'New name', data: { id: 1, label: 'Old', ' ': 2 } },
          { id: 2, data: ['no', 'names'] }
        ]
      },
      { nodeFields: 'all' }
    )
    if (!result.ok) throw new Error('No export')
    expect(result.nodes.text).toBe('id,label\r\n1,New name\r\n2,\r\n')
    expect(result.omittedFields.nodes).toEqual(['label', ' ', 'data'])
    const formulas = serializeCsvGraph(
      { nodes: [{ id: 'a', data: { '=x': 1, "'=x": 2 } }] },
      { nodeFields: 'all', spreadsheetSafe: true }
    )
    expect(formulas).toMatchObject({
      nodes: { text: "id,label,'=x\r\na,,1\r\n" },
      omittedFields: { nodes: ["'=x"] }
    })
  })

  it('reports values without a text and wrong options', () => {
    const loop: Record<string, unknown> = {}
    loop.self = loop
    for (const value of [() => 1, Symbol('x'), loop]) {
      expect(nodeIssue(value)).toMatchObject({
        ok: false,
        issues: [
          { code: 'INVALID_NODE', table: 'nodes', itemId: 'a', field: 'value' }
        ]
      })
      expect(nodeIssue(value, [])).toMatchObject({
        ok: true,
        omittedFields: { nodes: ['value'] }
      })
    }
    for (const wrong of ['team', [1], null])
      expect(nodeIssue(1, wrong as never)).toMatchObject({
        ok: false,
        issues: [{ code: 'CSV_OPTIONS', field: 'nodeFields' }]
      })
  })
})
