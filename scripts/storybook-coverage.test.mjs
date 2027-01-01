import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { publicTypeValues } from './storybook-type-values.mjs'
import { connectPublicReferences } from './storybook-references.mjs'
import { inventory } from './storybook-inventory.mjs'
import {
  artifactErrors,
  compareInventory,
  coverageErrors,
  packCoverage,
  typeEvidenceErrors,
  typeValueErrors,
  unpackCoverage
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
  map.contracts[0].evidence = { story: map.stories[0].id }
  assert.deepEqual(coverageErrors(map, index), [])
})

test('the published mapping names stories and sources by place and reads back unchanged', () => {
  const { map } = complete()
  map.stories.unshift({ id: 'graphs--first', test: 'first', title: 'First' })
  const source = 'apps/storybook/src/recipes/store.ts'
  map.contracts[0].evidence = { story: 'graphs--store', source, line: 3 }
  const packed = packCoverage(map)
  assert.deepEqual(packed.contracts[0].stories, [1])
  assert.deepEqual(packed.contracts[0].evidence, {
    story: 1,
    source: 0,
    line: 3
  })
  assert.deepEqual(packed.sources, [source])
  assert.deepEqual(unpackCoverage(packed), map)
  map.contracts[0].stories.push('graphs--gone')
  assert.throws(() => packCoverage(map), /Unknown story graphs--gone/)
  packed.contracts[0].stories.push(9)
  assert.throws(() => unpackCoverage(packed), /Unknown story 9/)
})

test('the published mapping names entry points by place', () => {
  const { map } = complete()
  const [entry, name] = ['@graphspotlight/core', '#createGraphStore']
  map.entries = [{ id: '@graphspotlight/react' }, { id: entry }]
  map.contracts[0].entry = entry
  const packed = packCoverage(map)
  assert.equal(packed.contracts[0].id, '1' + name)
  assert.equal('entry' in packed.contracts[0], false)
  assert.deepEqual(unpackCoverage(packed), map)
  packed.entries.pop()
  assert.throws(() => unpackCoverage(packed), /Unknown entry point 1/)
})

test('a story association without checked source evidence cannot cover an API', () => {
  const { map, index } = complete()
  assert.deepEqual(coverageErrors(map, index), [
    'Missing public contract @graphspotlight/core#createGraphStore'
  ])
})

