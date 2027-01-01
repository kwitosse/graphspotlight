import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'
import { bundleNotices } from './bundle-notices.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const example = path.join(root, 'examples/vue/standalone-2.7')
const sdkPackages = [
  'analytics',
  'core',
  'engine',
  'interactions',
  'layouts',
  'renderer',
  'layer-minimap'
]
const buildPreview = process.argv[2] === '--build-preview'
if (process.argv.length !== (buildPreview ? 3 : 2))
  throw new Error(
    'Usage: node scripts/check-vue27-consumer.mjs [--build-preview]'
  )
const run = (command, args, cwd = root) =>
  execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, NODE_PATH: '' }
  })

function observeGraph() {
  const { EventTarget, HTMLElement, CanvasRenderingContext2D } = globalThis
  const listeners = new Map()
  const owned = new Map()
  const labels = new Map()

  const add = EventTarget.prototype.addEventListener
  const remove = EventTarget.prototype.removeEventListener
  function track(surface, type, listener, options, active) {
    if (!(surface instanceof HTMLElement)) return
    const capture =
      typeof options === 'boolean' ? options : Boolean(options?.capture)
    const buckets = listeners.get(surface) ?? new Map()
    const key = type + ':' + capture
    const callbacks = buckets.get(key) ?? new Set()
    if (active) callbacks.add(listener)
    else callbacks.delete(listener)
    buckets.set(key, callbacks)
    listeners.set(surface, buckets)
  }
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    add.call(this, type, listener, options)
    track(this, type, listener, options, true)
  }
  EventTarget.prototype.removeEventListener = function (
    type,
    listener,
    options
  ) {
    remove.call(this, type, listener, options)
    track(this, type, listener, options, false)
  }
  const fillText = CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText = function (label, x, ...rest) {
    if (this.canvas.closest('.graph')) labels.set(label, x)
    return fillText.call(this, label, x, ...rest)
  }

  globalThis.graphListenerCounts = () => {
    const counts = { graph: 0, companion: 0, minimap: 0 }
    for (const [kind, selector] of [
      ['graph', '.graph'],
      ['companion', '.graphora-companion'],
      ['minimap', '[data-graphora-minimap]']
    ]) {
      for (const root of globalThis.document.querySelectorAll(selector))
        for (const element of [root, ...root.querySelectorAll('*')])
          owned.set(element, kind)
    }
    for (const [element, kind] of owned) {
      for (const callbacks of listeners.get(element)?.values() ?? [])
        counts[kind] += callbacks.size
    }
    return counts
  }
  globalThis.graphLabelX = (label) => labels.get(label) ?? null
}

