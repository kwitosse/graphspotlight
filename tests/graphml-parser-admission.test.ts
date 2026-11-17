import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { expect, it } from 'vitest'

it('keeps the pinned XML parser conformance and chunk-boundary admission in the release unit gate', () => {
  const output = execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL(
          '../packages/adapter-graphml/scripts/parser-admission.mjs',
          import.meta.url
        )
      )
    ],
    {
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
    }
  )
  expect(JSON.parse(output)).toMatchObject({
    parser: '@federicocarboni/saxe@0.8.0',
    rejected: 21,
    chunkSizes: 5,
    nodeWithoutDom: true,
    rawLessThan: 'rejected',
    rawCdataEnd: 'rejected',
    escapedCdataEnd: 'preserved'
  })
})
