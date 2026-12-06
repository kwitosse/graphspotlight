import assert from 'node:assert/strict'
import { log } from 'node:console'
import { cp, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import { checkDetailLens } from '../examples/detail-lens/check-browser.mjs'
import { bundleNotices } from './bundle-notices.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const example = path.join(root, 'examples/detail-lens')
const base = '/labs/detail-lens/'
const common = { base, logLevel: 'warn' }

if (process.argv.includes('--workspace')) {
  const outDir = path.join(root, 'dist/examples/detail-lens')
  await build({
    ...common,
    root: example,
    configFile: path.join(root, 'examples/vanilla/vite.config.ts'),
    build: { outDir, emptyOutDir: true }
  })
  await browserCheck(example, outDir)
} else {
  await withPackedConsumer(
    root,
    async ({ consumer, run }) => {
      for (const file of [
        'index.html',
        'main.ts',
        'detail-lens.ts',
        'style.css'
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
          'main.ts'
        ],
        consumer
      )
      const installed = await realpath(path.join(consumer, 'node_modules'))
      const seen = new Set()
      const audit = {
        name: 'audit-installed-lens-sdk',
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
      await build({
        ...common,
        root: consumer,
        configFile: false,
        plugins: [audit, bundleNotices()]
      })
      for (const name of ['core', 'engine', 'interactions', 'renderer'])
        assert.ok(seen.has(name), name)
      const outDir = path.join(consumer, 'dist')
      assert.match(
        await readFile(path.join(outDir, 'GRAPHORA-LICENSE.txt'), 'utf8'),
        /MIT License/
      )
      await browserCheck(consumer, outDir)
    },
    {
      consumerDependencies: [
        '@graphspotlight/core',
        '@graphspotlight/engine',
        '@graphspotlight/interactions',
        '@graphspotlight/renderer',
        'typescript'
      ]
    }
  )
}

async function browserCheck(app, outDir) {
  const server = await preview({
    ...common,
    root: app,
    configFile: false,
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 }
  })
  try {
    const browser = await chromium.launch()
    try {
      const origin = 'http://127.0.0.1:' + server.httpServer.address().port
      for (const [width, height] of [
        [1120, 820],
        [320, 480]
      ]) {
        const touch = width === 320
        const page = await browser.newPage({
          viewport: { width, height },
          hasTouch: touch,
          acceptDownloads: true
        })
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message))
        await page.route('**/*', (route) => {
          if (new URL(route.request().url()).origin === origin)
            return route.continue()
          errors.push(route.request().url())
          return route.abort()
        })
        try {
          await page.goto(origin + base)
          await checkDetailLens(page, touch)
          assert.deepEqual(errors, [])
          log('Detail lens passed at ' + width + '×' + height + '.')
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
}
