/* global document, window, Event, requestAnimationFrame, performance */
// Reproducible measurements for the optional spatial (3D) mode (#84).
//
// Usage:
//   pnpm build && pnpm examples:build:spatial
//   node scripts/spatial-measure.mjs [output.json]
//
// Serves dist/examples/vanilla/spatial, drives it with Playwright Chromium
// through the demo's `?measure=1&nodes=N` hook and reports load time,
// frame and pick latency, lifecycle leaks, heap growth and bundle size.
// Results describe this machine only; they are not a general promise.
import { execFileSync } from 'node:child_process'
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import { dirname, extname, resolve, sep } from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'

const root = resolve(import.meta.dirname, '..')
const siteRoot = resolve(root, 'dist/examples/vanilla/spatial')
const output = process.argv[2] ? resolve(process.argv[2]) : null
const sizes = [100, 1000, 3000]

// Budgets declared in ADR 0061 for the accepted profile.
const budgets = {
  coldLoadMs: 2500,
  frameMedianMs1000Dpr2: 16.7,
  frameP95Ms3000Dpr2: 50,
  pickP95Ms3000: 4,
  leakedDomNodes: 0,
  heapGrowthBytesPer200Mounts: 2 * 1024 * 1024,
  spatialGzipBytes: 25 * 1024
}

