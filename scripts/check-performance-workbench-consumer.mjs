// Build and execute the same comparison pages with separately installed SDK tarballs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'
import { runWorkbench } from './performance-workbench.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? 'dist/workbench-packed-consumer.json'
)
const inputs = [
  'medium-graph/src/fixture.ts',
  'workbench-fixture.ts',
  'layout-comparison/index.html',
  'layout-comparison/src',
  'renderer-comparison/index.html',
  'renderer-comparison/src'
]
const dependencyNames = [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/interactions',
  '@graphspotlight/layouts',
  '@graphspotlight/layout-webgl',
  '@graphspotlight/layer-density',
  '@graphspotlight/renderer',
  '@graphspotlight/renderer-webgl',
  'typescript'
]
const git = (...args) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()

await withPackedConsumer(
  repo,
  async ({ consumer, run, artifacts, installation }) => {
    const source = path.join(consumer, 'performance')
    for (const relative of inputs) {
      const destination = path.join(source, relative)
      await mkdir(path.dirname(destination), { recursive: true })
      await cp(path.join(repo, 'examples/performance', relative), destination, {
        recursive: true
      })
    }
    await writeFile(
      path.join(consumer, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true,
          noEmit: true,
          lib: ['ES2022', 'DOM'],
          types: []
        },
        include: ['performance/**/*.ts']
      })
    )
    run('pnpm', ['exec', 'tsc', '-p', 'tsconfig.json'], consumer)

    const root = path.join(consumer, 'dist')
    for (const recipe of ['layout-comparison', 'renderer-comparison'])
      await build({
        root: path.join(source, recipe),
        configFile: false,
        base: './',
        logLevel: 'warn',
        build: {
          outDir: path.join(root, 'performance', recipe),
          emptyOutDir: true
        }
      })

    const report = await runWorkbench({
      root,
      nodes: 64,
      seed: 0,
      iterations: 8,
      frames: 8,
      warmups: 1,
      runs: 1,
      graphics: 'disabled'
    })
    assert.deepEqual(
      report.scenarios.map(({ fixture }) => [
        fixture.shape,
        fixture.nodeCount,
        fixture.edgeCount
      ]),
      [
        ['grid', 64, 112],
        ['tree', 64, 63],
        ['dense-hubs', 64, 128]
      ]
    )
    for (const scenario of report.scenarios) {
      assert.equal(scenario.fixture.seed, 0)
      assert.equal(scenario.layout.length, 1)
      assert.equal(scenario.canvas.length, 1)
      assert.equal(scenario.webgl.length, 1)
      assert.equal(scenario.layout[0].webgl.backend, 'cpu')
      assert.ok(scenario.layout[0].webgl.fallbackReason)
      assert.equal(scenario.webgl[0].actual, 'canvas')
      assert.ok(scenario.webgl[0].fallbackReason)
    }
    await mkdir(path.dirname(output), { recursive: true })
    await writeFile(
      output,
      JSON.stringify(
        {
          revision: git('rev-parse', 'HEAD'),
          sourceStatus: git('status', '--porcelain'),
          installation,
          artifacts,
          ...report
        },
        null,
        2
      ) + '\n'
    )
    process.stdout.write(`Packed workbench consumer passed: ${output}\n`)
  },
  { consumerDependencies: dependencyNames }
)
