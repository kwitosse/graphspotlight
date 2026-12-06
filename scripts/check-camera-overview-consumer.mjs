import assert from 'node:assert/strict'
import { log } from 'node:console'
import { cp, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build, preview } from 'vite'
import { verifyCameraOverview } from '../examples/geo-maplibre/camera-overview/check-browser.mjs'
import { bundleNotices } from './bundle-notices.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const geo = path.join(root, 'examples/geo-maplibre')
const example = path.join(geo, 'camera-overview')
const base = '/labs/camera-overview/'
const common = { base, logLevel: 'warn' }

if (process.argv.includes('--workspace')) {
  const outDir = path.join(root, 'dist/examples/geo-maplibre-camera-overview')
  await build({
    ...common,
    root: example,
    configFile: path.join(example, 'vite.config.ts')
  })
  await browserCheck({ ...common, root: example, build: { outDir } })
  log('Workspace camera overview passed at 1100×820, 390×480 and 320×400.')
} else {
  await withPackedConsumer(
    root,
    async ({ consumer, run, artifacts }) => {
      for (const file of [
        'index.html',
        'main.ts',
        'overview.ts',
        'style.css',
        'assets.d.ts'
      ])
        await cp(path.join(example, file), path.join(consumer, file))
      run(
        'pnpm',
        [
          'exec',
          'tsc',
          '--noEmit',
          '--strict',
          '--skipLibCheck',
          '--target',
          'ES2022',
          '--module',
          'ESNext',
          '--moduleResolution',
          'Bundler',
          'assets.d.ts',
          'main.ts'
        ],
        consumer
      )
      assert.equal(
        artifacts.find(({ name }) => name === 'maplibre-gl')?.version,
        '6.19.0'
      )

      const installed = await realpath(path.join(consumer, 'node_modules'))
      const packages = new Set()
      const installedOnly = {
        name: 'audit-camera-overview-runtime',
        generateBundle(_options, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk') continue
            for (const id of Object.keys(chunk.modules)) {
              if (path.isAbsolute(id))
                assert.ok(id.startsWith(consumer + path.sep), id)
              const match =
                /\/node_modules\/(@graphspotlight\/[^/]+|maplibre-gl)\//.exec(
                  id
                )
              if (match) {
                assert.ok(id.startsWith(installed + path.sep), id)
                packages.add(match[1])
              }
            }
          }
        }
      }
      await build({
        ...common,
        root: consumer,
        configFile: false,
        plugins: [installedOnly, bundleNotices()]
      })
      for (const name of [
        'maplibre-gl',
        '@graphspotlight/adapter-maplibre',
        '@graphspotlight/engine'
      ])
        assert.ok(packages.has(name), 'Missing installed runtime: ' + name)
      const notices = await readFile(
        path.join(consumer, 'dist/THIRD_PARTY_NOTICES.txt'),
        'utf8'
      )
      assert.match(notices, /maplibre-gl/)
      assert.ok(
        (await readFile(path.join(consumer, 'dist/GRAPHORA-LICENSE.txt')))
          .length
      )
      await browserCheck({ ...common, root: consumer })
      log('Packed camera overview passed at 1100×820, 390×480 and 320×400.')
    },
    {
      extraDependencies: [{ name: 'maplibre-gl', from: geo }],
      consumerDependencies: [
        '@graphspotlight/adapter-maplibre',
        '@graphspotlight/core',
        '@graphspotlight/engine',
        'maplibre-gl',
        'typescript'
      ]
    }
  )
}

async function browserCheck(config) {
  const server = await preview({
    ...config,
    configFile: false,
    preview: { host: '127.0.0.1', port: 0 }
  })
  try {
    await verifyCameraOverview(
      'http://127.0.0.1:' + server.httpServer.address().port,
      base
    )
  } finally {
    await new Promise((resolve, reject) => {
      server.httpServer.close((error) => (error ? reject(error) : resolve()))
      server.httpServer.closeAllConnections()
    })
  }
}