await stat(resolve(siteRoot, 'index.html')).catch(() => {
  throw new Error(
    'Build the demo first: pnpm build && pnpm examples:build:spatial'
  )
})

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.txt': 'text/plain'
}
const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const path = resolve(siteRoot, `.${decodeURIComponent(url.pathname)}`)
  const file =
    path.endsWith(sep) || path === siteRoot ? `${path}/index.html` : path
  if (!file.startsWith(siteRoot)) {
    response.writeHead(403).end()
    return
  }
  try {
    const body = await readFile(file)
    response.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'max-age=3600'
    })
    response.end(body)
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}/index.html`

const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
}
const round = (value) => Math.round(value * 100) / 100
const summary = (values) => ({
  median: round(quantile(values, 0.5)),
  p95: round(quantile(values, 0.95)),
  samples: values.length
})

const executablePath =
  process.env.GRAPHORA_CHROMIUM ??
  (await stat('/opt/pw-browsers/chromium')
    .then(() => '/opt/pw-browsers/chromium')
    .catch(() => undefined))
const browser = await chromium.launch({
  executablePath,
  args: ['--js-flags=--expose-gc']
})

async function ready(page) {
  await page.waitForFunction(() =>
    Boolean(document.querySelector('#spatial')?.dataset.spatialState)
  )
}

async function frames(page, count) {
  return page.evaluate(async (count) => {
    const { renderer } = window.graphoraSpatialDemo
    const durations = []
    const start = renderer.getCamera().yaw
    for (let i = 0; i < count; i += 1) {
      renderer.setCamera({ yaw: start + 0.05 * (i + 1) })
      await new Promise((done) => requestAnimationFrame(() => done()))
      await new Promise((done) => requestAnimationFrame(() => done()))
      durations.push(renderer.getFrameStats().durationMs)
    }
    return durations
  }, count)
}

async function picks(page, count) {
  return page.evaluate((count) => {
    const { renderer } = window.graphoraSpatialDemo
    const { width, height } = renderer.getFrameStats().viewport
    const durations = []
    let hits = 0
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < count; i += 1) {
      const point = { x: random() * width, y: random() * height }
      const started = performance.now()
      hits += renderer.pickAll(point).length > 0 ? 1 : 0
      durations.push(performance.now() - started)
    }
    return { durations, hits }
  }, count)
}

const results = []
for (const nodes of sizes) {
  const url = `${base}?measure=1&nodes=${nodes}`
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  let started = performance.now()
  await page.goto(url)
  await ready(page)
  const coldLoadMs = performance.now() - started
  started = performance.now()
  await page.reload()
  await ready(page)
  const warmLoadMs = performance.now() - started

  const stats = await page.evaluate(() => {
    const { renderer, source } = window.graphoraSpatialDemo
    return {
      placed: source.getScene().nodes.length,
      edges: source.getScene().edges.length,
      labels: renderer.getFrameStats().labels
    }
  })
  const frameDpr1 = await frames(page, 40)
  const pick = await picks(page, 400)

  // Toggle 2D/3D repeatedly: both views stay mounted, nothing accumulates.
  const toggle = await page.evaluate(async () => {
    const radio = (value) =>
      document.querySelector(`input[name="view"][value="${value}"]`)
    const canvases = () => document.querySelectorAll('canvas').length
    const before = canvases()
    for (let i = 0; i < 20; i += 1) {
      for (const value of ['2d', '3d']) {
        radio(value).checked = true
        radio(value).dispatchEvent(new Event('change'))
        await new Promise((done) => requestAnimationFrame(() => done()))
      }
    }
    return { before, after: canvases() }
  })

  const lifecycle = await page.evaluate(async () => {
    const demo = window.graphoraSpatialDemo
    const heap = () => performance.memory?.usedJSHeapSize ?? null
    globalThis.gc?.()
    const heapBefore = heap()
    const leftAfterCycles = demo.mountCycles(200)
    globalThis.gc?.()
    const heapAfter = heap()
    const many = await demo.mountMany(4)
    return {
      leftAfterCycles,
      heapBefore,
      heapAfter,
      heapGrowth:
        heapBefore === null ? null : Math.max(0, heapAfter - heapBefore),
      simultaneous: many
    }
  })
  await context.close()

  // Same scene at DPR 2 (the quality budget: no DPR cap below 2).
  const hiContext = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2
  })
  const hiPage = await hiContext.newPage()
  await hiPage.goto(url)
  await ready(hiPage)
  const frameDpr2 = await frames(hiPage, 40)
  await hiContext.close()

  results.push({
    nodes,
    ...stats,
    coldLoadMs: round(coldLoadMs),
    warmLoadMs: round(warmLoadMs),
    frameMsDpr1: summary(frameDpr1),
    frameMsDpr2: summary(frameDpr2),
    pickMs: { ...summary(pick.durations), hitRate: round(pick.hits / 400) },
    toggle,
    lifecycle,
    pageErrors: errors
  })
  process.stderr.write(`measured ${nodes} nodes\n`)
}
const browserVersion = browser.version()
await browser.close()
server.close()

async function bundle(entry, external) {
  const result = await build({
    entryPoints: [resolve(root, entry)],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    write: false,
    external,
    logLevel: 'silent'
  })
  const code = result.outputFiles[0].contents
  return { minifiedBytes: code.length, gzipBytes: gzipSync(code).length }
}
const bundles = {
  spatial: await bundle('packages/spatial/dist/index.js', []),
  // The React subpath bundles the spatial core it imports; React is external.
  spatialWithReactBinding: await bundle('packages/spatial/dist/react.js', [
    'react'
  ])
}

const at = (n) => results.find((entry) => entry.nodes === n)
const checks = {
  coldLoad:
    Math.max(...results.map((entry) => entry.coldLoadMs)) <= budgets.coldLoadMs,
  frame1000: at(1000).frameMsDpr2.median <= budgets.frameMedianMs1000Dpr2,
  frame3000: at(3000).frameMsDpr2.p95 <= budgets.frameP95Ms3000Dpr2,
  pick3000: at(3000).pickMs.p95 <= budgets.pickP95Ms3000,
  leaks: results.every(
    (entry) =>
      entry.lifecycle.leftAfterCycles === budgets.leakedDomNodes &&
      entry.lifecycle.simultaneous.left === 0 &&
      entry.toggle.before === entry.toggle.after
  ),
  heap: results.every(
    (entry) =>
      entry.lifecycle.heapGrowth === null ||
      entry.lifecycle.heapGrowth <= budgets.heapGrowthBytesPer200Mounts
  ),
  bundle: bundles.spatial.gzipBytes <= budgets.spatialGzipBytes,
  noPageErrors: results.every((entry) => entry.pageErrors.length === 0)
}

const git = (...args) =>
  execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
const report = {
  format: 'graphora-spatial-measurement',
  version: 1,
  measuredAt: new Date().toISOString(),
  sourceRevision: git('rev-parse', 'HEAD'),
  sourceChanges: git('status', '--porcelain').split('\n').filter(Boolean)
    .length,
  profile: {
    cpu: os.cpus()[0]?.model ?? 'unknown',
    logicalCpus: os.cpus().length,
    memoryBytes: os.totalmem(),
    platform: `${os.platform()} ${os.release()}`,
    node: process.version,
    browser: `Chromium ${browserVersion} (headless, software raster)`,
    viewport: '1280x720 CSS px at DPR 1 and 2',
    gpu: 'none (cloud container); Canvas 2D backend, no WebGL'
  },
  budgets,
  results,
  bundles,
  checks,
  gate: Object.values(checks).every(Boolean) ? 'pass' : 'fail'
}
const text = `${JSON.stringify(report, null, 2)}\n`
if (output) {
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, text)
}
process.stdout.write(text)
if (report.gate !== 'pass') process.exitCode = 1
