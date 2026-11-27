/* global document, window, performance, requestAnimationFrame */
// PERF-09 #130 lab diagnostic: repeated cold or warm navigations until the
// first nonblank canvas pixel, with optional CPU and network throttling.
//
//   node scripts/first-graph-timing-diagnostic.mjs <dist-dir|http-url> \
//     [runs=15] [cpu=1] [none|slow4g|warm|warm-slow4g]
//
// A directory is served uncompressed with Cache-Control: no-store, so it only
// supports cold profiles. Warm profiles need a URL served with the real
// deploy/nginx.conf. The first launch is a discarded warm-up. These are lab
// medians from one machine, not field data.
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'

const [target, runsArg = '15', cpuArg = '1', profile = 'none'] =
  process.argv.slice(2)
if (!target || !['none', 'slow4g', 'warm', 'warm-slow4g'].includes(profile))
  throw new Error(
    'Usage: first-graph-timing-diagnostic.mjs <dist|url> [runs] [cpu] [none|slow4g|warm|warm-slow4g]'
  )
const warm = profile.startsWith('warm')
const remote = /^https?:\/\//.test(target)
if (warm && !remote) throw new Error('Warm profiles need an HTTP URL.')

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
}
const server = remote
  ? undefined
  : http.createServer(async (request, response) => {
      let file = decodeURIComponent(
        new URL(request.url, 'http://127.0.0.1').pathname
      )
      if (file.endsWith('/')) file += 'index.html'
      try {
        const body = await readFile(path.join(target, file))
        response.writeHead(200, {
          'content-type':
            types[path.extname(file)] ?? 'application/octet-stream',
          'cache-control': 'no-store'
        })
        response.end(body)
      } catch {
        response.writeHead(404).end()
      }
    })
if (server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = remote ? target : `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch(
  process.env.GRAPHORA_CHROMIUM
    ? { executablePath: process.env.GRAPHORA_CHROMIUM }
    : {}
)
const results = []
for (let run = 0; run <= Number(runsArg); run++) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }
  })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  // Revalidated responses (304) still cost a server round trip; only requests
  // served from the HTTP cache without contacting the server count as cached.
  const responses = { serverResponses: 0, cached: 0 }
  let counting = !warm
  let total = 0
  cdp.on('Network.responseReceived', () => {
    if (counting) total++
  })
  cdp.on('Network.requestServedFromCache', () => {
    if (counting) responses.cached++
  })
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: !warm })
  if (Number(cpuArg) > 1)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpuArg) })
  if (profile.endsWith('slow4g'))
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: ((1.6e6 / 8) * 0.9) | 0,
      uploadThroughput: ((750e3 / 8) * 0.9) | 0
    })
  await page.addInitScript(() => {
    const check = () => {
      for (const canvas of document.querySelectorAll('canvas')) {
        if (!canvas.width || !canvas.height) continue
        const context = canvas.getContext('2d')
        if (!context) continue
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
        for (let i = 3; i < pixels.data.length; i += 16)
          if (pixels.data[i] !== 0) {
            window.__graphoraFirstGraph = performance.now()
            return
          }
      }
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  const firstGraph = () =>
    page.waitForFunction(
      () => window.__graphoraFirstGraph !== undefined,
      null,
      {
        timeout: 60_000
      }
    )
  if (warm) {
    await page.goto(url, { waitUntil: 'load' })
    await firstGraph()
    await page.waitForTimeout(300)
    await page.goto('about:blank')
    counting = true
  }
  await cdp.send('Performance.enable')
  await page.goto(url, { waitUntil: 'commit' })
  await firstGraph()
  const sample = await page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0]
    const resources = performance.getEntriesByType('resource')
    return {
      firstGraph: window.__graphoraFirstGraph,
      fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      domContentLoaded: navigation.domContentLoadedEventEnd,
      lastScriptOrStyleEnd: Math.max(
        0,
        ...resources
          .filter((entry) => /\.(m?js|css)(\?|$)/.test(entry.name))
          .map((entry) => entry.responseEnd)
      )
    }
  })
  const metrics = Object.fromEntries(
    (await cdp.send('Performance.getMetrics')).metrics.map((metric) => [
      metric.name,
      metric.value
    ])
  )
  responses.serverResponses = total - responses.cached
  Object.assign(sample, responses, {
    scriptMs: metrics.ScriptDuration * 1000,
    taskMs: metrics.TaskDuration * 1000
  })
  if (run > 0) results.push(sample)
  await context.close()
}
await browser.close()
server?.close()

const quantile = (key, q) => {
  const values = results
    .map((sample) => sample[key])
    .filter((value) => value !== undefined)
    .sort((a, b) => a - b)
  return values.length
    ? Number(
        values[
          Math.min(values.length - 1, Math.floor(values.length * q))
        ].toFixed(1)
      )
    : null
}
const keys = [
  'firstGraph',
  'fcp',
  'domContentLoaded',
  'lastScriptOrStyleEnd',
  'scriptMs',
  'taskMs',
  'serverResponses',
  'cached'
]
process.stdout.write(
  JSON.stringify({
    target,
    runs: results.length,
    cpuThrottling: Number(cpuArg),
    profile,
    median: Object.fromEntries(keys.map((key) => [key, quantile(key, 0.5)])),
    p90FirstGraph: quantile('firstGraph', 0.9)
  }) + '\n'
)
