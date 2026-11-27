/* global window, location, performance, PerformanceObserver, EventTarget, Worker */
// WEB-17 #168 lab driver: Core Web Vitals (LCP, CLS, INP) plus TTFB, FCP,
// blocking time and transferred bytes for the landing page, gallery, docs,
// own-data playground and a worker demo, in a desktop and a throttled mobile
// profile. A second pass walks gallery -> demo -> back several times in one tab
// and checks that live workers and event listeners do not grow.
//
//   node scripts/site-web-vitals-diagnostic.mjs <dist/site|http-url> \
//     [--runs=5] [--profile=desktop|mobile|all] [--routes=landing,docs]
//     [--uncompressed] [--warm] [--check] [--out=file.json]
//
// --warm (URL targets only) measures a repeat visit after one priming load.
//
// A directory is served from loopback with the gzip settings of
// deploy/nginx.conf (--uncompressed turns that off) and Cache-Control:
// no-cache; cold samples disable the HTTP cache. A URL is measured as
// served, e.g. a local nginx with deploy/nginx.conf. These are lab values from
// one machine and must not be reported as field data (see
// product/specs/demo-site-experience.md, "Performance und technische Qualität").
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { cpus, platform, release } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import {
  blockingTime,
  checkBudgets,
  cumulativeLayoutShift,
  interactionToNextPaint,
  navigationGrowth,
  percentile
} from './site-web-vitals-budget.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const options = Object.fromEntries(
  process.argv
    .slice(3)
    .map((argument) => /^--([a-z]+)(?:=(.*))?$/.exec(argument))
    .map((match) => {
      assert(match, `Unknown argument. ${usage()}`)
      return [match[1], match[2] ?? true]
    })
)
const target = process.argv[2]
function usage() {
  return 'Usage: site-web-vitals-diagnostic.mjs <dist/site|url> [--runs=5] [--profile=desktop|mobile|all] [--routes=a,b] [--uncompressed] [--warm] [--check] [--out=file]'
}
assert(target && !target.startsWith('--'), usage())
const runs = Number(options.runs ?? 5)
assert(Number.isInteger(runs) && runs > 0, usage())
const profileNames =
  (options.profile ?? 'all') === 'all'
    ? ['desktop', 'mobile']
    : [options.profile]

// Mobile mirrors Lighthouse's mobile lab profile: 4x CPU slowdown and the
// "Slow 4G" network (150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up, 0.9 factor).
const profiles = {
  desktop: {
    context: {
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1
    },
    cpu: 1,
    network: null
  },
  mobile: {
    context: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true
    },
    cpu: 4,
    network: {
      offline: false,
      latency: 150,
      downloadThroughput: Math.floor((1.6e6 / 8) * 0.9),
      uploadThroughput: Math.floor((750e3 / 8) * 0.9)
    }
  }
}
for (const name of profileNames)
  assert(profiles[name], `Unknown profile ${name}. ${usage()}`)

