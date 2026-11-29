import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(process.argv[2] ?? 'dist/support-reproduction')
await mkdir(output, { recursive: true })
await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts, installation, versionChecks }) => {
    const revision = run('git', ['rev-parse', 'HEAD']).trim()
    const engine = artifacts.find(
      (artifact) => artifact.name === '@graphspotlight/engine'
    )
    assert.ok(engine)
    await writeFile(
      path.join(consumer, 'fixture.ts'),
      await readFile(path.join(root, 'scripts/support-reproduction/fixture.ts'))
    )
    await writeFile(
      path.join(consumer, 'probe.mjs'),
      await readFile(path.join(root, 'scripts/support-reproduction/probe.mjs'))
    )
    await writeFile(
      path.join(consumer, 'metadata.json'),
      JSON.stringify({ engineVersion: engine.version, revision })
    )
    run(
      process.execPath,
      [
        path.join(consumer, 'node_modules/typescript/bin/tsc'),
        'fixture.ts',
        '--outDir',
        'compiled',
        '--target',
        'ES2022',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--strict',
        '--skipLibCheck'
      ],
      consumer
    )
    const packets = JSON.parse(run(process.execPath, ['probe.mjs'], consumer))
    await writeFile(
      path.join(output, 'packets.json'),
      JSON.stringify(packets, null, 2) + '\n'
    )
    // Build/install provenance is separate from the reviewable support packets.
    await writeFile(
      path.join(output, 'verification.json'),
      JSON.stringify(
        {
          revision,
          installation,
          versionChecks,
          artifacts,
          types: 'passed',
          runtime: 'passed'
        },
        null,
        2
      ) + '\n'
    )
    process.stdout.write(
      'Installed support reproduction: types/runtime passed; review packets.json before sharing.\n'
    )
  },
  { packageManager: 'npm' }
)
