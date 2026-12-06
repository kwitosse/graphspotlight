/* global structuredClone */
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseCsvGraph } from '@graphspotlight/adapter-csv'
import { createGraphStore, GraphError } from '@graphspotlight/core'
import {
  convertWorkbook,
  limits,
  WorkbookInputError
} from './dist/converter.js'
import { alternativeCsv, mapping, syntheticWorkbook } from './dist/fixture.js'

const fresh = () => structuredClone(syntheticWorkbook)
const rows = (workbook, name) =>
  workbook.sheets.find((sheet) => sheet.name === name).rows
const workbookError = (code, rx) => (err) =>
  err instanceof WorkbookInputError && err.code === code && rx.test(err.message)
const graphError = (code) => (err) =>
  err instanceof GraphError && err.issues.some((issue) => issue.code === code)

test('runs against the installed public entry points and loads the validated graph', () => {
  const nodeModules = realpathSync(path.join(process.cwd(), 'node_modules'))
  for (const name of ['@graphspotlight/core', '@graphspotlight/adapter-csv']) {
    const location = realpathSync(fileURLToPath(import.meta.resolve(name)))
    assert.ok(location.startsWith(nodeModules + path.sep), location)
  }
  const graph = convertWorkbook(syntheticWorkbook, mapping)
  const snapshot = createGraphStore(graph).snapshot()
  assert.deepEqual(
    snapshot.nodes.map(({ id }) => id),
    ['001', '1', '014']
  )
  assert.deepEqual(
    snapshot.edges.map(({ id, source, target }) => [id, source, target]),
    [
      ['L01', '001', '1'],
      ['L02', '1', '014']
    ]
  )
})

test('preserves literal text, finite numbers, booleans, dates and blanks', () => {
  const input = fresh()
  const graph = convertWorkbook(input, mapping)
  assert.deepEqual(input, syntheticWorkbook)
  assert.deepEqual(graph.nodes[0].data, {
    Capacity: 0,
    Active: false,
    Commissioned: { kind: 'date', iso: '2024-02-29' },
    Serial: 40729
  })
  assert.deepEqual(graph.nodes[1].data, {
    Capacity: -2.5,
    Active: true,
    Commissioned: '2024-02-29',
    Serial: '40729',
    Note: ''
  })
  assert.deepEqual(graph.nodes[2], { id: '014', data: {} })
  assert.deepEqual(
    graph.edges.map(({ data }) => data),
    [{ Delay: 0 }, {}]
  )
  delete rows(input, 'Services')[1][6]
  assert.deepEqual(convertWorkbook(input, mapping), graph)
})

test('matches the CSV topology while CSV data remains text', () => {
  const result = parseCsvGraph(alternativeCsv)
  assert.ok(result.ok)
  const workbook = convertWorkbook(syntheticWorkbook, mapping)
  const topology = (graph) => ({
    nodes: graph.nodes.map(({ id, label }) => [id, label ?? '']),
    edges: graph.edges.map(({ id, source, target }) => [id, source, target])
  })
  assert.deepEqual(topology(workbook), topology(result.graph))
  assert.equal(result.graph.nodes[0].data.Capacity, '0')
  assert.equal(result.graph.nodes[0].data.Active, 'false')
  assert.equal(result.graph.nodes[0].data.Commissioned, '2024-02-29')
})

test('uses explicitly chosen sheets and exact, unique headers', () => {
  const input = fresh()
  input.sheets.unshift({ name: 'Ignored', rows: [[{ kind: 'formula' }]] })
  assert.deepEqual(
    convertWorkbook(input, mapping),
    convertWorkbook(syntheticWorkbook, mapping)
  )
  assert.throws(
    () =>
      convertWorkbook(input, {
        ...mapping,
        nodes: { ...mapping.nodes, sheet: 'services' }
      }),
    workbookError('mapping', /chosen node or edge sheet is missing/)
  )
  assert.throws(
    () =>
      convertWorkbook(input, {
        ...mapping,
        edges: { ...mapping.edges, sheet: 'Services' }
      }),
    workbookError('mapping', /distinct sheets/)
  )
  assert.throws(
    () =>
      convertWorkbook(input, {
        ...mapping,
        nodes: { ...mapping.nodes, id: 'node code' }
      }),
    workbookError('mapping', /missing mapped header/)
  )
  rows(input, 'Services')[0][1] = 'Node code'
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('mapping', /row 1, column 2: duplicate header/)
  )
  input.sheets.push({ name: 'Services', rows: [] })
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('mapping', /duplicate sheet name/)
  )
})

