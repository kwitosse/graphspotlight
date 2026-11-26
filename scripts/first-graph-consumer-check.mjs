import assert from 'node:assert/strict'
import process from 'node:process'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { createRequire } from 'node:module'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { quickStartSources } from './quick-start-sources.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

if (process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch))
  throw new Error('This fixture supports Linux x64 and ARM64 only.')
const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const measureStartup = args.includes('--measure-startup')
const directories = args.filter((arg) => arg !== '--measure-startup')
assert.ok(
  directories.length <= 1 &&
    args.length === directories.length + Number(measureStartup),
  'Usage: first-graph-consumer-check.mjs [output-directory] [--measure-startup]'
)
const output = path.resolve(
  directories[0] ??
    (measureStartup ? 'dist/first-graph-startup' : 'dist/first-graph-consumer')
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
const esbuildBinary = `@esbuild/linux-${process.arch}`
const rollupBinary = `@rollup/rollup-linux-${process.arch}-${libc}`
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
        path.join(root, `docs/getting-started/${framework}-payments.md`),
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
    for (const framework of ['vanilla', 'react']) {
      const docs = await readFile(
        path.join(root, `docs/getting-started/${framework}.md`),
        'utf8'
      )
      for (const relative of quickStartSources(framework)) {
        assert.ok(docs.includes(`<<< ../../${relative}`), relative)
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
    }
    const shared = 'examples/shared/first-own-graph.ts'
    await mkdir(path.join(consumer, 'examples/shared'), { recursive: true })
    await cp(path.join(root, shared), path.join(consumer, shared))
    sources[shared] = createHash('sha256')
      .update(await readFile(path.join(root, shared)))
      .digest('hex')
    // Production entries stay byte-identical. A separate entry adds only a public
    // onReady extension probe to observe real development StrictMode cleanup.
    const reactRoot = path.join(consumer, 'examples/react/first-graph')
    const main = await readFile(path.join(reactRoot, 'src/main.tsx'), 'utf8')
    const devMain = main
      .replace(
        "import './style.css'",
        "import './style.css'\nimport { observeLifecycle } from './lifecycle-probe'"
      )
      .replace('<Graph\n', '<Graph\n        onReady={observeLifecycle}\n')
    assert.notEqual(devMain, main)
    await writeFile(path.join(reactRoot, 'src/main.development.tsx'), devMain)
    const html = await readFile(path.join(reactRoot, 'index.html'), 'utf8')
    await writeFile(
      path.join(reactRoot, 'index.development.html'),
      html.replace('/src/main.tsx', '/src/main.development.tsx')
    )
    const probe = `import { installGraphExtension } from '@graphora/engine'
import type { GraphRef } from '@graphora/react'
declare global { interface Window { canonicalLifecycle: string[] } }
window.canonicalLifecycle = []
export function observeLifecycle<NodeData, EdgeData>(api: GraphRef<NodeData, EdgeData>): void {
  const engine = api.getEngine()
  if (!engine) throw new Error('onReady must expose a mounted engine')
  installGraphExtension(engine, {
    id: 'canonical-lifecycle-probe', category: 'behavior',
    activate(context) {
      window.canonicalLifecycle.push('setup')
      context.onCleanup(() => window.canonicalLifecycle.push('cleanup'))
    }
  })
}
`
    await writeFile(path.join(reactRoot, 'src/lifecycle-probe.ts'), probe)
    const developmentProbe = {
      scope:
        'Separate development entry adds onReady public extension probe; production recipe files remain unchanged.',
      mainSha256: createHash('sha256').update(devMain).digest('hex'),
      probeSha256: createHash('sha256').update(probe).digest('hex')
    }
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
    run(
      process.execPath,
      ['driver.mjs', output, ...(measureStartup ? ['--measure-startup'] : [])],
      consumer
    )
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
      developmentProbe,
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
    npmPackedDependencies: [esbuildBinary],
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
      esbuildBinary,
      rollupBinary
    ],
    extraDependencies: [
      { name: 'vite', from: root },
      { name: esbuildBinary, from: esbuildSource },
      { name: rollupBinary, from: rollupSource },
      { name: 'playwright', from: path.join(root, 'packages/export-browser') }
    ]
  }
)