let touchInput = false
const press = async (page, locator) => {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  assert(box, 'Interaction target is not rendered')
  if (touchInput)
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

// Interactions are chosen to exercise each page's main client-side work: the
// hero companion and catalog filter on the landing page (while the hero
// layout may still be running), search and filters in the gallery, docs
// navigation chrome, a re-import in the playground and controls of a worker
// demo. Each step yields one discrete interaction for Event Timing.
const routes = [
  {
    name: 'landing',
    entry: '/',
    ready: (page) =>
      page.locator('#hero-graph[data-ready="true"] canvas').waitFor(),
    interact: async (page) => {
      const item = page.locator('#hero-items button, #hero-items [tabindex]')
      if (await item.count()) await press(page, item.first())
      const search = page.locator('#example-search')
      await search.scrollIntoViewIfNeeded()
      await press(page, search)
      await page.keyboard.type('layout', { delay: 60 })
    }
  },
  {
    name: 'gallery',
    entry: '/gallery/#examples',
    ready: (page) =>
      page.locator('#examples-list [data-example-id]').first().waitFor(),
    interact: async (page) => {
      const search = page.locator('#example-search')
      await press(page, search)
      await page.keyboard.type('force', { delay: 60 })
      await press(page, page.locator('#example-reset'))
      const filter = page.locator('#example-filters button').nth(1)
      if (await filter.count()) await press(page, filter)
    }
  },
  {
    name: 'docs',
    entry: '/docs/',
    ready: (page) =>
      page.getByRole('link', { name: 'Create your first graph' }).waitFor(),
    interact: async (page) => {
      // Local search lazily loads its index and renders results.
      await press(page, page.locator('.DocSearch-Button').first())
      const input = page.locator('.VPLocalSearchBox input')
      await input.waitFor()
      await page.keyboard.type('layout', { delay: 60 })
      await page.locator('.VPLocalSearchBox .result').first().waitFor()
      await page.keyboard.press('Escape')
    }
  },
  {
    name: 'playground',
    entry: '/vanilla/csv-import/index.html',
    ready: (page) =>
      page
        .getByText('Imported 3 nodes and 2 edges.', { exact: true })
        .waitFor(),
    interact: async (page) => {
      await press(page, page.locator('#edges'))
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\ndb,api', { delay: 60 })
      await press(page, page.locator('#import'))
      await page.getByText(/Imported 3 nodes and 3 edges\./).waitFor()
    }
  },
  {
    name: 'force-demo',
    entry: '/vanilla/force-layout/index.html',
    ready: (page) => page.locator('canvas').first().waitFor(),
    interact: async (page) => {
      await press(page, page.locator('#simulate-worker'))
      await page.waitForTimeout(500)
      await press(page, page.locator('#pause'))
      await press(page, page.locator('#step'))
    }
  }
]

const types = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ts': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

// Mirrors the gzip block in deploy/nginx.conf (types, level 5, 1 KiB minimum)
// so lab numbers match the intended production transfer sizes.
const compressible =
  /^(text\/(css|javascript|plain|markdown|html)|application\/(javascript|json|wasm)|image\/svg\+xml)/

function serveDirectory(root, compress) {
  return http.createServer(async (request, response) => {
    let file = decodeURIComponent(
      new URL(request.url, 'http://127.0.0.1').pathname
    )
    if (file.endsWith('/')) file += 'index.html'
    const resolved = path.join(root, file)
    if (!resolved.startsWith(root + path.sep)) {
      response.writeHead(403).end()
      return
    }
    try {
      let body = await readFile(resolved)
      const type = types[path.extname(file)] ?? 'application/octet-stream'
      const headers = {
        'content-type': type,
        // Like deploy/nginx.conf for HTML: revalidate, but stay eligible for
        // the back/forward cache (no-store pages are excluded from it).
        'cache-control': 'no-cache',
        vary: 'Accept-Encoding'
      }
      if (
        compress &&
        body.length >= 1024 &&
        compressible.test(type) &&
        /\bgzip\b/.test(request.headers['accept-encoding'] ?? '')
      ) {
        body = gzipSync(body, { level: 5 })
        headers['content-encoding'] = 'gzip'
      }
      headers['content-length'] = body.length
      response.writeHead(200, headers)
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
}

// Runs before any page script. Observers are registered with `buffered` so
// entries from before registration are kept; the Worker and listener wrappers
// feed the navigation-cycle check.
function installProbe({ pageScriptsOnly = false } = {}) {
  const probe = {
    lcp: [],
    shifts: [],
    events: [],
    longTasks: [],
    workersLive: 0,
    workersCreated: 0,
    listeners: 0,
    listenerTypes: {}
  }
  window.__vitalsProbe = probe
  const tally = (type, delta) => {
    probe.listeners += delta
    probe.listenerTypes[type] = (probe.listenerTypes[type] ?? 0) + delta
  }
  const observe = (type, handler, extra = {}) => {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) handler(entry)
      }).observe({ type, buffered: true, ...extra })
    } catch {
      // Unsupported entry type in this browser; reported as missing.
    }
  }
  const describe = (node) => {
    if (!node || !node.tagName) return null
    const id = node.id ? `#${node.id}` : ''
    const classes = [...(node.classList ?? [])]
      .slice(0, 2)
      .map((name) => `.${name}`)
      .join('')
    return `${node.tagName.toLowerCase()}${id}${classes}`
  }
  observe('largest-contentful-paint', (entry) =>
    probe.lcp.push({
      startTime: entry.startTime,
      size: entry.size,
      element: describe(entry.element),
      url: entry.url || null
    })
  )
  observe('layout-shift', (entry) =>
    probe.shifts.push({
      startTime: entry.startTime,
      value: entry.value,
      hadRecentInput: entry.hadRecentInput,
      sources: (entry.sources ?? []).map((source) => describe(source.node))
    })
  )
  observe(
    'event',
    (entry) =>
      probe.events.push({
        name: entry.name,
        startTime: entry.startTime,
        duration: entry.duration,
        interactionId: entry.interactionId,
        processing: entry.processingEnd - entry.processingStart,
        delay: entry.processingStart - entry.startTime
      }),
    { durationThreshold: 16 }
  )
  observe('longtask', (entry) =>
    probe.longTasks.push({
      startTime: entry.startTime,
      duration: entry.duration
    })
  )
  // Net listener count per document, deduplicated per target, listener, type
  // and capture flag like the platform does.
  const registry = new WeakMap()
  const registered = (target, listener) => {
    let listeners = registry.get(target)
    if (!listeners) registry.set(target, (listeners = new Map()))
    let types = listeners.get(listener)
    if (!types) listeners.set(listener, (types = new Set()))
    return types
  }
  const key = (type, capture) => `${type}:${Boolean(capture)}`
  const add = EventTarget.prototype.addEventListener
  const remove = EventTarget.prototype.removeEventListener
  EventTarget.prototype.addEventListener = function (type, listener, opts) {
    // Playwright's injected script registers listeners in the page world
    // for its own input checks. In the navigation cycle only listeners whose
    // registration stack contains a site script count.
    const counted =
      listener &&
      (!pageScriptsOnly || new Error().stack.includes(location.origin + '/'))
    if (counted) {
      const capture = typeof opts === 'boolean' ? opts : opts?.capture
      const types = registered(this ?? window, listener)
      const entryKey = key(type, capture)
      if (!types.has(entryKey)) {
        types.add(entryKey)
        tally(type, 1)
        const release = () => {
          if (types.delete(entryKey)) tally(type, -1)
        }
        const signal = typeof opts === 'object' ? opts?.signal : undefined
        if (signal) add.call(signal, 'abort', release, { once: true })
        // A once listener removes itself when it fires.
        if (typeof opts === 'object' && opts?.once)
          add.call(this ?? window, type, release, { once: true, capture })
      }
    }
    return add.call(this ?? window, type, listener, opts)
  }
  EventTarget.prototype.removeEventListener = function (type, listener, opts) {
    const capture = typeof opts === 'boolean' ? opts : opts?.capture
    if (
      listener &&
      registered(this ?? window, listener).delete(key(type, capture))
    )
      tally(type, -1)
    return remove.call(this ?? window, type, listener, opts)
  }
  if (typeof Worker === 'function') {
    const NativeWorker = Worker
    const terminate = NativeWorker.prototype.terminate
    NativeWorker.prototype.terminate = function () {
      if (!this.__vitalsTerminated) {
        this.__vitalsTerminated = true
        probe.workersLive--
      }
      return terminate.call(this)
    }
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args)
        probe.workersCreated++
        probe.workersLive++
      }
    }
  }
}