async function checkBrowser(consumer) {
  const server = await preview({
    root: consumer,
    configFile: false,
    preview: { host: '127.0.0.1', port: 0 }
  })
  let browser
  try {
    browser = await chromium.launch()
    const page = await browser.newPage({
      viewport: { width: 900, height: 640 }
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port
    const external = []
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (new URL(url).origin === origin) return route.continue()
      external.push(url)
      return route.abort()
    })
    await page.addInitScript(observeGraph)
    await page.goto(origin)

    const canvas = page.locator('.graph canvas')
    const selection = page.getByLabel('Selection', { exact: true })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const labelX = (label) =>
      page.evaluate((text) => globalThis.graphLabelX(text), label)
    const listenerCounts = () =>
      page.evaluate(() => globalThis.graphListenerCounts())
    const companion = page.getByRole('region', {
      name: 'Relationship graph items'
    })
    const minimap = page.getByRole('group', {
      name: 'Relationship overview navigation'
    })
    const sourceSelected = companion.getByRole('checkbox', {
      name: 'Select node Source'
    })
    const focusTarget = companion.getByRole('button', {
      name: 'Focus node Target',
      exact: true
    })
    const targetSelected = companion.getByRole('checkbox', {
      name: 'Select node Target',
      exact: true
    })
    const search = companion.getByRole('searchbox', {
      name: 'Search relationships'
    })
    const status = companion.getByRole('status')
    await expect(canvas).toBeVisible()
    await expect(minimap).toHaveAttribute('data-node-count', '2')
    await expect
      .poll(async () =>
        Object.values(await listenerCounts()).every((count) => count > 0)
      )
      .toBe(true)
    const firstCanvas = await canvas.elementHandle()
    const firstOverview = await minimap.elementHandle()
    const overviewHost = await page.locator('#overview').elementHandle()
    const { x, y, width, height } = await canvas.boundingBox()
    await page.mouse.click(x + width / 2 - 100, y + height / 2)
    await expect(selection).toHaveText('source')
    await expect(sourceSelected).toBeChecked()
    const edgeList = companion.getByRole('list', { name: 'Edges' })
    const focusEdge = edgeList.getByRole('button', {
      name: 'Focus edge Depends on'
    })
    const edgeSelected = edgeList.getByRole('checkbox', {
      name: 'Select edge Depends on'
    })
    await focusTarget.press('Enter')
    await expect(focusTarget).toBeFocused()
    await expect(status).toHaveAttribute('aria-live', 'polite')
    await expect(status).toHaveAttribute('aria-atomic', 'true')
    await expect(status).toContainText('Focused Target.')
    await page.keyboard.press('Tab')
    await expect(targetSelected).toBeFocused()
    await page.keyboard.press('Space')
    await expect(targetSelected).toBeChecked()
    await expect(selection).toHaveText('source, target')
    await focusEdge.press('Enter')
    await expect(status).toContainText('Focused Depends on.')
    await page.keyboard.press('Tab')
    await expect(edgeSelected).toBeFocused()
    await page.keyboard.press('Space')
    await expect(edgeSelected).toBeChecked()
    await expect(selection).toHaveText('source, target, link')
    await search.fill('No matching item')
    await expect(search).toBeFocused()
    await expect(companion.getByRole('listitem')).toHaveCount(0)
    await search.fill('')
    await expect(targetSelected).toBeChecked()

    await button('Update graph').click()
    await expect(button('Update graph')).toBeFocused()
    await expect(
      companion.getByRole('button', { name: 'Focus node Target 1' })
    ).toBeVisible()
    await expect(
      companion.getByRole('checkbox', { name: 'Select node Target 1' })
    ).toBeChecked()
    await expect.poll(() => labelX('Target 1')).not.toBeNull()
    const originalX = await labelX('Target 1')
    await button('Wider view').click()
    await expect
      .poll(async () => Math.round(originalX - (await labelX('Target 1'))))
      .toBe(35)
    assert.equal(
      await firstCanvas.evaluate(
        (element) =>
          element === globalThis.document.querySelector('.graph canvas')
      ),
      true,
      'Graph and viewport updates must reuse the mounted Canvas.'
    )

    for (let cycle = 0; cycle < 25; cycle++) {
      await button('Unmount graph').click()
      await expect(canvas).toHaveCount(0)
      await expect(companion).toHaveCount(0)
      await expect(minimap).toHaveCount(0)
      await expect(button('Mount graph')).toBeFocused()
      assert.deepEqual(
        await listenerCounts(),
        { graph: 0, companion: 0, minimap: 0 },
        'Graph, companion or overview listeners remained after unmount.'
      )
      await button('Mount graph').press('Enter')
      await expect(canvas).toHaveCount(1)
      await expect(button('Unmount graph')).toBeFocused()
      await expect(minimap).toHaveAttribute('data-node-count', '2')
      await expect(sourceSelected).not.toBeChecked()
      await expect
        .poll(async () =>
          Object.values(await listenerCounts()).every((count) => count > 0)
        )
        .toBe(true)
    }
    assert.equal(
      await page
        .locator('#overview')
        .evaluate((element, original) => element === original, overviewHost),
      true
    )
    assert.equal(
      await firstOverview.evaluate((element) => element.isConnected),
      false
    )
    assert.equal(
      await firstOverview.evaluate((element) =>
        element.dispatchEvent(
          new globalThis.KeyboardEvent('keydown', {
            key: 'ArrowRight',
            cancelable: true
          })
        )
      ),
      true,
      'The retired overview consumed input.'
    )
    const beforePan = await labelX('Target 1')
    await minimap.press('ArrowRight')
    await expect(minimap).toBeFocused()
    await expect.poll(() => labelX('Target 1')).toBeLessThan(beforePan)
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
  } finally {
    try {
      await browser?.close()
    } finally {
      await server.close()
    }
  }
}

// Vite and Rollup must use the same canonical root, including macOS /var.
const work = await realpath(
  await mkdtemp(path.join(tmpdir(), 'graphspotlight-vue27-check-'))
)
try {
  const tarballs = path.join(work, 'sdk')
  const consumer = path.join(work, 'consumer')
  await mkdir(tarballs)
  if (!buildPreview) run('pnpm', ['build'])
  for (const name of sdkPackages)
    run(
      'pnpm',
      ['pack', '--pack-destination', tarballs],
      path.join(root, 'packages', name)
    )

  await mkdir(consumer)
  for (const file of [
    'index.html',
    'install-sdk.mjs',
    'main.ts',
    'package.json',
    'tsconfig.json'
  ])
    await cp(path.join(example, file), path.join(consumer, file))
  run(process.execPath, ['install-sdk.mjs', tarballs], consumer)
  run(
    'npm',
    [
      'install',
      '--strict-peer-deps',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund'
    ],
    consumer
  )
  const { packages } = JSON.parse(
    await readFile(path.join(consumer, 'package-lock.json'), 'utf8')
  )
  assert.equal(packages['node_modules/vue'].version, '2.7.16')
  for (const name of sdkPackages)
    assert.match(
      packages['node_modules/@graphspotlight/' + name].resolved,
      /^file:.*[.]tgz$/
    )
  for (const installed of Object.keys(packages))
    assert.doesNotMatch(
      installed,
      /(?:^|\/)node_modules\/(?:react|react-dom|@graphspotlight\/(?:react|vue))$/
    )

  if (buildPreview) {
    run('npm', ['run', 'typecheck'], consumer)
    await build({
      root: consumer,
      configFile: false,
      base: './',
      publicDir: false,
      plugins: [bundleNotices()],
      build: {
        outDir: path.join(root, 'dist/examples/vue/standalone-2-7'),
        emptyOutDir: true,
        sourcemap: false
      }
    })
  } else {
    run('npm', ['run', 'build'], consumer)
    await checkBrowser(consumer)
    process.stdout.write(
      'Packed Vue 2.7.16 consumer passed Canvas and keyboard selection, companion names and status semantics, minimap rebinding and focus, and 25 listener-clean remounts.\n'
    )
  }
} finally {
  await rm(work, { recursive: true, force: true })
}