test('unmapped API exports or new feature tags fail coverage', () => {
  const { map, index } = complete()
  map.contracts[0].evidence = { story: map.stories[0].id }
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
  assert.equal(errors.length, 4)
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

test('typed Angular evidence must stay with the built Angular preview and its linked source', async () => {
  const directory = await mkdtemp(
    path.join(tmpdir(), 'catalog-angular-evidence-')
  )
  try {
    const { map } = complete()
    const [scenario] = map.stories
    const [row] = map.contracts
    const source = 'examples/angular/basic/src/main.ts'
    const code = 'graph.ready.subscribe(onReady)'
    await mkdir(path.dirname(path.join(directory, source)), { recursive: true })
    await writeFile(path.join(directory, source), code + '\n')
    Object.assign(scenario, {
      id: 'integration-demos--angular-basic',
      kind: 'demo',
      links: ['../source/' + source]
    })
    row.stories = [scenario.id]
    row.evidence = {
      story: scenario.id,
      source,
      line: 1,
      code,
      mode: 'runtime',
      example: true
    }
    assert.deepEqual(await typeEvidenceErrors(map, directory), [])
    scenario.id = 'integration-demos--svelte-basic'
    row.stories = [scenario.id]
    row.evidence.story = scenario.id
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

test('a new alias option and discriminant require their own checked story evidence', async () => {
  const ws = await mkdtemp(path.join(tmpdir(), 'catalog-alias-coverage-'))
  const id = '@graphspotlight/sample#Options'
  const story = {
    id: 'graphs--store',
    test: 'sample',
    title: 'Sample',
    search: ''
  }
  try {
    await mkdir(path.join(ws, 'examples'), { recursive: true })
    await mkdir(path.join(ws, 'packages/sample/dist'), { recursive: true })
    await writeFile(path.join(ws, 'examples/manifest.json'), '{"examples":[]}')
    await writeFile(
      path.join(ws, 'packages/sample/package.json'),
      '{"name":"@graphspotlight/sample","exports":{".":{"types":"./dist/index.d.ts"}}}'
    )
    const declaration = path.join(ws, 'packages/sample/dist/index.d.ts')
    await writeFile(
      declaration,
      'export type Options = { color?: string; runtime?: Readonly<{ pending?: number }> } & ({ kind: "line" | "polyline"; width: number } | { kind: "text"; op: "body"; font: string } | Readonly<{ kind: "text"; op: "title"; font: string }>)'
    )
    await writeFile(
      path.join(ws, 'scene.ts'),
      [
        "import type { Options } from '@graphspotlight/sample'",
        'export const visible: Options = { kind: "line", width: 40 }'
      ].join('\n')
    )
    const publicApi = inventory(ws)
    const proof = connectPublicReferences(
      publicApi,
      [{ relative: 'scene.ts', story, verifyTypeEvidence: true }],
      ws
    )
    const { map, index } = complete()
    map.stories = [story]
    map.contracts = publicApi.symbols.map((row) => ({
      ...row,
      stories: story.references.includes(row.id) ? [story.id] : [],
      evidence: proof.get(row.id)
    }))
    // Existing parent and line branch evidence cannot satisfy either addition.
    assert.ok(proof.has(id))
    assert.ok(proof.has(id + '.[kind=line].width'))
    assert.deepEqual(
      coverageErrors(map, index).filter((error) =>
        error.startsWith('Missing public contract')
      ),
      [
        'Missing public contract ' + id + '.[kind=polyline].kind',
        'Missing public contract ' + id + '.[kind=polyline].width',
        'Missing public contract ' + id + '.[op=body].font',
        'Missing public contract ' + id + '.[op=body].kind',
        'Missing public contract ' + id + '.[op=body].op',
        'Missing public contract ' + id + '.[op=title].font',
        'Missing public contract ' + id + '.[op=title].kind',
        'Missing public contract ' + id + '.[op=title].op',
        'Missing public contract ' + id + '.color',
        'Missing public contract ' + id + '.runtime',
        'Missing public contract ' + id + '.runtime.pending'
      ]
    )
  } finally {
    await rm(ws, { recursive: true, force: true })
  }
})

test('a package-local type cannot hide a public field or credit a different generic receiver', async () => {
  const workspace = await mkdtemp(
    path.join(tmpdir(), 'catalog-dependent-type-')
  )
  const entry = '@graphspotlight/sample'
  const target = path.join(workspace, 'packages', 'sample')
  try {
    await mkdir(path.join(workspace, 'examples'))
    await mkdir(path.join(target, 'dist'), { recursive: true })
    await writeFile(
      path.join(workspace, 'examples/manifest.json'),
      '{"examples":[]}'
    )
    await writeFile(
      path.join(target, 'package.json'),
      JSON.stringify({
        name: entry,
        exports: { '.': { types: './dist/index.d.ts' } }
      })
    )
    await writeFile(
      path.join(target, 'dist/index.d.ts'),
      [
        'interface Change<T> { before: T; correction?: T; next?: Change<T> }',
        'interface Message { revision: number; inherited?: string }',
        'export interface Node { id: number }',
        'export interface Edge { id: string }',
        'export interface First extends Message { type: "first" }',
        'export interface Second extends Message { type: "second" }',
        'export interface Props extends Message { type: "props" }',
        'export interface Handle extends Message { type: "handle" }',
        'export interface Result { nodes: readonly Change<Node>[]; edges: readonly Change<Edge>[] }',
        'export {}'
      ].join('\n')
    )
    await writeFile(
      path.join(workspace, 'scene.ts'),
      [
        "import type { First, Handle, Props, Result } from '@graphspotlight/sample'",
        'export const props: Props & { key?: string } = { type: "props", revision: 1 }',
        'export const inspect = (',
        '  result: Result,',
        '  first: First,',
        '  handle: Handle | null,',
        '  either: First | Handle',
        ') => ({',
        '  previous: result.nodes[0].before.id,',
        '  revision: first.revision,',
        '  current: handle?.revision,',
        '  unclear: either.inherited',
        '})'
      ].join('\n')
    )
    const story = {
      id: 'graphs--store',
      test: 'dependent-contract',
      title: 'Dependent contract'
    }
    const declared = inventory(workspace)
    const proof = connectPublicReferences(
      declared,
      [{ relative: 'scene.ts', story, verifyTypeEvidence: true }],
      workspace
    )
    const { map, index } = complete()
    map.stories = [story]
    map.contracts = declared.symbols.map((row) => ({
      ...row,
      stories: story.references.includes(row.id) ? [story.id] : [],
      evidence: proof.get(row.id)
    }))
    const errors = coverageErrors(map, index)
    for (const id of [
      entry + '#Result.nodes[].before',
      entry + '#First.revision',
      entry + '#Props.revision',
      entry + '#Handle.revision'
    ]) {
      assert.ok(
        proof.has(id),
        JSON.stringify({
          id,
          references: story.references,
          declaration: declared.symbols.find((row) => row.id === id)
        })
      )
      assert.ok(!errors.includes('Missing public contract ' + id))
    }
    for (const id of [
      entry + '#Result.nodes[].correction',
      entry + '#Result.edges[].before',
      entry + '#First.inherited',
      entry + '#Second.revision'
    ]) {
      assert.ok(!proof.has(id), id)
      assert.ok(errors.includes('Missing public contract ' + id))
    }
    const rows = declared.symbols
    assert.equal(
      rows.some(({ id }) => id.startsWith(entry + '#Change')),
      false
    )
    assert.equal(
      rows.some(({ id }) => id.includes('next.next')),
      false
    )
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test('type evidence identifies actual public members and shorthand values without guessing from structural names', async () => {
  const workspace = await mkdtemp(
    path.join(tmpdir(), 'catalog-inferred-field-')
  )
  const src = 'scenario.ts'
  const member = '@graphspotlight/contracts#Notice'
  const item = '@graphspotlight/sample'
  try {
    await mkdir(path.join(workspace, 'examples'))
    await writeFile(
      path.join(workspace, 'examples', 'manifest.json'),
      '{"examples":[]}'
    )
    async function pack(name, declaration, entry = 'index') {
      const owner = path.join(workspace, 'packages', name)
      await mkdir(path.join(owner, 'dist'), { recursive: true })
      await writeFile(
        path.join(owner, 'package.json'),
        JSON.stringify({
          name: '@graphspotlight/' + name,
          exports: { '.': { types: './dist/' + entry + '.d.ts' } }
        })
      )
      await writeFile(path.join(owner, 'dist', entry + '.d.ts'), declaration)
    }
    await pack(
      'contracts',
      'export interface Notice { signal: string; mode: string; ignored: string; release(): void }'
    )
    await pack(
      'sample',
      [
        "import type { Notice } from '../../contracts/dist/index.js'",
        'export declare function getNotice(): Notice',
        'export interface Retry { attempts?: number; strategy?: string }',
        'export declare function configure(options: { retry?: Retry }): void',
        'export interface LocalMode { kind: "local"; interval: number }',
        'export interface RemoteMode { kind: "remote"; interval: number }',
        'export declare function setMode(config: LocalMode | RemoteMode): void',
        'export declare function readMode(): LocalMode | RemoteMode',
        'export declare const packageName: string',
        'export interface Socket { on(type: "message"): void; on(type: "error"): void }',
        'export declare const socket: Socket',
        'export declare function unused(): never'
      ].join('\n')
    )
    await writeFile(
      path.join(workspace, src),
      [
        "import { configure, getNotice, packageName, readMode, setMode, socket, unused } from '@graphspotlight/sample'",
        'const notice = getNotice()',
        'export const verified = { packageName, signal: notice["signal"] }',
        'export const currentMode = notice.mode',
        'notice.release()',
        'const local = { ignored: 42 }',
        'export const structuralLookalike = local.ignored',
        'export type NoObservedBehavior = typeof unused',
        'export type NoActualCall = typeof notice.release',
        'configure({ retry: { attempts: 3 } })',
        'setMode({ kind: "local", interval: 4 })',
        'export const ambiguousMode = readMode().interval',
        'socket.on("message")'
      ].join('\n')
    )
    const story = { id: 'sample--read-notice', references: [], search: '' }
    const evidence = connectPublicReferences(
      inventory(workspace),
      [
        {
          relative: src,
          story,
          verifyTypeEvidence: true
        }
      ],
      workspace
    )
    assert.deepEqual(story.references, [
      member,
      member + '.mode',
      member + '.release',
      member + '.signal',
      item + '#LocalMode',
      item + '#LocalMode.interval',
      item + '#LocalMode.kind',
      item + '#Retry',
      item + '#Retry.attempts',
      item + '#Socket',
      item + '#Socket.on',
      item + '#Socket.on[message]',
      item + '#configure',
      item + '#configure.(options).retry',
      item + '#getNotice',
      item + '#packageName',
      item + '#readMode',
      item + '#setMode',
      item + '#socket'
    ])
    assert.equal(evidence.get(member).mode, 'type')
    assert.equal(evidence.get(member + '.signal').mode, 'runtime')
    assert.equal(evidence.get(member + '.release').line, 5)
    assert.equal(evidence.get(item + '#packageName').line, 3)
    assert.equal(
      evidence.get(item + '#Retry.attempts').code,
      'configure({ retry: { attempts: 3 } })'
    )
    assert.equal(evidence.get(item + '#configure.(options).retry').line, 10)
    assert.equal(evidence.get(item + '#LocalMode.interval').line, 11)
    assert.equal(evidence.has(item + '#Socket.on[error]'), false)
    assert.equal(evidence.has(item + '#RemoteMode.interval'), false)
    assert.equal(evidence.has(item + '#Retry.strategy'), false)
    assert.equal(evidence.has(member + '.ignored'), false)
    assert.equal(evidence.has(item + '#unused'), false)
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test('only positive, typed assertions in the selected public case prove inspected fields', async () => {
  const workspace = await mkdtemp(
    path.join(tmpdir(), 'catalog-assertion-evidence-')
  )
  const relative = 'tests/sample.test.ts'
  const owner = '@graphspotlight/sample'
  const report = owner + '#Report'
  const detail = owner + '#Entry'
  const scenario = {
    id: 'contract-sample--inspect',
    kind: 'contract',
    test: relative + '#inspect',
    references: [],
    search: ''
  }
  try {
    for (const directory of [
      'examples',
      'tests',
      'packages/sample/dist',
      'node_modules/vitest'
    ])
      await mkdir(path.join(workspace, directory), { recursive: true })
    await writeFile(
      path.join(workspace, 'examples/manifest.json'),
      '{"examples":[]}'
    )
    await writeFile(
      path.join(workspace, 'node_modules/vitest/package.json'),
      '{"types":"index.d.ts"}'
    )
    await writeFile(
      path.join(workspace, 'node_modules/vitest/index.d.ts'),
      [
        'interface Match { toMatchObject(expected: unknown): void; not: Match }',
        'export declare function expect(value: unknown): Match'
      ].join('\n')
    )
    await writeFile(
      path.join(workspace, 'packages/sample/package.json'),
      JSON.stringify({
        name: owner,
        exports: { '.': { types: './dist/index.d.ts' } }
      })
    )
    await writeFile(
      path.join(workspace, 'packages/sample/dist/index.d.ts'),
      [
        'export interface Entry { label: string; ignored: string }',
        'export interface Report { entries: readonly Entry[]; checks: number; negative: string; dummy: boolean }',
        'export declare function getReport(): Report'
      ].join('\n')
    )
    const source = [
      "import { expect } from 'vitest'",
      "import { getReport } from '@graphspotlight/sample'",
      'function localReport() { return getReport() }',
      'const report = localReport()',
      'expect(report).toMatchObject({ entries: [{ label: "visible" }], checks: "invalid expected type" })',
      'expect(report).not.toMatchObject({ negative: "hidden" })',
      'const unrelated = { missing: 1, ignored: "local" }',
      'expect(unrelated).toMatchObject({ ignored: "local", missing: 1 })',
      'function assertLocally(value: unknown) { return { toMatchObject(expected: unknown) { return [value, expected] } } }',
      'assertLocally(report).toMatchObject({ dummy: true })',
      'expect(report).toMatchObject({ checks: 8 })'
    ].join('\n')
    await writeFile(path.join(workspace, relative), source)
    const evidence = connectPublicReferences(
      inventory(workspace),
      [
        {
          relative,
          story: scenario,
          fixtureAssertions: true,
          start: 0,
          end: source.lastIndexOf('\n')
        }
      ],
      workspace
    )
    assert.equal(evidence.get(report + '.entries').fixture, true)
    assert.equal(evidence.get(detail + '.label').line, 5)
    for (const id of [
      report + '.checks',
      report + '.negative',
      report + '.dummy',
      detail + '.ignored'
    ])
      assert.equal(evidence.has(id), false, id)
    const relevant = {
      id: detail + '.label',
      kind: 'member',
      category: 'property',
      stories: [scenario.id],
      evidence: evidence.get(detail + '.label')
    }
    const map = { stories: [scenario], contracts: [relevant] }
    assert.deepEqual(await typeEvidenceErrors(map, workspace), [])
    scenario.test = 'tests/unrelated.test.ts#inspect'
    assert.deepEqual(await typeEvidenceErrors(map, workspace), [
      'Invalid type evidence for ' + relevant.id
    ])
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})
