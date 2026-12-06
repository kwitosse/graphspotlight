import assert from 'node:assert/strict'
import { log } from 'node:console'
import { cp, mkdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build, preview } from 'vite'
import { verifyOfflineVector } from '../examples/geo-maplibre/offline-vector/check-browser.mjs'
import { bundleNotices } from './bundle-notices.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const geo = path.join(root, 'examples/geo-maplibre')
const example = path.join(geo, 'offline-vector')
const base = '/labs/offline-vector/'
const vite = { base, logLevel: 'warn' }

if (process.argv.includes('--workspace')) {
  const outDir = path.join(root, 'dist/examples/geo-maplibre-offline-vector')
  await build({
    ...vite,
    root: example,
    configFile: path.join(example, 'vite.config.ts')
  })
  await browserCheck({ ...vite, root: example, build: { outDir } })
  log(
    'Workspace vector recipe passed at DPR 1/2, including failure and recovery.'
  )
} else {
  await withPackedConsumer(
    root,
    async ({ consumer, run, artifacts }) => {
      const app = path.join(consumer, 'offline-vector')
      const recipes = path.join(consumer, 'recipes')
      await mkdir(app)
      await mkdir(recipes)
      for (const file of [
        'index.html',
        'main.ts',
        'survey-style.ts',
        'assets.d.ts',
        'style.css'
      ])
        await cp(path.join(example, file), path.join(app, file))
      await cp(path.join(example, 'public'), path.join(app, 'public'), {
        recursive: true
      })
      await cp(
        path.join(geo, 'recipes/map-source-readiness.ts'),
        path.join(recipes, 'map-source-readiness.ts')
      )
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
          'offline-vector/assets.d.ts',
          'offline-vector/main.ts'
        ],
        consumer
      )
      assert.equal(
        artifacts.find(({ name }) => name === 'maplibre-gl')?.version,
        '6.19.0'
      )

      const installed = await realpath(path.join(consumer, 'node_modules'))
      const runtime = new Set()
      const audit = {
        name: 'audit-offline-vector-consumer',
        generateBundle(_options, bundles) {
          for (const output of Object.values(bundles)) {
            if (output.type !== 'chunk') continue
            for (const id of Object.keys(output.modules)) {
              if (path.isAbsolute(id))
                assert.ok(id.startsWith(consumer + path.sep), id)
              const dependency =
                /\/node_modules\/(@graphspotlight\/[^/]+|maplibre-gl)\//.exec(
                  id
                )
              if (dependency) {
                assert.ok(id.startsWith(installed + path.sep), id)
                runtime.add(dependency[1])
              }
            }
          }
        }
      }
      await build({
        ...vite,
        root: app,
        configFile: false,
        plugins: [audit, bundleNotices()]
      })
      for (const name of [
        'maplibre-gl',
        '@graphspotlight/adapter-maplibre',
        '@graphspotlight/engine'
      ])
        assert.ok(runtime.has(name), 'Missing installed runtime: ' + name)
      const notices = await readFile(
        path.join(app, 'dist/THIRD_PARTY_NOTICES.txt'),
        'utf8'
      )
      assert.match(notices, /maplibre-gl/)
      assert.ok(
        (await readFile(path.join(app, 'dist/GRAPHORA-LICENSE.txt'))).length
      )
      await browserCheck({ ...vite, root: app })
      log(
        'Packed vector recipe passed at DPR 1/2, including failure and recovery.'
      )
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
    await verifyOfflineVector(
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
