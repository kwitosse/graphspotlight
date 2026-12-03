import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  parseCsvGraph,
  parseCsvTable,
  serializeCsvGraph
} from '@graphspotlight/adapter-csv'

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
