/* global document, EventTarget, HTMLElement */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { cp, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'
import { bundleNotices } from './bundle-notices.mjs'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(root, 'examples/solid/controlled-graph')
const solidVersion = JSON.parse(
  await readFile(path.join(fixture, 'package.json'), 'utf8')
).dependencies['solid-js']
const base = '/preview/solid/'
const files = ['index.html', 'main.tsx', 'style.css']
const sdk = ['core', 'engine', 'interactions', 'layouts', 'renderer'].map(
  (name) => '@graphspotlight/' + name
)

await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    for (const file of files)
      await cp(path.join(fixture, file), path.join(consumer, file))

    const solidRuntime = JSON.parse(
      await readFile(
        path.join(consumer, 'node_modules/solid-js/package.json'),
        'utf8'
      )
    )
    assert.equal(solidRuntime.version, solidVersion)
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
        '--jsx',
        'preserve',
        '--jsxImportSource',
        'solid-js',
        'main.tsx'
      ],
      consumer
    )
    // The fixture supplies the pinned Solid compiler. Runtime modules must
    // all come from the fresh consumer and its installed tarballs.
    const installed = await realpath(path.join(consumer, 'node_modules'))
    const seen = new Set()
    const rootsOnly = {
      name: 'audit-solid-consumer-runtime',
      generateBundle(_options, bundles) {
        for (const chunk of Object.values(bundles)) {
          if (chunk.type !== 'chunk') continue
          for (const id of Object.keys(chunk.modules)) {
            if (path.isAbsolute(id))
              assert.ok(id.startsWith(consumer + path.sep), id)
            const match =
              /\/node_modules\/(@graphspotlight\/[^/]+|solid-js)\//.exec(id)
            if (match) {
              assert.ok(id.startsWith(installed + path.sep), id)
              seen.add(match[1])
            }
          }
        }
      }
    }
    await build({
      root: consumer,
      base,
      configFile: path.join(fixture, 'vite.config.mjs'),
      logLevel: 'warn',
      plugins: [rootsOnly, bundleNotices()]
    })
    for (const name of [
      'solid-js',
      '@graphspotlight/engine',
      '@graphspotlight/interactions',
      '@graphspotlight/renderer'
    ])
      assert.ok(seen.has(name), 'Missing installed runtime: ' + name)
    for (const file of ['GRAPHORA-LICENSE.txt', 'THIRD_PARTY_NOTICES.txt'])
      assert.ok((await readFile(path.join(consumer, 'dist', file))).length)

    const server = await preview({
      root: consumer,
      base,
      configFile: false,
      logLevel: 'warn',
      preview: { host: '127.0.0.1', port: 0 }
    })
    try {
      const origin = 'http://127.0.0.1:' + server.httpServer.address().port
      const browser = await chromium.launch()
      try {
        for (const width of [1180, 390]) {
          const page = await browser.newPage({
            viewport: { width, height: 830 }
          })
          try {
            await checkHost(page, origin)
            log('Packed Solid host passed at ' + width + ' CSS px.')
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
    extraDependencies: [{ name: 'solid-js', from: fixture }],
    consumerDependencies: [...sdk, 'solid-js', 'typescript']
  }
)

async function checkHost(page, origin) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue()
    errors.push(route.request().url())
    return route.abort()
  })

  // Count real registrations and removals while keeping browser dispatch
  // native. Old hosts are retained only by this probe, even after unmount.
  await page.addInitScript(() => {
    const watched = new Map()
    const choices = []
    const add = EventTarget.prototype.addEventListener
    const remove = EventTarget.prototype.removeEventListener
    const capture = (options) =>
      typeof options === 'boolean' ? options : Boolean(options?.capture)
    EventTarget.prototype.addEventListener = function (
      type,
      listener,
      options
    ) {
      if (
        this instanceof HTMLElement &&
        this.hasAttribute('data-solid-surface')
      ) {
        if (!watched.has(this)) watched.set(this, [])
        watched.get(this).push({ type, listener, capture: capture(options) })
      }
      return add.call(this, type, listener, options)
    }
    EventTarget.prototype.removeEventListener = function (
      type,
      listener,
      options
    ) {
      const active = watched.get(this)
      if (active) {
        const index = active.findIndex(
          (entry) =>
            entry.type === type &&
            entry.listener === listener &&
            entry.capture === capture(options)
        )
        if (index !== -1) active.splice(index, 1)
      }
      return remove.call(this, type, listener, options)
    }
    document.addEventListener('solid-graph-selection', (event) =>
      choices.push(event.detail.id)
    )
    globalThis.solidProbe = {
      choices,
      attachments: () =>
        Array.from(watched, ([surface, active]) => ({
          connected: surface.isConnected,
          listeners: active.map(({ type }) => type).sort()
        }))
    }
  })

  await page.goto(origin + base)
  const region = page.getByRole('region', { name: 'Service graph' })
  const canvas = region.locator('canvas')
  const services = page.getByRole('region', { name: 'Services' })
  const selection = services.getByRole('status')
  const service = (name) => services.getByRole('button', { name })
  const control = (name) => page.getByRole('button', { name })
  const attachments = () =>
    page.evaluate(() => globalThis.solidProbe.attachments())
  const choices = () => page.evaluate(() => globalThis.solidProbe.choices)
  const frame = () => canvas.evaluate((element) => element.toDataURL())
  const pickCenter = async () => {
    const { width, height } = await canvas.boundingBox()
    await canvas.click({ position: { x: width / 2, y: height / 2 } })
  }

  await expect(canvas).toHaveCount(1)
  const [first] = await attachments()
  assert.equal(first.connected, true)
  assert.equal(first.listeners.filter((name) => name === 'pointerup').length, 1)
  await canvas.evaluate((element) => {
    globalThis.firstSolidCanvas = element
  })

  await pickCenter()
  await expect(selection).toHaveText('Selected: Queue')
  await expect(service('Queue')).toHaveAttribute('aria-pressed', 'true')
  assert.deepEqual(await choices(), ['queue'])

  const beforeSelection = await frame()
  await service('Ledger').press('Enter')
  await expect(selection).toHaveText('Selected: Ledger')
  await expect.poll(frame).not.toBe(beforeSelection)
  assert.deepEqual(await choices(), ['queue'])
  await control('Focus selected service').press('Enter')
  await expect(region).toBeFocused()
  await pickCenter()
  assert.deepEqual(await choices(), ['queue', 'ledger'])

  await control('Add cache').click()
  await expect(service('Cache')).toBeVisible()
  await expect(service('Ledger')).toHaveAttribute('aria-pressed', 'true')
  assert.equal(
    await canvas.evaluate((element) => element === globalThis.firstSolidCanvas),
    true
  )
  assert.deepEqual(await attachments(), [first])
  await service('Cache').press('Enter')
  await control('Focus selected service').press('Enter')
  await expect(region).toBeFocused()
  await pickCenter()
  assert.deepEqual(await choices(), ['queue', 'ledger', 'cache'])

  await control('Remove cache').click()
  await expect(service('Cache')).toHaveCount(0)
  await expect(selection).toHaveText('No service selected')
  await control('Unmount graph').click()
  await expect(page.locator('canvas')).toHaveCount(0)
  assert.deepEqual(await attachments(), [{ connected: false, listeners: [] }])
  assert.equal(
    await page.evaluate(() => globalThis.firstSolidCanvas.isConnected),
    false
  )

  await control('Add cache').click()
  await service('Cache').press('Enter')
  await control('Mount graph').click()
  await expect(canvas).toHaveCount(1)
  await expect(service('Cache')).toHaveAttribute('aria-pressed', 'true')
  assert.deepEqual(await attachments(), [
    { connected: false, listeners: [] },
    first
  ])
  assert.deepEqual(await choices(), ['queue', 'ledger', 'cache'])
  await control('Focus selected service').press('Enter')
  await expect(region).toBeFocused()
  await pickCenter()
  assert.deepEqual(await choices(), ['queue', 'ledger', 'cache', 'cache'])

  await control('Unmount graph').click()
  await expect(page.locator('canvas')).toHaveCount(0)
  assert.deepEqual(await attachments(), [
    { connected: false, listeners: [] },
    { connected: false, listeners: [] }
  ])
  assert.deepEqual(errors, [])
}
