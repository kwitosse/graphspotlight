import { log } from 'node:console'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(root, 'examples/workbook-export')
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    for (const file of ['write_workbook.py', 'check_workbook.py', 'check.mjs'])
      await copyFile(path.join(fixture, file), path.join(consumer, file))
    log(
      run(process.execPath, ['check.mjs', ...process.argv.slice(2)], consumer)
    )
    log('Packed CSV → XLSX → graph consumer passed.')
  },
  {
    consumerDependencies: [
      '@graphspotlight/adapter-csv',
      '@graphspotlight/core'
    ]
  }
)
