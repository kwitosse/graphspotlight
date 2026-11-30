import assert from 'node:assert/strict'
import { copyFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export const frameworkArtifactConsumers = {
  '@graphspotlight/angular': {
    fixture: 'angular',
    peers: ['@angular/compiler', '@angular/core', 'rxjs']
  },
  '@graphspotlight/svelte': {
    fixture: 'svelte',
    peers: ['svelte'],
    loader: 'svelte-loader.mjs'
  }
}

export async function checkFrameworkArtifacts({ root, run, installConsumer }) {
  const results = {}
  for (const [name, { fixture, peers, loader }] of Object.entries(
    frameworkArtifactConsumers
  )) {
    const { consumer, installation } = await installConsumer(fixture, [
      name,
      '@graphspotlight/core',
      'typescript',
      ...peers
    ])
    const probe = `${fixture}.mjs`
    for (const file of [`${fixture}.ts`, probe, ...(loader ? [loader] : [])])
      await copyFile(
        path.join(root, 'scripts/framework-artifact-fixtures', file),
        path.join(consumer, file)
      )
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--noEmit',
        '--target',
        'ES2022',
        '--module',
        'NodeNext',
        `${fixture}.ts`
      ],
      consumer
    )
    const result = JSON.parse(run(process.execPath, [probe], consumer))
    const modules = await realpath(path.join(consumer, 'node_modules'))
    const installed = await realpath(path.join(modules, name))
    const entry = await realpath(result.entry)
    assert.ok(installed.startsWith(modules + path.sep), installed)
    assert.ok(entry.startsWith(installed + path.sep), entry)
    results[fixture] = {
      package: name,
      installation,
      types: 'passed',
      ...result
    }
  }
  return results
}
