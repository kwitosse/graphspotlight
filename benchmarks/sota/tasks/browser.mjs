// First image and interaction in a real browser. A machine without a GPU draws
// WebGL in software: then only `busyMs`, the work on the main thread, says
// something about other machines.
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

import { buildPages } from '../build-pages.mjs'
import { summarize } from '../timing.mjs'

const { chromium } = createRequire(
  new globalThis.URL('../../../package.json', import.meta.url)
)('@playwright/test')

const html = (
  page
) => `<!doctype html><meta charset="utf-8"><title>Benchmark</title>
<style>body{margin:0}#graph{width:1280px;height:800px;position:relative}</style>
<div id="graph"></div><script type="module" src="/${page}.js"></script>`

export const run = (options) => withBrowser('page', options, work)

/** Serves one of the pages and opens a browser for `work`. */
export async function withBrowser(pageName, options, work) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'sota-pages-'))
  await buildPages(directory)
  const server = createServer(async (request, response) => {
    if (request.url === '/')
      return response
        .writeHead(200, { 'content-type': 'text/html' })
        .end(html(pageName))
    const file = path.join(directory, path.basename(request.url))
    const body = await readFile(file).catch(() => null)
    response
      .writeHead(body ? 200 : 404, { 'content-type': 'text/javascript' })
      .end(body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({
    ...(process.env.SOTA_CHROMIUM
      ? { executablePath: process.env.SOTA_CHROMIUM }
      : {}),
    ...(process.env.SOTA_CHANNEL ? { channel: process.env.SOTA_CHANNEL } : {}),
    headless: !process.env.SOTA_HEADED,
    args: ['--enable-unsafe-swiftshader', '--js-flags=--expose-gc']
  })
  try {
    return await work(
      browser,
      `http://127.0.0.1:${server.address().port}/`,
      options
    )
  } finally {
    await browser.close()
    server.close()
    await rm(directory, { recursive: true })
  }
}

async function open(browser, url, options) {
  const { nodes, edges = nodes * 2, labels } = options
  const rows = labels === 'all'
  // Only a large screen has room for thousands of names.
  const size = rows
    ? { width: 3840, height: 2160 }
    : { width: 1280, height: 800 }
  const page = await browser.newPage({ viewport: size })
  const errors = []
  page.on('pageerror', ({ message }) => errors.push(message))
  await page.goto(url)
  await page.waitForFunction(() => window.bench)
  if (rows) {
    await page.addStyleTag({
      content: '#graph{width:3840px!important;height:2160px!important}'
    })
    await page.evaluate((n) => window.bench.prepareRows(n), nodes)
  } else
    await page.evaluate(([n, e]) => window.bench.prepare(n, e), [nodes, edges])
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  // `script` leaves out waiting for a slow software GPU.
  const busy = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const read = (metric) =>
      metrics.find(({ name }) => name === metric).value * 1000
    return { task: read('TaskDuration'), script: read('ScriptDuration') }
  }
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    await cdp.send('HeapProfiler.collectGarbage')
    const {
      usedSize,
      embedderHeapUsedSize = 0,
      backingStorageSize = 0
    } = await cdp.send('Runtime.getHeapUsage')
    return {
      heapMB: usedSize / 1e6,
      // With the elements of the page and the arrays for the graphics card.
      memoryMB: (usedSize + embedderHeapUsedSize + backingStorageSize) / 1e6
    }
  }
  return { page, errors, busy, heap }
}

async function work(browser, url, options) {
  const { library, mode = 'frames', labels = false } = options
  if (mode === 'leak') return leak(browser, url, options)
  const first = []
  for (let run = 1; run < options.firstRuns; run++) {
    const { page } = await open(browser, url, options)
    first.push(
      await page.evaluate(
        ([name, o]) => window.bench.mount(name, o),
        [library, { labels }]
      )
    )
    await page.close()
  }
  const { page, errors, busy, heap } = await open(browser, url, options)
  const before = await heap()
  first.push(
    await page.evaluate(
      ([name, o]) => window.bench.mount(name, o),
      [library, { labels }]
    )
  )
  const after = await heap()
  const heapMB = after.heapMB - before.heapMB
  const memoryMB = after.memoryMB - before.memoryMB
  if (mode === 'labels') {
    const overlaps = {}
    for (const zoom of [0.1, 0.25, 0.5, 1, 2])
      overlaps[zoom] = await page.evaluate(
        (z) => window.bench.labelOverlaps(z),
        zoom
      )
    const { lost } = await page.evaluate(() => window.bench.labelsLost(60))
    return { overlaps, lost, errors }
  }
  const actions = {}
  for (const action of options.actions) {
    await page.evaluate(() => window.bench.reset())
    // A first round warms the code up.
    await page.evaluate(([a]) => window.bench.play(a, 5), [action])
    const start = await busy()
    const intervals = await page.evaluate(
      ([a, n]) => window.bench.play(a, n),
      [action, options.frames]
    )
    const end = await busy()
    const { median, p95 } = summarize(intervals)
    actions[action] = {
      frameMs: { median, p95 },
      busyMs: (end.task - start.task) / options.frames,
      scriptMs: (end.script - start.script) / options.frames
    }
  }
  if (options.idle) {
    await page.waitForTimeout(1500)
    const start = await busy()
    await page.waitForTimeout(2000)
    // Main-thread work per second while nothing changes.
    actions.idle = { busyMs: ((await busy()).task - start.task) / 2 }
  }
  const { median, p95 } = summarize(first)
  return {
    firstMs: { median, p95, runs: first.length },
    heapMB,
    memoryMB,
    actions,
    errors
  }
}

/** Creates and destroys a graph many times and watches the memory. */
async function leak(browser, url, options) {
  const { page, errors, heap } = await open(browser, url, options)
  const round = (times) =>
    page.evaluate(
      ([name, n]) => window.bench.remount(name, { labels: true }, n),
      [options.library, times]
    )
  await round(10)
  const { heapMB: before } = await heap()
  const canvases = await round(100)
  const { heapMB: after } = await heap()
  return {
    beforeMB: before,
    afterMB: after,
    perCycleKB: (after - before) * 10,
    canvases,
    errors
  }
}
