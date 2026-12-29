import { log } from 'node:console'
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import process from 'node:process'
import { catalog, inventory, readJson, root } from './storybook-inventory.mjs'
import { publicTypeValues } from './storybook-type-values.mjs'

export function covered({ kind, stories, typeValues, evidence }) {
  return (
    (evidence !== undefined && stories.includes(evidence?.story)) ||
    (kind === 'type' &&
      typeof typeValues?.example === 'string' &&
      typeValues.example.trim().length > 0 &&
      Array.isArray(typeValues.cases) &&
      typeValues.cases.length > 0)
  )
}

/**
 * The published file names the entry point, the stories and the source files of a
 * contract by their place in a list. The long names, repeated for every contract,
 * took about 9 MB.
 */
export function packCoverage(map) {
  const places = new Map(map.stories.map(({ id }, place) => [id, place]))
  const sources = new Map()
  const storyPlace = (id) => {
    if (!places.has(id)) throw new Error('Unknown story ' + id)
    return places.get(id)
  }
  const sourcePlace = (source) => {
    if (!sources.has(source)) sources.set(source, sources.size)
    return sources.get(source)
  }
  const entries = new Map(map.entries?.map(({ id }, place) => [id, place]))
  const contracts = map.contracts.map(({ entry, ...row }) => ({
    ...row,
    // `4#createGraph` stands for `@graphspotlight/react#createGraph`.
    ...(entry !== undefined && {
      id: entries.get(entry) + row.id.slice(entry.length)
    }),
    stories: row.stories.map(storyPlace),
    ...(row.evidence && {
      evidence: {
        ...row.evidence,
        story: storyPlace(row.evidence.story),
        source: sourcePlace(row.evidence.source)
      }
    })
  }))
  return { ...map, contracts, sources: [...sources.keys()] }
}

