import { describe, expect, it } from 'vitest'
import {
  parseCsvGraph,
  parseCsvTable,
  type CsvGraphInput,
  type CsvParseOptions
} from '@graphspotlight/adapter-csv'
import { createGraphStore, serializeRawGraph } from '@graphspotlight/core'

function table(text: string, options?: CsvParseOptions) {
  const result = parseCsvTable(text, options)
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.table
}
const nodeInput = {
  text: 'id,label\na,API\nb,Worker',
  columns: { id: 'id', label: 'label' }
}

describe('CSV table parser', () => {
  it.each(['\n', '\r\n', '\r'])(
    'preserves quoted values and physical record lines with %j separators',
    (newline) => {
      const parsed = table(
        `\ufeff${newline}id,label${newline}1,"API, ""gateway""${newline}continued"${newline}2, Worker ${newline}`
      )
      expect(parsed.headerLine).toBe(2)
      expect(parsed.columns).toEqual(['id', 'label'])
      expect(parsed.rows).toEqual([
        {
          line: 3,
          values: { id: '1', label: `API, "gateway"${newline}continued` }
        },
        { line: 5, values: { id: '2', label: ' Worker ' } }
      ])
    }
  )

  it.each([',', ';', '\t', '|'])(
    'round-trips independently encoded quoted records using %j',
    (delimiter) => {
      const values = [
        '',
        'plain',
        '雪 😀',
        'a,b;c\td|e',
        '"quoted"',
        '\r\n\n',
        ' leading ',
        'a\rb\nc'
      ]
      const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
      const text = [
        'id' + delimiter + 'value',
        ...values.map((value, index) =>
          [String(index), value].map(quote).join(delimiter)
        )
      ].join('\r\n')
      expect(
        table(text, { delimiter }).rows.map((row) => row.values.value)
      ).toEqual(values)
    }
  )

  it('ignores only physically empty records and retains trailing empty fields', () => {
    const parsed = table('\n\nid,value\n\n1,\n2,""\n3, \n\n')
    expect(parsed.rows.map((row) => [row.line, row.values.value])).toEqual([
      [5, ''],
      [6, ''],
      [7, ' ']
    ])
    expect(table('id\n""\n \n').rows.map((row) => row.values.id)).toEqual([
      '',
      ' '
    ])
    expect(table('id,value\n').rows).toEqual([])
  })

  it('creates frozen own-property records for prototype-like headers', () => {
    const parsed = table(
      '__proto__,constructor,toString\n"{""polluted"":true}",ctor,own'
    )
    const row = parsed.rows[0]
    expect(Object.hasOwn(row.values, '__proto__')).toBe(true)
    expect(row.values.__proto__).toBe('{"polluted":true}')
    expect(row.values.constructor).toBe('ctor')
    expect(row.values.toString).toBe('own')
    expect(Object.getPrototypeOf(row.values)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    for (const value of [parsed, parsed.columns, parsed.rows, row, row.values])
      expect(Object.isFrozen(value)).toBe(true)
  })

  it.each([
    ['', 'CSV_HEADER', 1],
    ['\n\r\n', 'CSV_HEADER', 1],
    ['id,id\na,b', 'CSV_HEADER', 1],
    ['id, \na,b', 'CSV_HEADER', 1],
    ['id,label\na"b,c', 'CSV_SYNTAX', 2],
    ['id,label\na,"b" x', 'CSV_SYNTAX', 2],
    ['id,label\na,"b\nc', 'CSV_SYNTAX', 2],
    ['id,label\na,b,c', 'CSV_ROW_LENGTH', 2]
  ] as const)(
    'rejects malformed input %j without publishing a partial table',
    (text, code, line) => {
      const result = parseCsvTable(text)
      expect(result.ok).toBe(false)
      expect(result).not.toHaveProperty('table')
      if (result.ok) return
      expect(result.issues[0]).toMatchObject({ code, line })
    }
  )

  it('reports field ordinals and caps known row diagnostics honestly', () => {
    const quote = parseCsvTable('id,label\n1,"open')
    if (quote.ok) throw new Error('Expected quote failure')
    expect(quote.issues[0]).toMatchObject({ line: 2, columnIndex: 2 })
    const result = parseCsvTable('id,label\n1\n2\n3\n4,valid', { maxIssues: 2 })
    if (result.ok) throw new Error('Expected row failures')
    expect(result.issues.map((issue) => issue.line)).toEqual([2, 3])
    expect(result.issuesTruncated).toBe(true)
    for (const value of [result, result.issues, ...result.issues])
      expect(Object.isFrozen(value)).toBe(true)
    const exact = parseCsvTable('id,label\n1\n2', { maxIssues: 2 })
    expect(exact).toMatchObject({ ok: false, issuesTruncated: false })
  })

  it('enforces character, row and column limits at their exact boundaries', () => {
    expect(table('id\n😀', { maxCharacters: 5 }).rows[0].values.id).toBe('😀')
    expect(parseCsvTable('id\n😀', { maxCharacters: 4 })).toMatchObject({
      ok: false,
      issues: [{ code: 'CSV_LIMIT', field: 'maxCharacters' }]
    })
    expect(table('id\na\nb', { maxRows: 2, maxColumns: 1 }).rows).toHaveLength(
      2
    )
    expect(table('id\n\n', { maxRows: 0 }).rows).toEqual([])
    expect(parseCsvTable('id\na\nb\nc', { maxRows: 2 })).toMatchObject({
      ok: false,
      issues: [{ code: 'CSV_LIMIT', field: 'maxRows', line: 4 }]
    })
    expect(parseCsvTable('id,label', { maxColumns: 1 })).toMatchObject({
      ok: false,
      issues: [{ code: 'CSV_LIMIT', field: 'maxColumns', columnIndex: 2 }]
    })
  })

  it.each([
    { delimiter: '' },
    { delimiter: '\r' },
    { delimiter: '\n' },
    { delimiter: '"' },
    { delimiter: '\ufeff' },
    { delimiter: 'ab' },
    { maxCharacters: 0 },
    { maxCharacters: null },
    { maxRows: -1 },
    { maxRows: 0.5 },
    { maxColumns: 0 },
    { maxIssues: 0 },
    { maxIssues: NaN },
    { maxIssues: Infinity },
    { maxRows: Number.MAX_SAFE_INTEGER + 1 },
    null,
    []
  ])('returns configuration diagnostics for %j', (options) => {
    expect(
      parseCsvTable('id\na', options as unknown as CsvParseOptions)
    ).toMatchObject({ ok: false, issues: [{ code: 'CSV_OPTIONS' }] })
  })
})

describe('spreadsheet exports', () => {
  it('reads past the Excel sep= line for the delimiter in use only', () => {
    expect(table('\ufeffsep=;\r\nid;label\r\na;b', { delimiter: ';' })).toEqual(
      {
        columns: ['id', 'label'],
        headerLine: 2,
        rows: [{ line: 3, values: { id: 'a', label: 'b' } }]
      }
    )
    expect(table('SEP=,\nid,label\na,b').columns).toEqual(['id', 'label'])
    // These are ordinary tables with one column and stay that way.
    expect(table('sep=;\nid;label').columns).toEqual(['sep=;'])
    expect(table('"sep=,"\na').columns).toEqual(['sep=,'])
    expect(
      parseCsvGraph(
        { nodes: { text: 'sep=,\nid,label', columns: { id: 'id' } } },
        { delimiter: ';' }
      )
    ).toMatchObject({
      ok: false,
      issues: [{ message: expect.stringContaining('{ delimiter: "," }') }]
    })
  })

  it('ignores trailing rows of separators and names earlier ones', () => {
    const read = (nodes: string, edges = 'from,to\na,b\n,\n,,,\n,\n') =>
      parseCsvGraph({
        nodes: { text: nodes, columns: { id: 'id' } },
        edges: { text: edges, columns: { source: 'from', target: 'to' } }
      })
    expect(read('id,label\na,A\nb,B\n,\n,,,,\n,\r\n')).toMatchObject({
      ok: true,
      graph: { nodes: { length: 2 }, edges: { length: 1 } }
    })
    expect(read('id,label\na,A\n,\nb,B')).toMatchObject({
      ok: false,
      issues: [{ code: 'INVALID_NODE', line: 3 }]
    })
    expect(read('id,label\na,A\n,,,\nb,B')).toMatchObject({
      ok: false,
      issues: [
        {
          code: 'CSV_ROW_LENGTH',
          line: 3,
          message: expect.stringContaining('Delete the blank row')
        }
      ]
    })
    // The table itself still lists rows of the right width.
    expect(table('id,label\na,A\n,').rows).toHaveLength(2)
    expect(parseCsvTable('id,label,,\na,A,,')).toMatchObject({
      issues: [
        { message: expect.stringContaining('Delete the empty columns') },
        {}
      ]
    })
  })
})

describe('atomic CSV graph mapping', () => {
  it('maps custom columns without coercing IDs, labels or original data', () => {
    const result = parseCsvGraph({
      nodes: {
        text: 'service,title\n001,"API, gateway"\n002,Worker',
        columns: { id: 'service', label: 'title' }
      },
      edges: {
        text: 'relation,from,to,caption\ndispatch,001,002,"works ""fast"""',
        columns: {
          id: 'relation',
          source: 'from',
          target: 'to',
          label: 'caption'
        }
      }
    })
    if (!result.ok) throw new Error(JSON.stringify(result.issues))
    expect(result.graph.nodes[0]).toEqual({
      id: '001',
      label: 'API, gateway',
      data: { service: '001', title: 'API, gateway' }
    })
    expect(result.graph.edges?.[0]).toEqual({
      id: 'dispatch',
      source: '001',
      target: '002',
      label: 'works "fast"',
      data: {
        relation: 'dispatch',
        from: '001',
        to: '002',
        caption: 'works "fast"'
      }
    })
    expect(Object.isFrozen(result.graph.nodes[0].data)).toBe(true)
    // RawGraph remains the existing transformable interchange boundary.
    result.graph.nodes[0].label = 'Adjusted'
    const store = createGraphStore(result.graph)
    expect(store.getNode('001')?.label).toBe('Adjusted')
    expect(store.getNode(1)).toBeUndefined()
    expect(JSON.parse(serializeRawGraph(result.graph)).nodes[0].id).toBe('001')
  })

  it('supports TSV, node-only/header-only tables and optional generated edge IDs', () => {
    const result = parseCsvGraph(
      {
        nodes: { text: 'id\na\nb', columns: { id: 'id' } },
        edges: {
          text: 'id\tfrom\tto\n\ta\tb\nloop\ta\ta',
          columns: { id: 'id', source: 'from', target: 'to' }
        }
      },
      { delimiter: '\t' }
    )
    if (!result.ok) throw new Error(JSON.stringify(result.issues))
    expect(result.graph.edges?.[0]).not.toHaveProperty('id')
    expect(
      createGraphStore(result.graph)
        .getEdges()
        .map((edge) => edge.id)
    ).toEqual(['__edge:a->b:0', 'loop'])
    const nodeOnly = parseCsvGraph({ nodes: nodeInput })
    if (!nodeOnly.ok) throw new Error('Expected node-only graph')
    expect(nodeOnly.graph.edges).toBeUndefined()
    const empty = parseCsvGraph({
      nodes: { text: 'id\n', columns: { id: 'id' } }
    })
    expect(empty).toMatchObject({ ok: true, graph: { nodes: [] } })
  })

  it('diagnoses duplicates at physical lines after multiline records, without a partial graph', () => {
    const result = parseCsvGraph({
      nodes: {
        text: 'id,label\na,"API\ngateway"\nb,Worker\na,Duplicate',
        columns: nodeInput.columns
      },
      edges: {
        text: 'id,source,target\nx,a,b\nx,b,a',
        columns: { id: 'id', source: 'source', target: 'target' }
      }
    })
    if (result.ok) throw new Error('Expected duplicate failures')
    expect(result).not.toHaveProperty('graph')
    expect(result.issues).toMatchObject([
      {
        code: 'DUPLICATE_NODE_ID',
        table: 'nodes',
        line: 5,
        column: 'id',
        itemId: 'a'
      },
      {
        code: 'DUPLICATE_EDGE_ID',
        table: 'edges',
        line: 3,
        column: 'id',
        itemId: 'x'
      }
    ])
  })

  it('rejects empty required values and exact unmatched endpoints without trimming IDs', () => {
    const result = parseCsvGraph({
      nodes: { text: 'id\n \n a \nb', columns: { id: 'id' } },
      edges: {
        text: 'source,target\na,\n a ,b',
        columns: { source: 'source', target: 'target' }
      }
    })
    if (result.ok) throw new Error('Expected required value failures')
    expect(result.issues).toMatchObject([
      { code: 'INVALID_NODE', table: 'nodes', line: 2 },
      {
        code: 'MISSING_EDGE_SOURCE',
        table: 'edges',
        line: 2,
        column: 'source'
      },
      { code: 'MISSING_EDGE_TARGET', table: 'edges', line: 2, column: 'target' }
    ])
  })

  it('maps an optional direction column and keeps blank cells on the core default', () => {
    const result = parseCsvGraph({
      nodes: nodeInput,
      edges: {
        text: [
          'from,to,mode',
          'a,b,undirected',
          'b,a, TRUE ',
          'a,b,',
          'b,a,No',
          'a,b,1',
          'b,a,0',
          'a,b,Directed',
          'b,a,yes'
        ].join('\n'),
        columns: { source: 'from', target: 'to', directed: 'mode' }
      }
    })
    if (!result.ok) throw new Error(JSON.stringify(result.issues))
    expect(result.graph.edges!.map((edge) => edge.directed)).toEqual([
      false,
      true,
      undefined,
      false,
      true,
      false,
      true,
      true
    ])
    expect(result.graph.edges![0]!.data).toEqual({
      from: 'a',
      to: 'b',
      mode: 'undirected'
    })
    const snapshot = createGraphStore(result.graph).snapshot()
    expect(snapshot.edges.map((edge) => edge.directed)).toEqual([
      false,
      true,
      true,
      false,
      true,
      false,
      true,
      true
    ])
  })

  it('rejects unknown direction values at their line without a partial graph', () => {
    const result = parseCsvGraph({
      nodes: nodeInput,
      edges: {
        text: 'id,from,to,mode\ne1,a,b,both\ne2,b,a,false\ne3,a,b,"two\nway"',
        columns: { id: 'id', source: 'from', target: 'to', directed: 'mode' }
      }
    })
    if (result.ok) throw new Error('Expected direction failures')
    expect(result).not.toHaveProperty('graph')
    expect(result.issues).toMatchObject([
      {
        code: 'INVALID_EDGE',
        table: 'edges',
        line: 2,
        column: 'mode',
        field: 'directed',
        itemType: 'edge',
        itemId: 'e1'
      },
      {
        code: 'INVALID_EDGE',
        table: 'edges',
        line: 4,
        column: 'mode',
        field: 'directed',
        itemId: 'e3'
      }
    ])
    expect(result.issues[0]!.message).toContain('"both"')
    const missing = parseCsvGraph({
      nodes: nodeInput,
      edges: {
        text: 'from,to\na,b',
        columns: { source: 'from', target: 'to', directed: 'mode' }
      }
    })
    expect(missing).toMatchObject({
      ok: false,
      issues: [
        { code: 'CSV_MAPPING', field: 'columns.directed', column: 'mode' }
      ]
    })
  })

  it('preserves header case/whitespace and validates every explicitly mapped column', () => {
    const valid = parseCsvGraph({
      nodes: {
        text: ' ID ,Name\n001,One',
        columns: { id: ' ID ', label: 'Name' }
      }
    })
    expect(valid.ok).toBe(true)
    const invalid = parseCsvGraph({
      nodes: {
        text: ' ID ,Name\n001,One',
        columns: { id: 'id', label: 'missing' }
      }
    })
    expect(invalid).toMatchObject({
      ok: false,
      issues: [
        { code: 'CSV_MAPPING', line: 1, column: 'id' },
        { code: 'CSV_MAPPING', line: 1, column: 'missing' }
      ]
    })
  })

  it.each([';', '\t', '|'])(
    'suggests the delimiter %j without retrying',
    (delimiter) => {
      const input = {
        nodes: {
          text: `id${delimiter}label\na${delimiter}API`,
          columns: { id: 'id' }
        }
      }
      const result = parseCsvGraph(input)
      if (result.ok) throw new Error('Expected a mapping failure')
      expect(result.issues).toEqual([
        {
          code: 'CSV_MAPPING',
          message: `Mapped column "id" is absent from the header. The header has a single column. If the delimiter is ${JSON.stringify(delimiter)}, pass { delimiter: ${JSON.stringify(delimiter)} }.`,
          table: 'nodes',
          line: 1,
          column: 'id',
          field: 'columns.id'
        }
      ])
      expect(parseCsvGraph(input, { delimiter }).ok).toBe(true)
    }
  )

  it.each(['name\nAPI', 'name|alias,label\napi,API'])(
    'keeps the absent-column message when %j gives no delimiter evidence',
    (text) => {
      expect(
        parseCsvGraph({ nodes: { text, columns: { id: 'id' } } })
      ).toMatchObject({
        ok: false,
        issues: [{ message: 'Mapped column "id" is absent from the header.' }]
      })
    }
  )

  it('retains a single column containing a delimiter candidate when mapped explicitly', () => {
    expect(
      parseCsvGraph({
        nodes: { text: '"name|alias"\nAPI', columns: { id: 'name|alias' } }
      })
    ).toMatchObject({ ok: true, graph: { nodes: [{ id: 'API' }] } })
  })

  it('retains the core generated-ID collision error without inventing an original row', () => {
    const result = parseCsvGraph({
      nodes: nodeInput,
      edges: {
        text: 'id,source,target\n__edge:a->b:1,a,b\n,a,b',
        columns: { id: 'id', source: 'source', target: 'target' }
      }
    })
    if (result.ok) throw new Error('Expected core collision policy')
    expect(result.issues[0]).toMatchObject({
      code: 'GENERATED_EDGE_ID_COLLISION',
      table: 'edges',
      itemId: '__edge:a->b:1',
      column: 'id'
    })
    expect(result.issues[0]).not.toHaveProperty('line')
    expect(result).not.toHaveProperty('graph')
  })

  it('combines table errors with bounded diagnostics and reports missing mappings', () => {
    const result = parseCsvGraph(
      {
        nodes: { text: 'id,id\na,a', columns: { id: 'id' } },
        edges: {
          text: 'source,target\na',
          columns: { source: 'source', target: 'target' }
        }
      },
      { maxIssues: 1 }
    )
    expect(result).toMatchObject({
      ok: false,
      issues: [{ table: 'nodes', code: 'CSV_HEADER' }],
      issuesTruncated: true
    })
    for (const input of [
      null,
      {},
      { nodes: nodeInput, edges: [] },
      { nodes: { text: 'id\na' } },
      { nodes: { text: 12, columns: { id: 'id' } } }
    ]) {
      expect(parseCsvGraph(input as unknown as CsvGraphInput).ok).toBe(false)
    }
  })

  it('keeps prototype-like IDs and data keys as literal strings', () => {
    const result = parseCsvGraph({
      nodes: {
        text: 'id,__proto__\n__proto__,literal\nconstructor,other',
        columns: { id: 'id' }
      },
      edges: {
        text: 'source,target\n__proto__,constructor',
        columns: { source: 'source', target: 'target' }
      }
    })
    if (!result.ok) throw new Error(JSON.stringify(result.issues))
    const store = createGraphStore(result.graph)
    expect(
      store.getNeighbors('__proto__', 'out').map((node) => node.id)
    ).toEqual(['constructor'])
    expect(store.getNode('__proto__')?.data?.__proto__).toBe('literal')
  })
})
