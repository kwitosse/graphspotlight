import { describe, expect, it } from 'vitest'
import sampleManifest from '../blog/tutorials/dbt-lineage-graph/src/data/manifest.json'
import sampleResults from '../blog/tutorials/dbt-lineage-graph/src/data/run_results.json'
import {
  busiest,
  follow,
  readFiles,
  readLineage,
  search
} from '../examples/react/dbt-lineage/src/manifest'

const file = (name: string, content: unknown) => ({
  name,
  text: JSON.stringify(content)
})
const resource = (resource_type: string, more: object = {}) => ({
  name: 'x',
  resource_type,
  ...more
})
const project = {
  nodes: {
    'seed.shop.raw': resource('seed'),
    'model.shop.orders.v2': resource('model', {
      description: 'One row per order.',
      config: { materialized: 'table', meta: { owner: 'Shop team' } }
    }),
    'test.shop.generic.1': resource('test', {
      name: 'not_null_orders',
      attached_node: 'model.shop.orders.v2'
    }),
    'test.shop.sql': resource('test', { name: 'sql_test' }),
    'analysis.shop.idea': resource('analysis')
  },
  semantic_models: { 'semantic_model.shop.sem': resource('semantic_model') },
  metrics: { 'metric.shop.revenue': resource('metric') },
  exposures: {
    'exposure.shop.board': resource('exposure', { owner: { name: 'Finance' } })
  },
  parent_map: {
    'model.shop.orders.v2': ['seed.shop.raw', 'seed.shop.raw', 'gone'],
    'test.shop.sql': ['seed.shop.raw', 'model.shop.orders.v2'],
    'semantic_model.shop.sem': ['model.shop.orders.v2'],
    'metric.shop.revenue': ['semantic_model.shop.sem'],
    'exposure.shop.board': ['metric.shop.revenue']
  }
}

describe('reading a dbt project', () => {
  it('follows metrics to an exposure and folds tests into models', () => {
    const lineage = readFiles([
      file('run_results.json', {
        args: { which: 'build' },
        results: [
          {
            unique_id: 'model.shop.orders.v2',
            status: 'success',
            execution_time: 3
          },
          { unique_id: 'test.shop.generic.1', status: 'warn' },
          { unique_id: 'test.shop.sql', status: 'fail' }
        ]
      }),
      file('manifest.json', project)
    ])
    expect([...lineage.items.keys()].sort()).toEqual([
      'exposure.shop.board',
      'metric.shop.revenue',
      'model.shop.orders.v2',
      'seed.shop.raw',
      'semantic_model.shop.sem'
    ])
    expect(lineage.items.get('model.shop.orders.v2')).toMatchObject({
      title: 'orders.v2',
      state: 'failed',
      materialized: 'table',
      owner: 'Shop team',
      seconds: 3,
      tests: 2,
      problems: ['not_null_orders', 'sql_test']
    })
    expect(lineage.items.get('exposure.shop.board')!.owner).toBe('Finance')
    expect(lineage.parents.get('model.shop.orders.v2')).toEqual([
      'seed.shop.raw'
    ])
    expect(follow(lineage.children, 'seed.shop.raw')).toEqual([
      'model.shop.orders.v2',
      'semantic_model.shop.sem',
      'metric.shop.revenue',
      'exposure.shop.board'
    ])
    expect(follow(lineage.children, 'seed.shop.raw', 1)).toHaveLength(1)
  })

  it('reads a manifest without parent_map', () => {
    const { parents } = readFiles([
      file('manifest.json', {
        nodes: {
          'model.a.one': resource('model', { depends_on: { nodes: [] } }),
          'model.a.two': resource('model', {
            depends_on: { nodes: ['model.a.one'] }
          })
        }
      })
    ])
    expect(parents.get('model.a.two')).toEqual(['model.a.one'])
  })

  it('stops at a cycle', () => {
    const links = new Map([
      ['a', ['b']],
      ['b', ['a']]
    ])
    expect(follow(links, 'a')).toEqual(['b'])
  })

  it.each([
    ['is not valid JSON', [{ name: 'a.json', text: '{' }]],
    ['is not a file from dbt', [file('package.json', { name: 'x' })]],
    ['Open manifest.json as well', [file('r.json', { results: [] })]],
    [
      'contains no dependencies',
      [file('catalog.json', { nodes: { 'model.a.b': { columns: {} } } })]
    ],
    [
      'no models or sources',
      [file('manifest.json', { nodes: {}, parent_map: {} })]
    ],
    [
      'is from "dbt generate"',
      [
        file('manifest.json', project),
        file('run_results.json', { args: { which: 'generate' }, results: [] })
      ]
    ]
  ])('explains the problem: %s', (message, files) => {
    expect(() => readFiles(files)).toThrow(message)
  })
})

describe('the sample project', () => {
  const lineage = readLineage(sampleManifest, sampleResults)

  it('shows the failed test and what it held back', () => {
    const failed = [...lineage.items.values()].filter(
      ({ state }) => state === 'failed'
    )
    expect(failed.map(({ title }) => title)).toEqual(['stg_support_tickets'])
    expect(
      follow(lineage.children, failed[0]!.id).map(
        (id) => lineage.items.get(id)!.state
      )
    ).toContain('skipped')
  })

  it('finds names, the best match first', () => {
    expect(search(lineage, 'ORDERS')[0]!.title).toBe('orders')
    expect(search(lineage, '  ')).toEqual([])
    expect(lineage.items.has(busiest(lineage))).toBe(true)
  })
})
