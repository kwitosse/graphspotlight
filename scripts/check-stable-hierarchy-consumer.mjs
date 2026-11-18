import { readFile, writeFile, mkdir, cp } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import process from 'node:process'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? 'docs/evidence/stable-hierarchy-union-2026-11-18'
)
await mkdir(output, { recursive: true })
await withPackedConsumer(
  root,
  async ({
    consumer,
    run,
    artifacts,
    installation,
    externalPacking,
    versionChecks,
    externalSources
  }) => {
    await writeFile(
      path.join(consumer, 'probe.mjs'),
      await readFile(path.join(root, 'scripts/stable-hierarchy-consumer.mjs'))
    )
    const result = JSON.parse(run(process.execPath, ['probe.mjs'], consumer))
    for (const filename of ['package.json', 'package-lock.json'])
      await cp(
        path.join(consumer, filename),
        path.join(output, `consumer-${filename}`)
      )
    const report = {
      status: 'passed',
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      node: process.version,
      sourceDepsManagement:
        process.env.pnpm_config_verify_deps_before_run ?? null,
      installation,
      externalPacking,
      artifacts,
      versionChecks,
      externalSources,
      result
    }
    await writeFile(
      path.join(output, 'consumer-report.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  },
  { packageManager: 'npm' }
)