function entryOf(id, entries) {
  const [, place, name] = /^(\d+)(#.*)$/s.exec(id) ?? []
  if (place === undefined) return {}
  const entry = entries[place]?.id
  if (!entry) throw new Error('Unknown entry point ' + place + ' for ' + id)
  return { id: entry + name, entry }
}

export function unpackCoverage({ sources, ...map }) {
  const storyAt = (place, row) => {
    const story = map.stories[place]
    if (!story) throw new Error('Unknown story ' + place + ' for ' + row.id)
    return story.id
  }
  return {
    ...map,
    contracts: map.contracts.map((row) => ({
      ...row,
      ...entryOf(row.id, map.entries),
      stories: row.stories.map((place) => storyAt(place, row)),
      ...(row.evidence && {
        evidence: {
          ...row.evidence,
          story: storyAt(row.evidence.story, row),
          source: sources[row.evidence.source]
        }
      })
    }))
  }
}

export function typeValueErrors(contracts, expected) {
  const errors = []
  for (const row of contracts) {
    const proof = expected.get(row.id)
    if (typeof row.typeValues === 'undefined' && !proof) continue
    if (
      row.kind !== 'type' ||
      !proof ||
      JSON.stringify(row.typeValues) !== JSON.stringify(proof)
    )
      errors.push('Invalid published type values for ' + row.id)
  }
  return errors
}

export function coverageErrors(map, index) {
  const errors = []
  const indexed = index.entries ?? {}
  const stories = new Map()
  for (const row of map.stories) {
    if (!row.id || !row.test || !row.title || stories.has(row.id))
      errors.push('Invalid story row ' + row.id)
    stories.set(row.id, row)
    if (indexed[row.id]?.type !== 'story')
      errors.push('Missing Storybook index entry ' + row.id)
  }
  for (const required of ['start--find-a-feature', 'api-index--browse-exports'])
    if (indexed[required]?.type !== 'story')
      errors.push('Missing catalog index story ' + required)
  for (const row of map.contracts) {
    const { id, stories: destinations } = row
    if (!covered(row)) errors.push('Missing public contract ' + id)
    for (const destination of destinations) {
      const story = stories.get(destination)
      // The published map leaves the references out, because they only repeat
      // the stories of each contract.
      if (!story || story.references?.includes(id) === false)
        errors.push('Invalid contract mapping ' + id + ' → ' + destination)
    }
  }
  for (const [key, rows] of [
    ['feature', map.features],
    ['demo', map.demos],
    ['standalone demo', map.standaloneDemos ?? []]
  ]) {
    for (const { id, story } of rows) {
      if (!story || !stories.has(story))
        errors.push('Missing ' + key + ' cross-reference ' + id)
    }
  }
  return errors
}

export function compareInventory(current, built) {
  const errors = []
  const scopes = [
    [
      'entry point',
      current.entries,
      built.entries,
      ({ conditions }) => JSON.stringify(conditions)
    ],
    [
      'public contract',
      current.symbols,
      built.contracts,
      ({ signature, canonical }) => JSON.stringify([signature, canonical])
    ],
    [
      'feature',
      current.features.map((id) => ({ id })),
      built.features,
      () => 'present'
    ],
    ['demo', current.demos, built.demos, () => 'present'],
    [
      'standalone demo',
      current.standaloneDemos ?? [],
      built.standaloneDemos ?? [],
      ({ previewPath, sourcePath }) => JSON.stringify([previewPath, sourcePath])
    ]
  ]
  for (const [label, latest, previous, signature] of scopes) {
    const before = new Map(previous.map((row) => [row.id, signature(row)]))
    for (const row of latest) {
      if (!before.has(row.id))
        errors.push('Missing from built ' + label + ' inventory: ' + row.id)
      else if (before.get(row.id) !== signature(row))
        errors.push('Changed ' + label + ' after the site build: ' + row.id)
      before.delete(row.id)
    }
    for (const id of before.keys())
      errors.push('Removed ' + label + ' remains in built inventory: ' + id)
  }
  return errors
}

export async function typeEvidenceErrors(map, workspace = root) {
  const errors = []
  const sources = new Map()
  const byId = new Map(map.contracts.map((row) => [row.id, row]))
  const stories = new Map(map.stories.map((row) => [row.id, row]))
  for (const item of map.contracts) {
    const proof = item.evidence
    if (proof === undefined) continue
    const scenario = proof && stories.get(proof.story)
    const allowedSource =
      typeof proof?.source === 'string' &&
      (proof.fixture === true && proof.example === undefined
        ? /^tests\/[a-z0-9-]+\.test\.ts$/.test(proof.source) &&
          scenario?.kind === 'contract' &&
          typeof scenario.test === 'string' &&
          scenario.test.startsWith(proof.source + '#')
        : proof.example === true && proof.fixture === undefined
          ? (/^examples\/(?:vanilla|react|vue|performance)\/[a-z0-9-]+\/src\/[a-z0-9-]+\.tsx?$/.test(
              proof.source
            ) ||
              /^examples\/shared\/(?:dependency-flow-session|layout-update-demo|local-group-demo)\.ts$/.test(
                proof.source
              ) ||
              {
                'examples/angular/basic/src/main.ts': 'angular-basic',
                'examples/angular/building-blocks/src/main.ts':
                  'angular-building-blocks',
                'examples/angular/node-cards/src/main.ts': 'angular-node-cards',
                'examples/svelte/basic/src/demo-bindings.ts': 'svelte-basic',
                'examples/svelte/building-blocks/src/graphs.ts':
                  'svelte-building-blocks',
                'examples/svelte/node-cards/src/tables.ts': 'svelte-node-cards'
              }[proof.source] ===
                proof.story?.replace('integration-demos--', '')) &&
            scenario?.kind === 'demo' &&
            Array.isArray(scenario.links) &&
            scenario.links.includes('../source/' + proof.source)
          : proof.fixture === undefined &&
            proof.example === undefined &&
            /^apps\/storybook\/src\/(?:recipes\/[a-z0-9-]+|showcase\/[A-Za-z0-9]+)\.tsx?$/.test(
              proof.source
            ))
    if (
      !proof ||
      !['type', 'runtime'].includes(proof.mode) ||
      (proof.mode === 'type' &&
        (item.kind === 'value' ||
          (item.category === 'method' && proof.through === undefined))) ||
      !item.stories.includes(proof.story) ||
      !allowedSource ||
      !Number.isSafeInteger(proof.line) ||
      proof.line < 1 ||
      typeof proof.code !== 'string' ||
      !proof.code.trim()
    ) {
      errors.push('Invalid type evidence for ' + item.id)
      continue
    }
    if (proof.through !== undefined) {
      const original = byId.get(proof.through)
      if (
        proof.mode !== 'type' ||
        item.id === proof.through ||
        !item.canonical ||
        original?.canonical !== item.canonical ||
        original.signature !== item.signature ||
        !original.evidence ||
        original.evidence.through !== undefined ||
        ['story', 'source', 'line', 'code', 'fixture', 'example'].some(
          (key) => original.evidence[key] !== proof[key]
        )
      )
        errors.push('Invalid canonical type evidence for ' + item.id)
    }
    if (!sources.has(proof.source)) {
      const text = await readFile(
        path.join(workspace, proof.source),
        'utf8'
      ).catch(() => '')
      sources.set(proof.source, text.split(/\r?\n/))
    }
    if (sources.get(proof.source)[proof.line - 1]?.trim() !== proof.code)
      errors.push('Stale type evidence source for ' + item.id)
  }
  return errors
}

export async function artifactErrors(directory, map) {
  const errors = []
  const mustExist = async (relative) => {
    try {
      await access(path.join(directory, relative))
    } catch {
      errors.push('Missing artifact resource ' + relative)
    }
  }
  const index = await readFile(
    path.join(directory, 'index.html'),
    'utf8'
  ).catch(() => '')
  const preview = await readFile(
    path.join(directory, 'iframe.html'),
    'utf8'
  ).catch(() => '')
  for (const [name, html] of [
    ['index.html', index],
    ['iframe.html', preview]
  ]) {
    if (!html) errors.push('Missing Storybook ' + name)
    const attributes = [
      ...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|mjs|css))["']/g)
    ]
    if (!attributes.length) errors.push('No local scripts or styles in ' + name)
    for (const [, relative] of attributes) {
      if (/^(?:[a-z]+:|\/)/i.test(relative))
        errors.push('Non-relative Storybook asset ' + relative)
      else await mustExist(relative)
    }
  }
  for (const file of await readdir(directory, { recursive: true })) {
    if (
      /(?:\.map$|task-plans|review-artifacts|(?:^|\/)\.env(?:\.|$))/.test(file)
    )
      errors.push('Unexpected public file ' + file)
  }
  for (const { id, previewPath, sourcePath } of map.standaloneDemos ?? []) {
    if (
      !/^\.\.\/[a-z0-9/-]+\/index\.html$/.test(previewPath) ||
      !/^examples\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)?\/)+[A-Za-z0-9_.-]+$/.test(
        sourcePath
      )
    ) {
      errors.push('Invalid standalone demo resource ' + id)
      continue
    }
    await mustExist(previewPath)
    await mustExist('../source/' + sourcePath)
  }
  await mustExist('THIRD_PARTY_NOTICES.txt')
  await mustExist('GRAPHORA-LICENSE.txt')
  if (!map.revision || !/^(?:local|[a-f0-9]{40})$/.test(map.revision))
    errors.push('Invalid coverage revision')
  return errors
}

