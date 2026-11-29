import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  createDegreeMetrics,
  createWeaklyConnectedComponents
} from '@graphspotlight/analytics'
import { parseCsvGraph, type CsvGraphInput } from '@graphspotlight/adapter-csv'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'

// Pins the current behavior of the starter-task fixtures described in
// tests/fixtures/starter-tasks/README.md. If a starter task changes the
// behavior on purpose, update the expectation and the task description together.
function fixture(name: string): string {
  return readFileSync(
    new URL(`./fixtures/starter-tasks/${name}`, import.meta.url),
    'utf8'
  )
}

describe('starter task S1: degree metrics and components fixture', () => {
  const snapshot = createGraphStore(
    JSON.parse(fixture('degree-components.json')) as RawGraph
  ).snapshot()

  it('counts undirected edges in both directions and self-loops once each way', () => {
    expect(createDegreeMetrics(snapshot)).toEqual([
      { nodeId: 'gateway', inDegree: 0, outDegree: 1, degree: 1 },
      { nodeId: 'api', inDegree: 2, outDegree: 2, degree: 4 },
      { nodeId: 'worker', inDegree: 2, outDegree: 1, degree: 3 },
      { nodeId: 'cache', inDegree: 1, outDegree: 1, degree: 2 },
      { nodeId: 'billing', inDegree: 0, outDegree: 1, degree: 1 },
      { nodeId: 'ledger', inDegree: 1, outDegree: 0, degree: 1 },
      { nodeId: 'archive', inDegree: 0, outDegree: 0, degree: 0 }
    ])
  })

  it('returns weakly connected components in node order', () => {
    expect(createWeaklyConnectedComponents(snapshot)).toEqual([
      ['gateway', 'api', 'worker', 'cache'],
      ['billing', 'ledger'],
      ['archive']
    ])
  })
})

describe('starter task S2: semicolon CSV fixture', () => {
  const input: CsvGraphInput = {
    nodes: {
      text: fixture('semicolon-nodes.csv'),
      columns: { id: 'id', label: 'label' }
    },
    edges: {
      text: fixture('semicolon-edges.csv'),
      columns: { id: 'id', source: 'source', target: 'target' }
    }
  }

  it('imports with the matching delimiter', () => {
    const result = parseCsvGraph(input, { delimiter: ';' })
    expect(result.ok).toBe(true)
  })

  it('reports each mapped column as absent with the default delimiter', () => {
    const result = parseCsvGraph(input)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(
      result.issues.map(({ code, table, field }) => ({ code, table, field }))
    ).toEqual([
      { code: 'CSV_MAPPING', table: 'nodes', field: 'columns.id' },
      { code: 'CSV_MAPPING', table: 'nodes', field: 'columns.label' },
      { code: 'CSV_MAPPING', table: 'edges', field: 'columns.source' },
      { code: 'CSV_MAPPING', table: 'edges', field: 'columns.target' },
      { code: 'CSV_MAPPING', table: 'edges', field: 'columns.id' }
    ])
  })
})
