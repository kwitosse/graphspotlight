/* global window */
// Builds an app-owned custom layout Worker and the package-owned Workers with
// Vite, then exercises them in real Chromium.
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

const library = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(library, 'scripts/layout-worker-recipe-fixture')
const dist = await mkdtemp(path.join(os.tmpdir(), 'graphora-layout-worker-'))
const log = (type, value) =>
  process.stdout.write(JSON.stringify({ type, ...value }) + '\n')

let server, browser
try {
  await build({
    root: fixture,
    configFile: path.join(library, 'examples/vanilla/vite.config.ts'),
    base: '/',
    logLevel: 'warn',
    build: { outDir: dist, emptyOutDir: true }
  })
  const assets = (await readdir(path.join(dist, 'assets'))).sort()
  log('bundle', { assets })
  assert.ok(assets.some((name) => name.startsWith('lane-worker')))
  assert.ok(assets.some((name) => name.startsWith('incremental-worker')))
  assert.ok(assets.some((name) => name.startsWith('hierarchical-worker')))

  server = await preview({
    root: fixture,
    configFile: false,
    build: { outDir: dist },
    preview: { host: '127.0.0.1', port: 0 }
  })
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({
    executablePath: process.env.GRAPHORA_CHROMIUM,
    headless: true
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (response.status() >= 400 && url.pathname !== '/favicon.ico')
      errors.push(`${response.status()} ${url.pathname}`)
  })
  await page.goto(origin)
  await page.waitForFunction(() => window.ready === true)

  const lane = await page.evaluate(() => window.runCustomLane())
  log('custom-lane', lane)
  assert.equal(lane.applied, 5)
  assert.deepEqual(lane.positions.api, { x: 0, y: 0 })
  assert.deepEqual(lane.positions.db, { x: 60, y: 0 })
  assert.deepEqual(lane.positions.queue, { x: 60, y: 120 })
  assert.equal(lane.viewportPreserved, true)
  assert.equal(lane.workersCreated, 1)
  assert.equal(lane.liveWorkers, 0)

  for (const mode of ['main-thread', 'worker']) {
    const report = await page.evaluate(
      ([size, iterations, kind]) =>
        window.runIncremental(size, iterations, kind),
      [2000, 160, mode]
    )
    log('incremental', report)
    assert.equal(report.applied, 3)
    assert.equal(report.fixedPreserved, true)
    assert.equal(report.viewportPreserved, true)
    assert.equal(report.addedFinite, true)
    assert.equal(report.liveWorkers, 0)
    assert.equal(report.workersCreated, mode === 'worker' ? 1 : 0)
  }

  const pictures = new Set()
  for (const mode of ['main-thread', 'worker']) {
    const { positions, ...report } = await page.evaluate(
      (kind) => window.runHierarchical(1000, kind),
      mode
    )
    log('hierarchical', report)
    pictures.add(positions)
    assert.equal(report.applied, 1000)
    assert.equal(report.liveWorkers, 0)
    assert.equal(report.workersCreated, mode === 'worker' ? 1 : 0)
  }
  assert.equal(pictures.size, 1)

  for (const change of [
    'cancel',
    'source',
    'view',
    'supersession',
    'timeout',
    'destroy'
  ]) {
    const report = await page.evaluate(
      (reason) => window.runLifecycle(reason),
      change
    )
    log('lifecycle', report)
    assert.notEqual(report.terminal, 'completed')
    assert.deepEqual(
      report.canonicalPosition,
      change === 'source' ? { x: -7, y: -8 } : { x: 0, y: 0 }
    )
    assert.equal(report.addedStillUnplaced, true)
    assert.equal(report.workersCreated, 1)
    assert.equal(report.liveWorkers, 0)
  }

  const shared = await page.evaluate(() => window.runSharedCancel())
  log('shared-cancel', shared)
  assert.notEqual(shared.cancelled, 'completed')
  assert.equal(shared.positionAfterCancel, null)
  assert.equal(shared.secondApplied, 5)
  assert.equal(shared.workersCreated, 1)
  assert.equal(shared.liveBeforeDispose, 1)
  assert.equal(shared.liveAfterDispose, 0)

  assert.deepEqual(errors, [])
  log('passed', { browser: browser.version() })
} finally {
  await browser?.close()
  if (server)
    await new Promise((resolve, reject) => {
      server.httpServer.close((error) => (error ? reject(error) : resolve()))
    })
  await rm(dist, { recursive: true, force: true })
}