async function newProfiledPage(browser, profile, probeOptions = {}) {
  const context = await browser.newContext({
    ...profile.context,
    colorScheme: 'light',
    reducedMotion: 'no-preference',
    serviceWorkers: 'block'
  })
  await context.addInitScript(installProbe, probeOptions)
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  if (profile.cpu > 1)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
  if (profile.network)
    await cdp.send('Network.emulateNetworkConditions', profile.network)
  return { context, page, cdp }
}

async function measureRoute(browser, origin, profile, route) {
  touchInput = Boolean(profile.context.hasTouch)
  const { context, page, cdp } = await newProfiledPage(browser, profile)
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: !warmTarget })
  let transferBytes = 0
  let requests = 0
  cdp.on('Network.loadingFinished', (event) => {
    transferBytes += event.encodedDataLength
    requests++
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    if (warmTarget) {
      // Prime the HTTP cache once, then measure a repeat visit.
      await page.goto(origin + route.entry, { waitUntil: 'load' })
      await route.ready(page)
      await page.goto('about:blank')
      transferBytes = 0
      requests = 0
    }
    await page.goto(origin + route.entry, { waitUntil: 'load' })
    await route.ready(page)
    // Let LCP candidates from late images or fonts settle before any input,
    // because the first input finalizes LCP.
    await page.waitForTimeout(1000)
    const beforeInput = await page.evaluate(() => {
      const probe = window.__vitalsProbe
      const navigation = performance.getEntriesByType('navigation')[0]
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]
      return {
        lcp: probe.lcp.at(-1) ?? null,
        ttfbMs: navigation ? navigation.responseStart : null,
        fcpMs: fcp ? fcp.startTime : null,
        loadMs: navigation ? navigation.loadEventEnd : null,
        readyMs: performance.now()
      }
    })
    const loadTransfer = { transferBytes, requests }
    await route.interact(page)
    // Event Timing entries are delivered after the next paint; CLS keeps
    // collecting shifts caused by late content.
    await page.waitForTimeout(1500)
    const probe = await page.evaluate(() => ({
      ...window.__vitalsProbe,
      interactionCount: performance.interactionCount ?? 0
    }))
    const inp = interactionToNextPaint(probe.events, probe.interactionCount)
    const worstEvent = probe.events
      .filter((event) => event.interactionId)
      .sort((a, b) => b.duration - a.duration)[0]
    return {
      lcpMs: round(beforeInput.lcp?.startTime),
      lcpElement: beforeInput.lcp?.element ?? null,
      lcpUrl: beforeInput.lcp?.url ?? null,
      cls: cumulativeLayoutShift(probe.shifts),
      shiftSources: [
        ...new Set(
          probe.shifts
            .filter((shift) => !shift.hadRecentInput && shift.value >= 0.001)
            .flatMap((shift) => shift.sources)
        )
      ].filter(Boolean),
      inpMs: round(inp.inpMs),
      interactions: inp.interactions,
      worstInteraction: worstEvent
        ? {
            name: worstEvent.name,
            inputDelayMs: round(worstEvent.delay),
            processingMs: round(worstEvent.processing)
          }
        : null,
      ttfbMs: round(beforeInput.ttfbMs),
      fcpMs: round(beforeInput.fcpMs),
      loadMs: round(beforeInput.loadMs),
      blockingMs: blockingTime(
        probe.longTasks,
        beforeInput.fcpMs ?? 0,
        beforeInput.readyMs
      ),
      // Bytes and requests until the page was ready, before any input.
      transferBytes: loadTransfer.transferBytes,
      requests: loadTransfer.requests,
      // Including what the interactions loaded lazily (e.g. search index).
      totalTransferBytes: transferBytes,
      errors
    }
  } catch (error) {
    errors.push(
      String(error)
        .split('\n')
        .slice(0, process.env.VITALS_DEBUG ? 12 : 1)
        .join(' | ')
    )
    return { errors }
  } finally {
    await context.close()
  }
}

