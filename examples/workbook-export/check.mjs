import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseCsvGraph, serializeCsvGraph } from '@graphspotlight/adapter-csv'
import { createGraphStore } from '@graphspotlight/core'

const nodeModules = realpathSync('node_modules')
for (const name of ['@graphspotlight/core', '@graphspotlight/adapter-csv']) {
  const resolved = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(resolved.startsWith(nodeModules + path.sep), resolved)
}

// Synthetic fixtures cover text IDs, Unicode, CSV quoting and spreadsheet-like text.
const graph = {
  nodes: [
    { id: '001', label: 'München, 東京 “港” 🧭' },
    { id: '1', label: 'First "line"\nSecond line' },
    { id: '=1+2', label: '=1+2' },
    { id: '017', label: '+1+2' },
    { id: '018', label: '-1+2' },
    { id: '019', label: '@SUM(1,2)' },
    { id: '020', label: '\t＝1+2' },
    { id: '021', label: 'https://example.invalid/synthetic' },
    { id: '022' },
    { id: '023', label: 'Literal _x004_ _x00410_ _xGGGG_' }
  ],
  edges: [
    { id: '0001', source: '001', target: '1', directed: false },
    { id: '=2+3', source: '=1+2', target: '001', label: '=3+4' }
  ]
}

const exported = serializeCsvGraph(graph)
assert.ok(exported.ok)
const spreadsheetCsv = serializeCsvGraph(graph, { spreadsheetSafe: true })
assert.ok(spreadsheetCsv.ok)
assert.match(spreadsheetCsv.nodes.text, /^'=1\+2,'=1\+2\r$/m)
assert.match(exported.nodes.text, /^=1\+2,=1\+2\r$/m)

for (const name of ['nodes', 'edges'])
  writeFileSync(`${name}.csv`, exported[name].text, { flag: 'wx' })

execFileSync(
  process.env.WORKBOOK_PYTHON || 'python3',
  ['-B', 'check_workbook.py', ...process.argv.slice(2)],
  { stdio: 'inherit' }
)

const result = parseCsvGraph({
  nodes: {
    text: readFileSync('reimport-nodes.csv', 'utf8'),
    columns: exported.nodes.columns
  },
  edges: {
    text: readFileSync('reimport-edges.csv', 'utf8'),
    columns: exported.edges.columns
  }
})
assert.ok(result.ok, JSON.stringify(result))
const snapshot = createGraphStore(result.graph).snapshot()
assert.deepEqual(
  snapshot.nodes.map(({ id, label }) => [id, label]),
  graph.nodes.map(({ id, label }) => [id, label ?? ''])
)
assert.deepEqual(
  snapshot.edges.map(({ id, source, target, directed, label }) => [
    id,
    source,
    target,
    directed,
    label
  ]),
  graph.edges.map(({ id, source, target, directed, label }) => [
    id,
    source,
    target,
    directed ?? true,
    label ?? ''
  ])
)
