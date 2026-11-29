import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'
import { checkBatchMigration } from './migration-consumer-recipe.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = process.argv[2]
assert.ok(output, 'Usage: pnpm consumer:migration:check OUTPUT.json')
assert.equal(
  execFileSync('git', ['status', '--porcelain'], {
    cwd: root,
    encoding: 'utf8'
  }).trim(),
  '',
  'Commit a clean source revision before collecting migration evidence'
)
await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts, installation, versionChecks }) => {
    const migration = await checkBatchMigration({ root, consumer, run })
    await mkdir(path.dirname(path.resolve(output)), { recursive: true })
    await writeFile(
      output,
      JSON.stringify(
        {
          revision: run('git', ['rev-parse', 'HEAD']).trim(),
          sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
          node: process.version,
          recipeSha256: migration.recipeSha256,
          artifacts,
          installation,
          versionChecks,
          result: migration.result,
          scope:
            'Additive API adoption, installed core declarations and actual headless store behavior. Historical checkout source is documented, not installed as an old published version. No renderer, browser, registry or release-provenance acceptance.'
        },
        null,
        2
      ) + '\n'
    )
  },
  { consumerDependencies: ['@graphspotlight/core', 'typescript'] }
)
