import assert from 'node:assert/strict'
import { copyFile, readFile, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export const frameworkArtifactConsumers = {
  '@graphspotlight/angular': {
    fixture: 'angular',
    readmeLanguage: 'ts',
    example: 'service-graph.ts',
    peers: ['@angular/compiler', '@angular/core', 'rxjs']
  },
  '@graphspotlight/svelte': {
    fixture: 'svelte',
    readmeLanguage: 'svelte',
    example: 'App.svelte',
    peers: ['svelte'],
    loader: 'svelte-loader.mjs'
  }
}

export async function checkFrameworkArtifacts({ root, run, installConsumer }) {
  const results = {}
  for (const [
    name,
    { fixture, peers, loader, readmeLanguage, example }
  ] of Object.entries(frameworkArtifactConsumers)) {
    const { consumer, installation } = await installConsumer(fixture, [
      name,
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/interactions',
      '@graphspotlight/layouts',
      '@graphspotlight/renderer',
      'typescript',
      ...peers
    ])
    const modules = await realpath(path.join(consumer, 'node_modules'))
    const installed = await realpath(path.join(modules, name))
    assert.ok(installed.startsWith(modules + path.sep), installed)
    const readme = await readFile(path.join(installed, 'README.md'), 'utf8')
    assert.equal(readme.split(/\r?\n/, 1)[0], `# ${name}`)
    const fence = '```'
    // Excerpts without an import cannot run alone. "pnpm docs:examples:check"
    // covers those.
    const examples = [
      ...readme.matchAll(
        new RegExp(
          `^${fence}${readmeLanguage}\\r?\\n([\\s\\S]*?)^${fence}\\r?$`,
          'gm'
        )
      )
    ]
      .map(([, source]) => source)
      .filter((source) => source.includes(`from '${name}'`))
    assert.equal(
      examples.length,
      1,
      `${name}: expected one complete README example`
    )
    const [exampleSource] = examples
    await writeFile(path.join(consumer, example), exampleSource)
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
    if (fixture === 'angular') {
      const config = path.join(consumer, 'tsconfig.readme.json')
      await writeFile(
        config,
        JSON.stringify({
          files: [example],
          compilerOptions: {
            strict: true,
            experimentalDecorators: true,
            target: 'ES2022',
            module: 'NodeNext',
            outDir: 'readme-build'
          },
          angularCompilerOptions: { strictTemplates: true }
        })
      )
      run(
        'pnpm',
        [
          '--dir',
          path.join(root, 'packages/angular'),
          'exec',
          'ngc',
          '-p',
          config
        ],
        consumer
      )
    }
    const result = JSON.parse(
      run(process.execPath, loader ? [probe, example] : [probe], consumer)
    )
    const entry = await realpath(result.entry)
    assert.ok(entry.startsWith(installed + path.sep), entry)
    results[fixture] = {
      package: name,
      installation,
      types: 'passed',
      readmeExample:
        fixture === 'angular'
          ? 'strict Angular template compilation'
          : 'Svelte client compilation and server render',
      ...result
    }
  }
  return results
}
