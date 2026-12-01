import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { publicTypeValues } from './storybook-type-values.mjs'
import { inventory } from './storybook-inventory.mjs'
import {
  artifactErrors,
  compareInventory,
  coverageErrors,
  typeEvidenceErrors,
  typeValueErrors
} from './storybook-coverage.mjs'

function complete() {
  const id = 'graphs--store'
  const contract = '@graphspotlight/core#createGraphStore'
  return {
    map: {
      revision: 'local',
      contracts: [{ id: contract, stories: [id] }],
      features: [{ id: 'graph-input', story: id }],
      demos: [{ id: 'vanilla-basic', story: id }],
      stories: [{ id, test: 'store', title: 'Store', references: [contract] }]
    },
    index: {
      entries: {
        [id]: { type: 'story' },
        'start--find-a-feature': { type: 'story' },
        'api-index--browse-exports': { type: 'story' }
      }
    }
  }
}

test('a complete published mapping passes', () => {
  const { map, index } = complete()
  assert.deepEqual(coverageErrors(map, index), [])
})

test('unmapped API exports or new feature tags fail coverage', () => {
  const { map, index } = complete()
  map.contracts.push({ id: '@graphspotlight/core#newAPI', stories: [] })
  map.features.push({ id: 'new-feature', story: null })
  assert.deepEqual(coverageErrors(map, index), [
    'Missing public contract @graphspotlight/core#newAPI',
    'Missing feature cross-reference new-feature'
  ])
})

test('broken story IDs or empty mappings fail coverage', () => {
  const { map, index } = complete()
  delete index.entries['graphs--store']
  map.contracts[0].stories[0] = 'graphs--typo'
  map.stories[0].test = ''
  const errors = coverageErrors(map, index)
  assert.equal(errors.length, 3)
  assert.ok(errors.some((error) => error.includes('graphs--typo')))
})

test('published HTML referencing a missing asset fails', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'catalog-negative-'))
  try {
    for (const name of ['index.html', 'iframe.html'])
      await writeFile(
        path.join(directory, name),
        '<script src="./missing.js"></script>'
      )
    for (const name of ['THIRD_PARTY_NOTICES.txt', 'GRAPHORA-LICENSE.txt'])
      await writeFile(path.join(directory, name), 'License fixture')
    assert.deepEqual(await artifactErrors(directory, complete().map), [
      'Missing artifact resource ./missing.js',
      'Missing artifact resource ./missing.js'
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('an SDK change after assembly invalidates the built public inventory', () => {
  const built = {
    entries: [],
    contracts: [{ id: 'old', signature: 'before' }],
    features: [],
    demos: []
  }
  const current = {
    entries: [],
    symbols: [
      { id: 'old', signature: 'after' },
      { id: 'new', signature: 'new' }
    ],
    features: ['new-feature'],
    demos: []
  }
  assert.deepEqual(compareInventory(current, built), [
    'Changed public contract after the site build: old',
    'Missing from built public contract inventory: new',
    'Missing from built feature inventory: new-feature'
  ])
})

test('published type evidence requires the linked scenario and the exact visible line', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'catalog-type-evidence-'))
  try {
    const { map } = complete()
    const source = 'apps/storybook/src/recipes/store.ts'
    const code = 'const store = createGraphStore(graph)'
    await mkdir(path.dirname(path.join(directory, source)), { recursive: true })
    await writeFile(path.join(directory, source), '// Example\n' + code + '\n')
    const [row] = map.contracts
    row.evidence = {
      story: row.stories[0],
      source,
      line: 2,
      code,
      mode: 'runtime'
    }
    assert.deepEqual(await typeEvidenceErrors(map, directory), [])
    row.canonical = row.id
    row.signature = 'verified typing'
    const alias = {
      ...row,
      id: 'same-typed-contract',
      evidence: { ...row.evidence, mode: 'type', through: row.id }
    }
    map.contracts.push(alias)
    assert.deepEqual(await typeEvidenceErrors(map, directory), [])
    alias.signature = 'different typing'
    assert.deepEqual(await typeEvidenceErrors(map, directory), [
      'Invalid canonical type evidence for ' + alias.id
    ])
    map.contracts.pop()
    row.evidence.line = 1
    assert.deepEqual(await typeEvidenceErrors(map, directory), [
      'Stale type evidence source for ' + row.id
    ])
    row.evidence.story = 'graphs--missing'
    assert.deepEqual(await typeEvidenceErrors(map, directory), [
      'Invalid type evidence for ' + row.id
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('an API value cannot substitute a typing reference for behavior', () => {
  const { map, index } = complete()
  const [row] = map.contracts
  row.kind = 'value'
  row.stories = []
  row.typeValues = {
    example: 'const values = ["item"]',
    cases: [['item', 'An actual public value.']]
  }
  assert.deepEqual(coverageErrors(map, index), [
    'Missing public contract ' + row.id
  ])
  const expected = new Map([[row.id, row.typeValues]])
  assert.deepEqual(typeValueErrors(map.contracts, expected), [
    'Invalid published type values for ' + row.id
  ])
  row.kind = 'type'
  assert.deepEqual(typeValueErrors(map.contracts, expected), [])
  row.typeValues = { ...row.typeValues, cases: [] }
  assert.deepEqual(typeValueErrors(map.contracts, expected), [
    'Invalid published type values for ' + row.id
  ])
})

test('type values fail when a published literal is missing or a value was never declared', () => {
  const id = '@graphspotlight/renderer#RenderMode'
  const inventory = {
    symbols: [
      {
        id,
        kind: 'type',
        name: 'RenderMode',
        entry: '@graphspotlight/renderer',
        declaration: 'export type RenderMode = "synchronous" | "scheduled"'
      }
    ]
  }
  const cases = [
    ['synchronous', 'Render as part of the update.'],
    ['scheduled', 'Delegate to the render scheduler.']
  ]
  assert.equal(
    publicTypeValues(inventory, { [id]: cases }).rows.get(id).cases.length,
    2
  )
  assert.throws(
    () => publicTypeValues(inventory, { [id]: cases.slice(1) }),
    /Values differ/
  )
  assert.throws(
    () =>
      publicTypeValues(inventory, {
        [id]: [...cases, ['deferred', 'Defer the frame to the future.']]
      }),
    /Values differ/
  )
})

test('the public inventory retains class operations and ignores emitted JavaScript private markers', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'catalog-private-field-'))
  try {
    const owner = path.join(directory, 'packages', 'sample')
    await mkdir(path.join(owner, 'dist'), { recursive: true })
    await mkdir(path.join(directory, 'examples'))
    await writeFile(
      path.join(directory, 'examples', 'manifest.json'),
      '{"examples":[]}'
    )
    await writeFile(
      path.join(owner, 'package.json'),
      JSON.stringify({
        name: '@graphspotlight/sample',
        exports: { '.': { types: './dist/index.d.ts' } }
      })
    )
    await writeFile(
      path.join(owner, 'dist', 'index.d.ts'),
      'export declare class Sample { #private; private legacy; run(): void }'
    )
    assert.deepEqual(
      inventory(directory).symbols.map(({ id }) => id),
      ['@graphspotlight/sample#Sample', '@graphspotlight/sample#Sample.run']
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
