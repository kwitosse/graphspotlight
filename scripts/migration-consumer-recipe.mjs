import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export async function checkBatchMigration({ root, consumer, run }) {
  const source = path.join(root, 'docs/recipes/migrate-atomic-batch.ts')
  await cp(source, path.join(consumer, 'migrate-atomic-batch.ts'))
  await cp(
    path.join(root, 'scripts/migration-consumer.mjs'),
    path.join(consumer, 'migration-consumer.mjs')
  )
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
      'typed',
      'migrate-atomic-batch.ts'
    ],
    consumer
  )
  const result = JSON.parse(
    run(process.execPath, ['migration-consumer.mjs'], consumer)
  )
  assert.equal(result.status, 'passed')
  return {
    recipeSha256: createHash('sha256')
      .update(await readFile(source))
      .digest('hex'),
    result
  }
}
