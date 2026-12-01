import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parseCsvGraph, type CsvGraphInput } from '@graphspotlight/adapter-csv'

it('suggests explicit semicolon configuration for the starter fixtures', () => {
  const input: CsvGraphInput = {
    nodes: {
      text: readFileSync(
        new URL(
          './fixtures/starter-tasks/semicolon-nodes.csv',
          import.meta.url
        ),
        'utf8'
      ),
      columns: { id: 'id', label: 'label' }
    },
    edges: {
      text: readFileSync(
        new URL(
          './fixtures/starter-tasks/semicolon-edges.csv',
          import.meta.url
        ),
        'utf8'
      ),
      columns: { id: 'id', source: 'source', target: 'target' }
    }
  }

  const result = parseCsvGraph(input)
  if (result.ok) throw new Error('Expected a mapping failure')
  expect(result).not.toHaveProperty('graph')
  expect(result.issues).toHaveLength(5)
  for (const issue of result.issues) {
    expect(issue.message).toContain('pass { delimiter: ";" }')
  }
  expect(parseCsvGraph(input, { delimiter: ';' }).ok).toBe(true)
})
