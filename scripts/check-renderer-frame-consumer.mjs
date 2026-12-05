import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const fixture = 'renderer-frame.ts'

await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'scripts/consumer-fixtures', fixture),
      path.join(consumer, fixture)
    )
    const args = [
      'node_modules/typescript/bin/tsc',
      '--noEmit',
      '--pretty',
      'false',
      '--strict',
      '--module',
      'NodeNext',
      '--target',
      'ES2022',
      fixture
    ]
    run(process.execPath, args, consumer)
    process.stdout.write('Packed renderer consumer passed with strict.\n')
    run(process.execPath, [...args, '--exactOptionalPropertyTypes'], consumer)
    process.stdout.write(
      'Packed renderer consumer passed with strict and exactOptionalPropertyTypes.\n'
    )
  },
  {
    consumerDependencies: [
      '@graphspotlight/adapter-maplibre',
      '@graphspotlight/engine',
      '@graphspotlight/renderer',
      '@graphspotlight/renderer-webgl',
      'typescript'
    ]
  }
)
