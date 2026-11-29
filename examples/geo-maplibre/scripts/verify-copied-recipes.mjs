import assert from 'node:assert/strict'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from '../../../scripts/packed-consumer.mjs'

if (process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch))
  throw new Error('This fixture supports Linux x64 and ARM64 only.')
const example = fileURLToPath(new URL('..', import.meta.url))
const root = path.resolve(example, '../..')
const output = path.resolve(
  process.argv[2] ?? path.join(example, 'test-results/installed-recipes')
)
await mkdir(output, { recursive: true })
const require = createRequire(path.join(example, 'package.json'))
const viteSource = path.dirname(require.resolve('vite/package.json'))
const esbuildSource = path.dirname(
  createRequire(path.join(viteSource, 'package.json')).resolve(
    'esbuild/package.json'
  )
)
const rollupSource = path.dirname(
  createRequire(path.join(viteSource, 'package.json')).resolve(
    'rollup/package.json'
  )
)
const libc = process.report.getReport().header.glibcVersionRuntime
  ? 'gnu'
  : 'musl'
const esbuildBinary = `@esbuild/linux-${process.arch}`
const rollupBinary = `@rollup/rollup-linux-${process.arch}-${libc}`
await withPackedConsumer(
  root,
  async ({
    consumer,
    run,
    artifacts,
    externalSources,
    installation,
    versionChecks
  }) => {
    await cp(
      path.join(example, 'recipes'),
      path.join(consumer, 'copied-recipes'),
      { recursive: true }
    )
    await cp(
      path.join(example, 'public/recipes'),
      path.join(consumer, 'owned-inputs'),
      { recursive: true }
    )
    await cp(
      path.join(example, 'scripts/copied-consumer-driver.mjs'),
      path.join(consumer, 'driver.mjs')
    )
    // Runtime source, HTML and Vite config are copied byte-for-byte. The public
    // version template resolves through local tarballs, not an unpublished registry.
    for (const name of [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml'
    ])
      await cp(
        path.join(consumer, name),
        path.join(output, 'installed-' + name)
      )
    await writeFile(
      path.join(output, 'preparation.json'),
      JSON.stringify(
        {
          revision: run('git', ['rev-parse', 'HEAD']).trim(),
          sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
          node: process.version,
          artifacts,
          externalSources,
          installation,
          versionChecks,
          scope:
            'Fresh offline installed public tarballs; exact displayed source/HTML/config bytes, local version substitution and user-owned data fixtures.'
        },
        null,
        2
      ) + '\n'
    )
    run(process.execPath, ['driver.mjs', output], consumer)
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/adapter-maplibre',
      '@graphspotlight/adapter-csv',
      '@graphspotlight/react',
      'maplibre-gl',
      'react',
      'react-dom',
      '@types/react',
      '@types/react-dom',
      'typescript',
      'vite',
      'playwright',
      esbuildBinary,
      rollupBinary
    ],
    npmPackedDependencies: [esbuildBinary],
    extraDependencies: [
      { name: 'maplibre-gl', from: example },
      { name: 'vite', from: example },
      { name: esbuildBinary, from: esbuildSource },
      { name: rollupBinary, from: rollupSource },
      { name: 'playwright', from: path.join(root, 'packages/export-browser') }
    ]
  }
)
const report = JSON.parse(
  await readFile(path.join(output, 'report.json'), 'utf8')
)
assert.equal(report.cases.length, 2)
process.stdout.write(
  `Installed copied recipes passed: ${report.cases.length} frameworks.\n`
)
