import assert from 'node:assert/strict'
import { log } from 'node:console'
import { cp, mkdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import { checkIncidentInvestigation } from '../tests/storybook/incident-investigation-check.mjs'
import { bundleNotices } from './bundle-notices.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const example = 'examples/incident-investigation'
const base = '/preview/incidents/'
const files = [
  example + '/index.html',
  example + '/main.ts',
  'apps/storybook/src/recipes/incident-investigation.ts',
  'apps/storybook/src/recipes/incident-investigation.css',
  'examples/shared/temporal-window.ts'
]

await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    for (const file of files) {
      const target = path.join(consumer, file)
      await mkdir(path.dirname(target), { recursive: true })
      await cp(path.join(root, file), target)
    }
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
        example + '/main.ts'
      ],
      consumer
    )

    const installed = await realpath(path.join(consumer, 'node_modules'))
    const seen = new Set()
    const installedOnly = {
      name: 'audit-installed-incident-sdk',
      generateBundle(_options, bundles) {
        for (const chunk of Object.values(bundles)) {
          if (chunk.type !== 'chunk') continue
          for (const id of Object.keys(chunk.modules)) {
            if (path.isAbsolute(id))
              assert.ok(id.startsWith(consumer + path.sep), id)
            if (id.includes('/@graphspotlight/')) {
              assert.ok(id.startsWith(installed + path.sep), id)
              seen.add(id.split('/@graphspotlight/').at(-1).split('/')[0])
            }
          }
        }
      }
    }
    const config = {
      root: path.join(consumer, example),
      base,
      configFile: false,
      logLevel: 'warn'
    }
    await build({ ...config, plugins: [installedOnly, bundleNotices()] })
    assert.ok(seen.has('adapter-maplibre') && seen.has('core'))
    const server = await preview({
      ...config,
      preview: { host: '127.0.0.1', port: 0 }
    })
    try {
      const address = server.httpServer.address()
      const origin = 'http://127.0.0.1:' + address.port
      const browser = await chromium.launch()
      try {
        for (const width of [320, 390, 1440]) {
          const touch = width <= 390
          const page = await browser.newPage({
            viewport: { width, height: 900 },
            hasTouch: touch
          })
          const unexpected = []
          page.on('pageerror', (error) => unexpected.push(error.message))
          await page.route('**/*', (route) => {
            if (new URL(route.request().url()).origin === origin)
              return route.continue()
            unexpected.push(route.request().url())
            return route.abort()
          })
          try {
            await page.goto(origin + base)
            await checkIncidentInvestigation(page, { touch })
            assert.deepEqual(unexpected, [])
            log('Packed incident consumer passed at ' + width + ' CSS px.')
          } finally {
            await page.close()
          }
        }
      } finally {
        await browser.close()
      }
    } finally {
      await new Promise((resolve, reject) => {
        server.httpServer.close((error) => (error ? reject(error) : resolve()))
        server.httpServer.closeAllConnections()
      })
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/adapter-maplibre',
      '@graphspotlight/core',
      '@graphspotlight/engine',
      'typescript'
    ]
  }
)