async function run() {
  const directory = path.join(root, 'dist/site/storybook')
  const siteOutput = path.dirname(directory)
  const [map, index, revision] = await Promise.all([
    readFile(path.join(directory, 'coverage.json'), 'utf8').then((text) =>
      unpackCoverage(JSON.parse(text))
    ),
    readFile(path.join(directory, 'index.json'), 'utf8').then(JSON.parse),
    readFile(path.join(siteOutput, 'revision.txt'), 'utf8').then((value) =>
      value.trim()
    )
  ])
  const current = inventory()
  const typeValues = publicTypeValues(
    current,
    readJson(path.join(catalog, 'coverage/type-values.json'))
  )
  const errors = compareInventory(current, map).concat(
    typeValueErrors(map.contracts, typeValues.rows),
    coverageErrors(map, index),
    await typeEvidenceErrors(map),
    await artifactErrors(directory, map)
  )
  if (map.revision !== revision)
    errors.push('Site and Storybook revision differ')

  const entryCoverage = map.entries.filter((entry) =>
    map.contracts.some(
      (contract) =>
        contract.entry === entry.id && contract.evidence?.mode === 'runtime'
    )
  ).length
  const coverage = [
    ['Published packages', map.packages.length, map.packages.length],
    [
      'Entry points with behavioral evidence',
      entryCoverage,
      map.entries.length
    ],
    [
      'Public declaration contracts',
      map.contracts.filter(covered).length,
      map.contracts.length
    ],
    [
      'Product feature tags',
      map.features.filter(({ story }) => story).length,
      map.features.length
    ],
    [
      'Demo cross-references',
      map.demos.filter(({ story }) => story).length,
      map.demos.length
    ],
    [
      'Standalone demo cross-references',
      (map.standaloneDemos ?? []).filter(({ story }) => story).length,
      current.standaloneDemos.length
    ],
    [
      'Live and executable scenarios in the Storybook index',
      map.stories.filter(({ id }) => index.entries[id]?.type === 'story')
        .length,
      map.stories.length
    ]
  ]
  const remaining = map.entries.map(({ id: entry }) => {
    const rows = map.contracts.filter(
      (item) => item.entry === entry && !covered(item)
    )
    return {
      entry,
      types: rows
        .filter((item) => item.category === 'type')
        .map(({ id }) => id),
      runtimeValues: rows
        .filter((item) => item.category === 'value')
        .map(({ id }) => id),
      methods: rows
        .filter((item) => item.category === 'method')
        .map(({ id }) => id),
      properties: rows
        .filter((item) => item.category === 'property')
        .map(({ id }) => id)
    }
  })
  const perEntry = map.entries.map(({ id }) => {
    const rows = map.contracts.filter(({ entry }) => entry === id)
    return [id, rows.filter(covered).length, rows.length]
  })
  const summary =
    [
      '## Storybook coverage',
      '',
      'Revision `' + revision + '`',
      '',
      '| Denominator | Mapped | Total |',
      '| --- | ---: | ---: |',
      ...coverage.map(
        ([name, mapped, total]) =>
          '| ' + name + ' | ' + mapped + ' | ' + total + ' |'
      ),
      '',
      errors.length + ' missing or invalid mappings and resources.',
      '',
      '<details><summary>Open declarations by category and entry point</summary>',
      '',
      '| Entry point | Types | Runtime exports | Methods | Properties |',
      '| --- | ---: | ---: | ---: | ---: |',
      ...remaining.map(
        ({ entry, types, runtimeValues, methods, properties }) =>
          '| ' +
          [
            entry,
            types.length,
            runtimeValues.length,
            methods.length,
            properties.length
          ].join(' | ') +
          ' |'
      ),
      '',
      '</details>',
      '',
      '<details><summary>Coverage by public entry point</summary>',
      '',
      '| Entry point | Mapped | Total |',
      '| --- | ---: | ---: |',
      ...perEntry.map(
        ([id, count, total]) => '| ' + id + ' | ' + count + ' | ' + total + ' |'
      ),
      '',
      '</details>',
      '',
      ...(errors.length
        ? [
            '<details><summary>First 35 failures</summary>',
            '',
            ...errors.slice(0, 35).map((error) => '- ' + error),
            '',
            '</details>'
          ]
        : [])
    ].join('\n') + '\n'
  const output = path.join(root, 'dist/storybook-evidence')
  await mkdir(output, { recursive: true })
  await writeFile(path.join(output, 'coverage.md'), summary)
  await writeFile(
    path.join(output, 'uncovered.json'),
    JSON.stringify(errors, null, 2) + '\n'
  )
  await writeFile(
    path.join(output, 'remaining-by-entry.json'),
    JSON.stringify({ revision, entries: remaining }, null, 2) + '\n'
  )
  if (process.env.GITHUB_STEP_SUMMARY)
    await writeFile(process.env.GITHUB_STEP_SUMMARY, summary, { flag: 'a' })
  log(summary)
  if (errors.length) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await run()