test('rejects formulas without reading cached data, even in an unmapped selected column', () => {
  const input = fresh()
  const cells = rows(input, 'Services')
  cells[0].push('Unused')
  const formula = { kind: 'formula' }
  Object.defineProperty(formula, 'cache', {
    get() {
      throw new Error('cached data must never be read')
    }
  })
  cells[1].push(formula)
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('formula', /row 2, column 8/)
  )
  cells[1].pop()
  cells[1][6] = '=literal text'
  assert.equal(
    convertWorkbook(input, mapping).nodes[0].data.Note,
    '=literal text'
  )
})

test('rejects unsuitable IDs, invalid dates and nonfinite numbers with cell context', () => {
  for (const bad of [1, null, '', ' 001']) {
    const input = fresh()
    rows(input, 'Services')[1][0] = bad
    assert.throws(
      () => convertWorkbook(input, mapping),
      workbookError('cell', /row 2, column 1: IDs/)
    )
  }
  const input = fresh()
  rows(input, 'Connections')[1][1] = 1
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('cell', /row 2, column 2: IDs/)
  )
  rows(input, 'Connections')[1][1] = '001'
  for (const bad of ['2025-02-29', '1900-02-29', '2024-02-29T12:00:00Z']) {
    rows(input, 'Services')[1][4] = { kind: 'date', iso: bad }
    assert.throws(
      () => convertWorkbook(input, mapping),
      workbookError('cell', /row 2, column 5: expected a valid calendar date/)
    )
  }
  rows(input, 'Services')[1][4] = null
  rows(input, 'Services')[1][2] = Infinity
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('cell', /row 2, column 3: expected text, a finite number/)
  )
})

test('retains core validation for duplicate IDs and unknown endpoints', () => {
  const input = fresh()
  rows(input, 'Services')[3][0] = '001'
  assert.throws(
    () => convertWorkbook(input, mapping),
    graphError('DUPLICATE_NODE_ID')
  )
  rows(input, 'Services')[3][0] = '1'
  rows(input, 'Connections')[2][0] = 'L01'
  assert.throws(
    () => convertWorkbook(input, mapping),
    graphError('DUPLICATE_EDGE_ID')
  )
  rows(input, 'Connections')[2][0] = 'L02'
  rows(input, 'Connections')[2][2] = 'unknown'
  assert.throws(
    () => convertWorkbook(input, mapping),
    graphError('MISSING_EDGE_TARGET')
  )
})

test('rejects raw workbooks, invalid rows and accessor-backed snapshots', () => {
  assert.throws(
    () => convertWorkbook(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), mapping),
    workbookError('shape', /normalized workbook snapshot/)
  )
  const input = fresh()
  rows(input, 'Connections').push('bad row')
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('shape', /cell array at row 4/)
  )
  const accessor = Object.defineProperty({}, 'sheets', {
    get() {
      throw new Error('workbook accessor must not run')
    }
  })
  assert.throws(
    () => convertWorkbook(accessor, mapping),
    workbookError('shape', /data properties/)
  )
})

test('rejects link descriptors and keeps a plain URL as inert text', () => {
  const input = fresh()
  const row = rows(input, 'Services')[1]
  row[6] = { kind: 'hyperlink', target: 'https://example.invalid/synthetic' }
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('cell', /row 2, column 7/)
  )
  row[6] = 'https://example.invalid/synthetic'
  assert.equal(convertWorkbook(input, mapping).nodes[0].data.Note, row[6])
})

test('enforces workbook shape limits before mapping, including in unused sheets', () => {
  for (const [rows, expected] of [
    [Array.from({ length: limits.rows }, () => []), /exceeds 4002 rows/],
    [
      Array.from({ length: 626 }, () => Array(limits.columns).fill(null)),
      /exceeds 20000 cell slots/
    ],
    [[Array(limits.columns + 1).fill(null)], /exceeds 32 columns/]
  ]) {
    const input = fresh()
    input.sheets.push({ name: 'Unused', rows })
    assert.throws(
      () => convertWorkbook(input, mapping),
      workbookError('limit', expected)
    )
  }
  const input = fresh()
  input.sheets = Array(limits.sheets + 1).fill(null)
  assert.throws(
    () => convertWorkbook(input, mapping),
    workbookError('limit', /exceeds 8 sheets/)
  )
  const text = fresh()
  rows(text, 'Services')[1][6] = 'a'.repeat(limits.text + 1)
  assert.throws(
    () => convertWorkbook(text, mapping),
    workbookError('limit', /exceeds 512 characters/)
  )
})
