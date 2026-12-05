import { copyFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const example = path.join(root, 'examples/vanilla/local-layout-constraints')
const output = path.resolve(process.argv[2] ?? 'dist/local-layout-constraints')
await mkdir(output, { recursive: true })
const sdk = [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/layouts'
]
await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts, installation }) => {
    for (const name of ['recipe.ts', 'verify.mjs']) {
      await copyFile(path.join(example, name), path.join(consumer, name))
    }
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--target',
        'ES2022',
        '--outDir',
        'build',
        'recipe.ts'
      ],
      consumer
    )
    const fixture = JSON.parse(run(process.execPath, ['verify.mjs'], consumer))
    const report = {
      sourceRevision: run('git', ['rev-parse', 'HEAD']).trim(),
      sourceDirty: run('git', ['status', '--porcelain']).trim() !== '',
      artifacts: artifacts.filter(({ name }) => sdk.includes(name)),
      installation,
      fixture
    }
    await writeFile(
      path.join(output, 'report.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    process.stdout.write('Packed local layout constraints verified.\n')
  },
  { consumerDependencies: [...sdk, 'typescript'] }
)