function round(value) {
  return Number.isFinite(value) ? Math.round(value) : null
}

function summarize(samples) {
  const ok = samples.filter((sample) => !sample.errors.length)
  const keys = [
    'lcpMs',
    'cls',
    'inpMs',
    'ttfbMs',
    'fcpMs',
    'loadMs',
    'blockingMs',
    'transferBytes',
    'requests',
    'totalTransferBytes'
  ]
  const at = (fraction) =>
    Object.fromEntries(
      keys.map((key) => [
        key,
        percentile(
          ok.map((sample) => sample[key]),
          fraction
        )
      ])
    )
  const errors = samples.flatMap((sample, index) =>
    sample.errors.map((error) => `sample ${index + 1}: ${error}`)
  )
  return {
    median: at(0.5),
    p75: at(0.75),
    lcpElements: [...new Set(ok.map((sample) => sample.lcpElement))],
    shiftSources: [...new Set(ok.flatMap((sample) => sample.shiftSources))],
    worstInteraction:
      ok.sort((a, b) => (b.inpMs ?? 0) - (a.inpMs ?? 0))[0]?.worstInteraction ??
      null,
    errors,
    samples
  }
}

// Gallery -> demo -> back, `cycles` times in one tab with the desktop
// profile. Counters on the gallery document are read after every return,
// after a forced GC: page-level listeners and workers (from the probe) and
// renderer-wide DOM counters from CDP, which also see BFCache entries.
async function measureNavigation(browser, origin, cycles = 5) {
  touchInput = false
  const { context, page, cdp } = await newProfiledPage(
    browser,
    profiles.desktop,
    { pageScriptsOnly: true }
  )
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false })
  const demos = ['force-layout', 'csv-import']
  const bfcacheNotUsed = []
  await cdp.send('Page.enable')
  cdp.on('Page.backForwardCacheNotUsed', (event) =>
    bfcacheNotUsed.push(
      ...event.notRestoredExplanations.map(
        (explanation) => `${explanation.type}:${explanation.reason}`
      )
    )
  )
  const snapshots = []
  const visits = []
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const counters = async () => {
    await page.waitForTimeout(800)
    await cdp.send('HeapProfiler.collectGarbage')
    const dom = await cdp.send('Memory.getDOMCounters')
    const probe = await page.evaluate(() => ({
      listeners: window.__vitalsProbe.listeners,
      listenerTypes: { ...window.__vitalsProbe.listenerTypes },
      workersLive: window.__vitalsProbe.workersLive,
      persisted: window.__vitalsPersisted ?? false,
      notRestored: (
        performance.getEntriesByType('navigation')[0]?.notRestoredReasons
          ?.reasons ?? []
      ).map((reason) => reason.reason)
    }))
    return {
      pageListeners: probe.listeners,
      pageListenerTypes: probe.listenerTypes,
      pageWorkers: probe.workersLive,
      tabWorkers: page.workers().length,
      jsEventListeners: dom.jsEventListeners,
      documents: dom.documents,
      nodes: dom.nodes,
      restoredFromBFCache: probe.persisted,
      bfcacheBlockers: probe.notRestored
    }
  }
  try {
    await page.addInitScript(() =>
      window.addEventListener('pageshow', (event) => {
        window.__vitalsPersisted = event.persisted
      })
    )
    await page.goto(origin + '/gallery/#examples', { waitUntil: 'load' })
    await page.locator('#examples-list [data-example-id]').first().waitFor()
    for (let cycle = 1; cycle <= cycles; cycle++) {
      for (const demo of demos) {
        const link = page.locator(`#examples-list a[href*="/${demo}/"]`).first()
        await link.scrollIntoViewIfNeeded()
        // Raw input instead of locator.click(): Playwright's actionability
        // checks install page listeners that would count as growth.
        await Promise.all([page.waitForURL(`**/${demo}/**`), press(page, link)])
        await page.waitForLoadState('load')
        await page.locator('canvas').first().waitFor()
        if (demo === 'force-layout') {
          // Leave with a running Worker simulation: pagehide must release it.
          await press(page, page.locator('#simulate-worker'))
          await page.waitForTimeout(300)
        }
        visits.push({ cycle, demo, ...(await counters()) })
        // A BFCache restore fires pageshow, not load.
        await page.goBack({ waitUntil: 'commit' })
        await page.locator('#examples-list [data-example-id]').first().waitFor()
        snapshots.push({ cycle, demo, ...(await counters()) })
      }
    }
  } catch (error) {
    errors.push(String(error).split('\n')[0])
  } finally {
    await context.close()
  }
  // Budgeted: the gallery document's own listeners and workers. The
  // renderer-wide CDP counters also include BFCache entries and listeners
  // Playwright installs for its input checks, so they are reported only.
  const pick = (keys) =>
    snapshots.map((snapshot) =>
      Object.fromEntries(keys.map((key) => [key, snapshot[key]]))
    )
  return {
    cycles,
    demos,
    growth: errors.length
      ? null
      : navigationGrowth(pick(['pageListeners', 'pageWorkers', 'tabWorkers'])),
    rendererGrowth: errors.length
      ? null
      : navigationGrowth(pick(['jsEventListeners', 'documents', 'nodes'])),
    allReturnsFromBFCache: snapshots.every(
      (snapshot) => snapshot.restoredFromBFCache
    ),
    bfcacheNotUsed: [...new Set(bfcacheNotUsed)],
    maxDemoWorkers: Math.max(0, ...visits.map((visit) => visit.tabWorkers)),
    snapshots,
    visits,
    errors
  }
}

