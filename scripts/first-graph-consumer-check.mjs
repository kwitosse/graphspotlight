import assert from 'node:assert/strict'
import process from 'node:process'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { createRequire } from 'node:module'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? 'docs/evidence/first-own-graph-2026-11-18'
)
const require = createRequire(path.join(root, 'package.json'))
const esbuildSource = path.dirname(require.resolve('esbuild/package.json'))
const viteSource = path.dirname(require.resolve('vite/package.json'))
const rollupSource = path.dirname(
  createRequire(path.join(viteSource, 'package.json')).resolve(
    'rollup/package.json'
  )
)
const libc = process.report.getReport().header.glibcVersionRuntime
  ? 'gnu'
  : 'musl'
await mkdir(output, { recursive: true })
await withPackedConsumer(
  root,
  async ({
    consumer,
    run,
    artifacts,
    installation,
    versionChecks,
    externalPacking
  }) => {
    const sources = {}
    for (const framework of ['vanilla', 'react']) {
      const directory = `examples/${framework}/first-graph`
      for (const file of [
        'index.html',
        'src/style.css',
        `src/main.${framework === 'react' ? 'tsx' : 'ts'}`
      ]) {
        const relative = `${directory}/${file}`
        const original = await readFile(path.join(root, relative))
        await mkdir(path.dirname(path.join(consumer, relative)), {
          recursive: true
        })
        await cp(path.join(root, relative), path.join(consumer, relative))
        assert.deepEqual(
          await readFile(path.join(consumer, relative)),
          original
        )
        sources[relative] = createHash('sha256').update(original).digest('hex')
      }
      const docs = await readFile(
        path.join(root, `docs/getting-started/${framework}.md`),
        'utf8'
      )
      for (const file of [
        'index.html',
        'src/style.css',
        `src/main.${framework === 'react' ? 'tsx' : 'ts'}`
      ])
        assert.ok(docs.includes(`<<< ../../${directory}/${file}`))
      assert.ok(docs.includes('<<< ../../examples/shared/first-own-graph.ts'))
    }
    const shared = 'examples/shared/first-own-graph.ts'
    await mkdir(path.join(consumer, 'examples/shared'), { recursive: true })
    await cp(path.join(root, shared), path.join(consumer, shared))
    sources[shared] = createHash('sha256')
      .update(await readFile(path.join(root, shared)))
      .digest('hex')
    await cp(
      path.join(root, 'scripts/first-graph-consumer-driver.mjs'),
      path.join(consumer, 'driver.mjs')
    )
    await writeFile(
      path.join(consumer, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          jsx: 'react-jsx',
          types: ['vite/client'],
          skipLibCheck: true
        },
        include: ['examples/**/*.ts', 'examples/**/*.tsx']
      })
    )
    run(
      process.execPath,
      ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
      consumer
    )
    run(process.execPath, ['driver.mjs', output], consumer)
    const result = JSON.parse(
      await readFile(path.join(output, 'browser.json'), 'utf8')
    )
    for (const name of ['package.json', 'package-lock.json'])
      await cp(path.join(consumer, name), path.join(output, `consumer-${name}`))
    const report = {
      status: 'passed',
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
      node: process.version,
      sourceDepsManagement:
        process.env.pnpm_config_verify_deps_before_run ?? null,
      sources,
      artifacts,
      installation,
      versionChecks,
      externalPacking,
      result,
      scope:
        'Exact displayed canonical sources copied unchanged; installed declarations and browser build use public tarballs without aliases. Local npm offline installation, not registry publication or observed user acceptance.'
    }
    await writeFile(
      path.join(output, 'report.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    process.stdout.write(
      JSON.stringify({
        status: report.status,
        cases: result.cases.length,
        sources
      }) + '\n'
    )
  },
  {
    packageManager: 'npm',
    npmPackedDependencies: ['@esbuild/linux-x64'],
    consumerDependencies: [
      '@graphora/core',
      '@graphora/engine',
      '@graphora/interactions',
      '@graphora/layouts',
      '@graphora/renderer',
      '@graphora/react',
      'react',
      'react-dom',
      '@types/react',
      '@types/react-dom',
      'typescript',
      'vite',
      'playwright',
      '@esbuild/linux-x64',
      `@rollup/rollup-linux-x64-${libc}`
    ],
    extraDependencies: [
      { name: 'vite', from: root },
      { name: '@esbuild/linux-x64', from: esbuildSource },
      { name: `@rollup/rollup-linux-x64-${libc}`, from: rollupSource },
      { name: 'playwright', from: path.join(root, 'packages/export-browser') }
    ]
  }
)
