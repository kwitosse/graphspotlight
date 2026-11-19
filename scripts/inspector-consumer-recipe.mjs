import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

/** Compile unchanged app-owned modules against the existing installed artifacts. */
export async function checkIntegrationInspector({ root, consumer, run }) {
  const directory = path.join(consumer, 'inspector-app')
  await mkdir(directory)
  const sources = []
  for (const name of ['fixture.ts', 'inspector.ts', 'reproduction.ts']) {
    const source = `examples/vanilla/integration-inspector/src/${name}`
    const input = path.join(root, source)
    await cp(input, path.join(directory, name))
    sources.push({
      path: source,
      sha256: createHash('sha256')
        .update(await readFile(input))
        .digest('hex')
    })
  }
  await cp(
    path.join(root, 'scripts/inspector-consumer.mjs'),
    path.join(consumer, 'inspector-consumer.mjs')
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
      '--rootDir',
      'inspector-app',
      '--outDir',
      'inspector-build',
      'inspector-app/fixture.ts',
      'inspector-app/reproduction.ts'
    ],
    consumer
  )
  const result = JSON.parse(
    run(process.execPath, ['inspector-consumer.mjs'], consumer)
  )
  assert.equal(result.status, 'passed')
  return {
    sources,
    result,
    scope:
      'Actual installed public SDK declarations and headless app-owned inspector; UI/browser checks and arbitrary callback provenance are outside this consumer.'
  }
}