const remote = /^https?:\/\//.test(target)
const warmTarget = Boolean(options.warm)
assert(!warmTarget || remote, 'Warm visits need an HTTP URL with real caching.')
let server
let origin
let revision = null
if (remote) {
  origin = new URL(target).origin
  const response = await globalThis.fetch(origin + '/revision.txt')
  revision = response.ok ? (await response.text()).trim() : null
} else {
  const root = path.resolve(target)
  revision = (
    await readFile(path.join(root, 'revision.txt'), 'utf8').catch(() => '')
  ).trim()
  server = serveDirectory(root, !options.uncompressed)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${server.address().port}`
}

// Playwright disables the back/forward cache by default; real visitors have
// it, and the navigation cycle should exercise BFCache restores.
const browser = await chromium.launch({
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
  ...(process.env.GRAPHORA_CHROMIUM
    ? { executablePath: process.env.GRAPHORA_CHROMIUM }
    : {})
})
const result = {
  kind: 'site-web-vitals-diagnostic',
  capturedAt: new Date().toISOString(),
  sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: here,
    encoding: 'utf8'
  }).trim(),
  target: remote ? { url: target, revision } : { directory: target, revision },
  environment: {
    node: process.version,
    browser: browser.version(),
    os: `${platform()} ${release()}`,
    cpu: cpus()[0]?.model,
    logicalCpus: cpus().length,
    headless: true,
    runsPerRoute: runs,
    serving: remote
      ? 'As served by the target URL'
      : `Loopback directory server, ${options.uncompressed ? 'no compression' : 'gzip level 5 for text types like deploy/nginx.conf'}, Cache-Control: no-cache`,
    cache: warmTarget
      ? 'Repeat visit after one priming load in the same context'
      : 'Cold: new context per sample, HTTP cache disabled',
    note: 'Lab values from one machine, not field data.'
  },
  profiles: {},
  navigation: null
}
try {
  // One discarded warm-up so the first sample does not pay browser startup.
  {
    const { context, page } = await newProfiledPage(browser, profiles.desktop)
    await page.goto(origin + '/gallery/', { waitUntil: 'load' })
    await context.close()
  }
  for (const name of profileNames) {
    const profile = profiles[name]
    const summary = {
      settings: {
        ...profile.context,
        cpuSlowdown: profile.cpu,
        network: profile.network ? 'Slow 4G (150 ms, 1.44 Mbit/s)' : 'none'
      },
      routes: {}
    }
    const selected = options.routes
      ? routes.filter((route) => options.routes.split(',').includes(route.name))
      : routes
    for (const route of selected) {
      const samples = []
      for (let run = 0; run < runs; run++)
        samples.push(await measureRoute(browser, origin, profile, route))
      summary.routes[route.name] = summarize(samples)
      const { median } = summary.routes[route.name]
      process.stderr.write(
        `${name}/${route.name}: LCP ${median.lcpMs} ms, CLS ${median.cls}, INP ${median.inpMs} ms, ${median.transferBytes} B\n`
      )
    }
    result.profiles[name] = summary
  }
  result.navigation = await measureNavigation(browser, origin)
  process.stderr.write(
    `navigation growth: ${JSON.stringify(result.navigation.growth)}\n`
  )
} finally {
  await browser.close()
  server?.close()
}

if (options.out)
  await writeFile(options.out, JSON.stringify(result, null, 2) + '\n')
else process.stdout.write(JSON.stringify(result) + '\n')

if (options.check) {
  const budgets = JSON.parse(
    await readFile(path.join(here, 'site-web-vitals-budgets.json'), 'utf8')
  )
  const violations = checkBudgets(result, budgets)
  for (const violation of violations)
    process.stderr.write(`budget: ${violation}\n`)
  if (violations.length) process.exitCode = 1
  else process.stderr.write('budget: all checks passed\n')
}
