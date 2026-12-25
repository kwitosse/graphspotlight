// Check the packed features of a React graph in an old Chromium build.
//
//   pnpm build && node scripts/check-minimum-browser.mjs /path/to/chrome
//
// The bundle keeps the ES2022 syntax of the packages, so the result shows what
// the published code needs and not what a bundler can translate.
/* global window, document */
import assert from 'node:assert/strict'
import process from 'node:process'
import { log } from 'node:console'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { workspaceAliases } from './minimum-browser/aliases.mjs'

const executablePath = process.argv[2]
assert.ok(executablePath, 'Pass the path of a Chromium executable')
const root = fileURLToPath(new URL('./minimum-browser/', import.meta.url))
const outDir = await mkdtemp(path.join(tmpdir(), 'graphspotlight-browser-'))

await build({
  configFile: false,
  root,
  logLevel: 'error',
  build: { outDir, target: 'esnext', emptyOutDir: true },
  worker: { format: 'es' },
  resolve: { alias: await workspaceAliases() }
})
const types = { '.html': 'text/html', '.js': 'text/javascript' }
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  try {
    const file = path.join(outDir, pathname === '/' ? 'index.html' : pathname)
    response.setHeader('content-type', types[path.extname(file)] ?? '')
    response.end(await readFile(file))
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ executablePath })
const failures = []

async function check(name, query, run) {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(5000)
  try {
    await page.goto(origin + query)
    await run(page)
    assert.deepEqual(errors, [])
    log(`pass  ${name}`)
  } catch (error) {
    failures.push(name)
    log(
      `FAIL  ${name}: ${[...errors, error.message.split('\n')[0]].join(' | ')}`
    )
  } finally {
    await page.close()
  }
}

/** Screen position of a node, once the graph has been laid out. */
const nodeAt = (page, id) =>
  page
    .waitForFunction((nodeId) => {
      const engine = window.graphRef?.current?.getEngine()
      const node = engine?.snapshot().nodes.find((item) => item.id === nodeId)
      const viewport = window.graphRef?.current?.getViewport()
      if (!viewport || !node?.position) return false
      const box = document
        .querySelector('[aria-label="Services"]')
        .getBoundingClientRect()
      const { x, y } = node.position
      return {
        x: box.x + box.width / 2 + (x - viewport.center.x) * viewport.zoom,
        y: box.y + box.height / 2 + (y - viewport.center.y) * viewport.zoom,
        world: [x, y]
      }
    }, id)
    .then((handle) => handle.jsonValue())
const selected = (page, value) =>
  page.waitForFunction(
    (text) => document.querySelector('#selected')?.textContent === text,
    value
  )

try {
  log(`Chromium ${browser.version()}`)
  for (const [renderer, query] of [
    ['Canvas', '/'],
    ['WebGL', '/?webgl']
  ]) {
    await check(`${renderer}: layout, click and drag`, query, async (page) => {
      await page.waitForTimeout(500)
      const start = await nodeAt(page, 'orders')
      await page.mouse.click(start.x, start.y)
      await selected(page, 'orders')
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(start.x + 40, start.y + 10, { steps: 5 })
      await page.mouse.up()
      assert.notDeepEqual((await nodeAt(page, 'orders')).world, start.world)
    })
  }
  await check('Keyboard: select and move', '/', async (page) => {
    await nodeAt(page, 'gateway')
    await page.getByRole('listbox').focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Enter')
    await selected(page, 'gateway')
    const before = await nodeAt(page, 'gateway')
    await page.keyboard.press('Shift+ArrowRight')
    assert.notDeepEqual((await nodeAt(page, 'gateway')).world, before.world)
  })
  await check('Second layout and PNG export', '/', async (page) => {
    const before = await nodeAt(page, 'payments')
    await page.click('#force')
    await page.waitForFunction((world) => {
      const node = window.graphRef.current
        .getEngine()
        .snapshot()
        .nodes.find((item) => item.id === 'payments')
      return node.position.x !== world[0] || node.position.y !== world[1]
    }, before.world)
    const image = await page.evaluate(
      () => window.graphRef.current.exportImage().dataUrl
    )
    assert.match(image, /^data:image\/png;base64,.{1000}/)
  })
  await check('Animated positions', '/', async (page) => {
    const before = await nodeAt(page, 'gateway')
    await page.evaluate(([x, y]) => {
      window.graphRef.current
        .getEngine()
        .animateLayoutResult(
          { positions: [{ id: 'gateway', position: { x: x + 50, y } }] },
          { durationMs: 50 }
        )
    }, before.world)
    await page.waitForTimeout(300)
    assert.equal(
      Math.round((await nodeAt(page, 'gateway')).world[0] - before.world[0]),
      50
    )
  })
} finally {
  await browser.close()
  server.close()
  await rm(outDir, { recursive: true, force: true })
}
if (failures.length > 0) process.exitCode = 1
