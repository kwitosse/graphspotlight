import { execFile } from 'node:child_process'
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { promisify } from 'node:util'
import { build, preview } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'
import { bundleNotices } from './bundle-notices.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    const example = path.join(consumer, 'example')
    const source = path.join(root, 'examples/vanilla/spatial')
    await mkdir(example)
    await copyFile(
      path.join(source, 'index.html'),
      path.join(example, 'index.html')
    )
    await cp(path.join(source, 'src'), path.join(example, 'src'), {
      recursive: true
    })
    // Standalone consumer: no workspace tsconfig, aliases or source-package links.
    await writeFile(
      path.join(example, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true,
          skipLibCheck: true,
          noEmit: true
        },
        include: ['src']
      })
    )
    run(
      process.execPath,
      ['node_modules/typescript/bin/tsc', '-p', 'example'],
      consumer
    )
    const outDir = path.join(consumer, 'dist/vanilla/spatial')
    await mkdir(outDir, { recursive: true })
    await build({
      configFile: false,
      root: example,
      base: './',
      plugins: [bundleNotices()],
      build: { outDir }
    })
    const server = await preview({
      configFile: false,
      root: consumer,
      preview: { host: '127.0.0.1', port: 0 }
    })
    try {
      const { port } = server.httpServer.address()
      const { stdout } = await promisify(execFile)(
        'pnpm',
        [
          'exec',
          'playwright',
          'test',
          'tests/e2e/spatial-height-trial.spec.ts',
          '--project',
          'chromium',
          '--workers=1'
        ],
        {
          cwd: root,
          env: { ...process.env, GRAPHORA_BASE_URL: `http://127.0.0.1:${port}` }
        }
      )
      process.stdout.write(stdout)
    } finally {
      await server.close()
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/interactions',
      '@graphspotlight/renderer',
      '@graphspotlight/spatial',
      'typescript'
    ]
  }
)
