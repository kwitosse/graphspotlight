import { cp } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await cp(
      path.join(root, 'tests/fixtures/host-graphml-probe.mjs'),
      path.join(consumer, 'host-graphml-probe.mjs')
    )
    process.stdout.write(
      run(process.execPath, ['host-graphml-probe.mjs'], consumer)
    )
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/adapter-graphml'
    ]
  }
)
