import { log } from 'node:console'
import { cp, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(root, 'examples/workbook-import')
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    for (const file of ['converter.ts', 'fixture.ts', 'check.mjs'])
      await cp(path.join(fixture, file), path.join(consumer, file))
    run(
      'pnpm',
      [
        'exec',
        'tsc',
        '--strict',
        '--skipLibCheck',
        '--target',
        'ES2022',
        '--module',
        'NodeNext',
        '--outDir',
        'dist',
        'converter.ts',
        'fixture.ts'
      ],
      consumer
    )
    log(run(process.execPath, ['--test', 'check.mjs'], consumer).trim())
    const { size } = await stat(path.join(consumer, 'dist/converter.js'))
    log(
      'Packed workbook host recipe passed (' +
        size +
        ' bytes of emitted converter JavaScript).'
    )
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/adapter-csv',
      'typescript'
    ]
  }
)
