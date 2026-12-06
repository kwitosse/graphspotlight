import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import process from 'node:process'
import { log } from 'node:console'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import {
  checkPlacementKeyboard,
  checkPlacementPointer
} from '../tests/storybook/prepared-subgraph-placement-check.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const recipes = path.join(root, 'apps/storybook/src/recipes')
const model = 'prepared-subgraph-placement.ts'
const files = [
  model,
  'prepared-placement-view.ts',
  'prepared-placement-react.tsx'
]
const license = 'GRAPHORA-LICENSE.txt'

await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    for (const file of files)
      await copyFile(path.join(recipes, file), path.join(consumer, file))
    run(
      process.execPath,
      [
        '--experimental-strip-types',
        '--input-type=module',
        '-e',
        `
      import assert from 'node:assert/strict'
      import { createPlacementGraph, createPreparedPlacement, initialAnchor } from './prepared-subgraph-placement.ts'
      const store = createPlacementGraph()
      const placement = createPreparedPlacement(store)
      const observations = []
      placement.history.onChange(({ recording }) => {
        observations.push(!!store.getEdge('kit-record-copy'))
        if (recording) store.updateNodePosition('gate', initialAnchor)
      })
      const archivePosition = { x: 176, y: 84 }
      store.on('graph:batch-applied', ({ batchId }) => {
        if (batchId === 'graphora-history:Place relay kit')
          store.updateNodePosition('archive', archivePosition)
      })
      placement.propose(initialAnchor)
      assert.equal(placement.confirm(), 'placed')
      assert.deepEqual(observations, [true])
      assert.deepEqual(store.getNode('gate').position, { x: -64, y: -32 })
      assert.equal(placement.history.undo().ok, true)
      assert.deepEqual(store.getNode('archive').position, archivePosition)
      assert.equal(store.getNode('relay-in-copy'), undefined)
      store.updateNodePosition('gate', initialAnchor)
      assert.equal(placement.history.redo().reason, 'occupied')
      assert.equal(placement.history.getState().redoCount, 1)
      store.updateNodePosition('gate', { x: -64, y: -32 })
      assert.equal(placement.history.redo().ok, true)
      assert.deepEqual(store.getNode('archive').position, archivePosition)
      assert.deepEqual(store.getNode('relay-in-copy').position, initialAnchor)
      assert.equal(placement.history.getState().undoCount, 1)
    `
      ],
      consumer
    )
    log(
      'Installed tarball model passed publication, owned undo and occupied redo checks.'
    )
    const publicDir = path.join(consumer, 'public')
    const licenseSource = path.join(root, 'LICENSE')
    await mkdir(publicDir)
    await copyFile(licenseSource, path.join(publicDir, license))
    const entry = (framework) => `
    <!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body { max-width: 760px; margin: 16px auto; padding: 0 12px; font: 16px system-ui; }</style>
    <title>Place a prepared subgraph with a preview</title>
    <h1>Place a prepared subgraph with a preview</h1><main id="root"></main>
    <script type="module" src="./${framework}.${framework === 'react' ? 'tsx' : 'ts'}"></script>
  `
    const hosts = ['vanilla', 'react']
    for (const host of hosts)
      await writeFile(path.join(consumer, host + '.html'), entry(host))
    await writeFile(
      path.join(consumer, 'vanilla.ts'),
      `
    import { mountPreparedPlacement } from './prepared-placement-view.js'
    const destroy = mountPreparedPlacement(document.querySelector('main')!)
    window.addEventListener('pagehide', destroy, { once: true })
  `
    )
    await writeFile(
      path.join(consumer, 'react.tsx'),
      `
    import { StrictMode } from 'react'
    import { createRoot } from 'react-dom/client'
    import { PreparedPlacement } from './prepared-placement-react.js'
    const root = createRoot(document.querySelector('main')!)
    root.render(<StrictMode><PreparedPlacement /></StrictMode>)
    window.addEventListener('pagehide', () => root.unmount(), { once: true })
  `
    )

    run(
      'pnpm',
      [
        'exec',
        'tsc',
        '--noEmit',
        '--strict',
        '--exactOptionalPropertyTypes',
        '--skipLibCheck',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--jsx',
        'react-jsx',
        'vanilla.ts',
        'react.tsx'
      ],
      consumer
    )
    await build({
      root: consumer,
      configFile: false,
      base: './',
      esbuild: { jsx: 'automatic' },
      build: {
        rollupOptions: {
          input: hosts.map((host) => path.join(consumer, host + '.html'))
        }
      },
      logLevel: 'warn'
    })
    assert.deepEqual(
      await readFile(path.join(consumer, 'dist', license)),
      await readFile(licenseSource)
    )
    const server = await preview({
      root: consumer,
      configFile: false,
      preview: { host: '127.0.0.1', port: 0 },
      logLevel: 'warn'
    })
    try {
      const origin = 'http://127.0.0.1:' + server.httpServer.address().port
      const browser = await chromium.launch()
      try {
        for (const host of hosts) {
          for (const [width, check] of [
            [960, checkPlacementPointer],
            [375, checkPlacementKeyboard]
          ]) {
            const page = await browser.newPage({
              viewport: { width, height: 900 }
            })
            try {
              const failures = []
              page.on('pageerror', (error) => failures.push(error.message))
              await page.route('**/*', (route) => {
                if (new URL(route.request().url()).origin === origin)
                  return route.continue()
                failures.push(
                  'Unexpected external URL: ' + route.request().url()
                )
                return route.abort()
              })
              await page.goto(origin + '/' + host + '.html')
              await check(page)
              assert.deepEqual(failures, [])
              log(
                `Installed ${host} tarball consumer passed ${width}px ${check.name}.`
              )
            } finally {
              await page.close()
            }
          }
        }
      } finally {
        await browser.close()
      }
    } finally {
      server.httpServer.closeAllConnections()
      await new Promise((resolve) => server.httpServer.close(resolve))
    }
  },
  {
    sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/editing',
      '@graphspotlight/engine',
      '@graphspotlight/renderer',
      'react',
      'react-dom',
      '@types/react',
      '@types/react-dom',
      'typescript'
    ]
  }
)
