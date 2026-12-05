/* global window, document */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { cp, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'
import { bundleNotices } from './bundle-notices.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(root, 'examples/vanilla/web-component')
const base = '/preview/graph/'
const sdk = ['core', 'engine', 'interactions', 'layouts', 'renderer'].map(
  (name) => `@graphspotlight/${name}`
)

await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts }) => {
    await cp(fixture, consumer, { recursive: true })
    const installed = await realpath(path.join(consumer, 'node_modules'))
    const appRequire = createRequire(path.join(consumer, 'package.json'))
    for (const framework of ['react', 'vue', 'lit', '@angular/core']) {
      assert.throws(() => appRequire.resolve(framework), {
        code: 'MODULE_NOT_FOUND'
      })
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
        'service-graph.ts',
        'layout-worker.ts'
      ],
      consumer
    )

    // Audit the browser and Worker bundles, not just Node's resolution in isolation.
    const sourceCounts = { app: 0, worker: 0 }
    const installedOnly = (entry) => ({
      name: `installed-sdk-${entry}`,
      generateBundle(_options, bundles) {
        for (const chunk of Object.values(bundles)) {
          if (chunk.type !== 'chunk') continue
          for (const id of Object.keys(chunk.modules)) {
            if (path.isAbsolute(id)) {
              assert.ok(id.startsWith(consumer + path.sep), id)
            }
            if (!id.includes('/@graphspotlight/')) continue
            assert.ok(id.startsWith(installed + path.sep), id)
            sourceCounts[entry]++
          }
        }
      }
    })
    const config = { root: consumer, base, configFile: false, logLevel: 'warn' }
    await build({
      ...config,
      plugins: [installedOnly('app'), bundleNotices()],
      worker: {
        plugins: () => [
          installedOnly('worker'),
          bundleNotices({ worker: true })
        ]
      }
    })
    assert.ok(sourceCounts.app > 0 && sourceCounts.worker > 0)
    const dist = path.join(consumer, 'dist')
    const files = await readdir(path.join(dist, 'assets'))
    const output = await readdir(dist, { recursive: true })
    for (const name of ['GRAPHORA-LICENSE.txt', 'THIRD_PARTY_NOTICES.txt']) {
      assert.ok(output.includes(name), `App bundle missing ${name}`)
      assert.ok(
        output.some(
          (file) =>
            /^third-party\/worker-[a-f0-9]+\//.test(file) &&
            file.endsWith(`/${name}`)
        ),
        `Worker bundle missing ${name}`
      )
    }
    const workers = files.filter((name) => /^layout-worker-.*\.js$/.test(name))
    assert.equal(workers.length, 1)
    const workerPath = `${base}assets/${workers[0]}`
    const server = await preview({
      ...config,
      preview: { host: '127.0.0.1', port: 0 }
    })
    try {
      const origin = `http://127.0.0.1:${server.httpServer.address().port}`
      const browser = await chromium.launch()
      try {
        const page = await browser.newPage()
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message))
        const external = []
        await page.route('**/*', (route) => {
          if (new URL(route.request().url()).origin === origin)
            return route.continue()
          external.push(route.request().url())
          return route.abort()
        })
        // Instrument real native workers without replacing their execution.
        await page.addInitScript(() => {
          window.reviewWorkers = []
          const NativeWorker = window.Worker
          window.Worker = class extends NativeWorker {
            constructor(url, options) {
              super(url, options)
              const entry = { url: String(url), terminated: false }
              window.reviewWorkers.push(entry)
              const terminate = this.terminate.bind(this)
              this.terminate = () => {
                entry.terminated = true
                terminate()
              }
            }
          }
        })
        await page.goto(`${origin}${base}`)
        const graph = page.locator('service-graph')
        const region = graph.getByRole('region', { name: 'Service graph' })
        const gateway = graph.getByRole('button', { name: 'Gateway' })
        const orders = graph.getByRole('button', { name: 'Orders' })
        const start = graph.getByRole('button', { name: 'Run layout' })
        const stop = graph.getByRole('button', { name: 'Stop layout' })
        const status = graph.getByRole('status')
        const events = () => page.evaluate(() => window.reviewEvents)
        const activity = () => page.evaluate(() => window.reviewWorkers)
        await expect(region.locator('canvas')).toHaveCount(1)
        assert.deepEqual(await activity(), [])
        await page.evaluate(() => {
          window.reviewEvents = []
          document
            .querySelector('#host')
            .addEventListener('node-select', (event) => {
              window.reviewEvents.push({
                id: event.detail.id,
                composed: event.composed,
                bubbles: event.bubbles,
                target: event.target.localName,
                from: event.composedPath()[0].localName
              })
            })
        })
        assert.equal(await graph.evaluate((el) => el.childElementCount), 0)
        assert.equal(
          await page.evaluate(() => document.querySelector('.node')),
          null
        )
        await region.focus()
        await page.keyboard.press('Tab')
        await expect(gateway).toBeFocused()
        assert.equal(
          await graph.evaluate((el) => document.activeElement === el),
          true
        )
        await page.keyboard.press('Enter')
        await expect(gateway).toHaveAttribute('aria-pressed', 'true')
        await orders.click()
        await expect(orders).toHaveAttribute('aria-pressed', 'true')
        await expect(gateway).toHaveAttribute('aria-pressed', 'false')
        const selected = await events()
        assert.deepEqual(
          selected,
          ['gateway', 'orders'].map((id) => ({
            id,
            composed: true,
            bubbles: true,
            target: 'service-graph',
            from: 'button'
          }))
        )
        await expect(page.getByLabel('Selected node')).toHaveText('orders')

        async function holdNextWorker() {
          const { promise: request, resolve } = Promise.withResolvers()
          await page.route(`${origin}${workerPath}`, resolve, { times: 1 })
          return { request }
        }
        let held = await holdNextWorker()
        const before = await gateway.evaluate((button) => button.style.top)
        await start.click()
        let request = await held.request
        await expect(status).toHaveText('Layout running')
        await expect(stop).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(status).toHaveText('Layout stopped')
        await expect(start).toBeFocused()
        await request.abort()
        assert.equal(
          await gateway.evaluate((button) => button.style.top),
          before
        )
        assert.deepEqual(await activity(), [
          { url: `${origin}${workerPath}`, terminated: true }
        ])

        const asset = page.waitForResponse(
          (response) => new URL(response.url()).pathname === workerPath
        )
        await start.click()
        await expect(status).toHaveText('Layout complete')
        assert.equal((await asset).status(), 200)
        assert.notEqual(
          await gateway.evaluate((button) => button.style.top),
          before
        )
        assert.equal(
          await gateway.evaluate((button) => button.style.top),
          await orders.evaluate((button) => button.style.top)
        )
        await expect(orders).toHaveAttribute('aria-pressed', 'true')
        await expect(start).toBeFocused()

        const staleButton = await orders.elementHandle()
        const element = await graph.elementHandle()
        assert.ok(staleButton && element)
        held = await holdNextWorker()
        await start.click()
        request = await held.request
        await page.getByRole('button', { name: 'Detach graph' }).click()
        await request.abort()
        assert.equal(
          await element.evaluate((el) => el.shadowRoot.childElementCount),
          0
        )
        assert.ok((await activity()).every((worker) => worker.terminated))
        await page.getByRole('button', { name: 'Attach graph' }).click()
        assert.equal(await element.evaluate((el) => el.isConnected), true)
        await expect(region.locator('canvas')).toHaveCount(1)
        await expect(graph.locator('.node')).toHaveCount(3)
        assert.equal(
          await staleButton.evaluate((button) => {
            let fired = false
            button.addEventListener(
              'node-select',
              () => {
                fired = true
              },
              { once: true }
            )
            button.click()
            return fired
          }),
          false
        )
        assert.deepEqual(await events(), selected)
        await orders.click()
        assert.deepEqual(await events(), [...selected, selected[1]])
        assert.equal(
          await gateway.evaluate((button) => button.style.top),
          before
        )
        await start.click()
        await expect(status).toHaveText('Layout complete')
        await expect(start).toBeFocused()
        const workerRuns = await activity()
        assert.deepEqual(
          workerRuns,
          Array(4).fill({ url: `${origin}${workerPath}`, terminated: true })
        )
        assert.deepEqual(errors, [])
        assert.deepEqual(external, [])
        process.stdout.write(
          JSON.stringify(
            {
              chromium: browser.version(),
              base,
              workerPath,
              sourceCounts,
              workers: workerRuns,
              events: await events(),
              tarballs: artifacts.filter(({ name }) => sdk.includes(name))
            },
            null,
            2
          ) + '\n'
        )
      } finally {
        await browser.close()
      }
    } finally {
      await new Promise((resolve, reject) =>
        server.httpServer.close((error) => (error ? reject(error) : resolve()))
      )
    }
  },
  {
    consumerDependencies: [...sdk, 'typescript'],
    sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS
  }
)
