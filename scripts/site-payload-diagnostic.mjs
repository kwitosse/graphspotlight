import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { cpus, platform, release } from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { URL } from 'node:url'
import { chromium } from '@playwright/test'
import { artifactProof, sha256 } from './incremental-diagnostic-provenance.mjs'

const viewport = { width: 390, height: 844 }
const samplesPerRoute = 3
const observationTailMs = 750
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}
const routes = [
  {
    name: 'landing',
    entry: '/',
    pathname: '/gallery/',
    ready: (page) =>
      page.locator('#hero-graph[data-ready="true"] canvas').waitFor()
  },
  {
    name: 'gallery',
    entry: '/gallery/#examples',
    pathname: '/gallery/',
    ready: async (page) => {
      await page.locator('#examples-list [data-example-id]').first().waitFor()
      await page.locator('#example-search').scrollIntoViewIfNeeded()
    }
  },
  {
    name: 'docs',
    entry: '/docs/',
    pathname: '/docs/',
    ready: (page) =>
      page.getByRole('link', { name: 'Create your first graph' }).waitFor()
  },
  {
    name: 'playground',
    entry: '/vanilla/csv-import/index.html',
    pathname: '/vanilla/csv-import/index.html',
    ready: (page) =>
      page.getByText('Imported 3 nodes and 2 edges.', { exact: true }).waitFor()
  }
]

function serveArtifact(root, files) {
  const mismatchedFiles = new Set()
  const server = createServer((request, response) => {
    void (async () => {
      const pathname = decodeURIComponent(
        new URL(request.url, 'http://127.0.0.1').pathname
      )
      const file = pathname.endsWith('/') ? pathname + 'index.html' : pathname
      const relative = path.join(...file.split('/').slice(1))
      if (!Object.hasOwn(files, relative)) {
        response.writeHead(404).end()
        return
      }
      const bytes = await readFile(path.join(root, relative))
      if (sha256(bytes) !== files[relative].sha256) {
        mismatchedFiles.add(relative)
        response.writeHead(409).end()
        return
      }
      response
        .writeHead(200, {
          'Cache-Control': 'no-store',
          'Content-Length': bytes.length,
          'Content-Type':
            types[path.extname(file)] ?? 'application/octet-stream'
        })
        .end(bytes)
    })().catch(() => response.writeHead(500).end())
  })
  return { server, mismatchedFiles }
}

async function measure(browser, origin, route, sampleNumber) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    colorScheme: 'light',
    serviceWorkers: 'block'
  })
  const requests = new Map()
  const workerUrls = new Set()
  const details = []
  const errors = []
  let start
  const elapsed = () => Math.round(performance.now() - start)
  let readyMs
  let entryUrl
  let observationEndedMs
  try {
    // Routing disables the HTTP cache and confines site fetches to this origin.
    await context.route('**/*', (interception) =>
      new URL(interception.request().url()).origin === origin
        ? interception.continue()
        : interception.abort('blockedbyclient')
    )
    context.on('request', (request) => {
      const url = new URL(request.url())
      requests.set(request, {
        url: url.href,
        type: request.resourceType(),
        browserType: request.resourceType(),
        local: url.origin === origin,
        startedMs: elapsed(),
        state: 'pending'
      })
    })
    context.on('requestfailed', (request) => {
      const record = requests.get(request)
      if (record) {
        record.state = 'failed'
        record.failure = request.failure()?.errorText
        record.finishedMs = elapsed()
      }
    })
    context.on('requestfinished', (request) => {
      const record = requests.get(request)
      if (!record) return
      record.state = 'finished'
      record.finishedMs = elapsed()
      details.push(
        (async () => {
          const response = await request.response()
          assert(response, 'Finished request has no response')
          const { responseHeadersSize, responseBodySize } =
            await request.sizes()
          record.status = response.status()
          record.playwrightResponseHeaderBytes = responseHeadersSize
          record.playwrightResponseBodyBytes = responseBodySize
          const headers = response.headers()
          record.contentType = headers['content-type']
          if (record.contentType === types['.js']) record.type = 'script'
          if (record.local && response.ok()) {
            const length = headers['content-length']
            assert(
              /^[0-9]+$/.test(length ?? '') &&
                Number.isSafeInteger(Number(length)),
              `Missing or invalid loopback content length for ${record.url}`
            )
            record.servedBodyBytes = Number(length)
          }
        })().catch((error) => {
          errors.push(String(error))
        })
      )
    })
    const page = await context.newPage()
    page.on('worker', (worker) => workerUrls.add(worker.url()))
    page.on('pageerror', (error) => errors.push(error.message))
    start = performance.now()
    await page.goto(origin + route.entry, { waitUntil: 'commit' })
    await page.waitForURL((url) => url.pathname === route.pathname, {
      waitUntil: 'load'
    })
    await route.ready(page)
    readyMs = elapsed()
    entryUrl = page.url()
    await delay(observationTailMs)
    observationEndedMs = elapsed()
  } catch (error) {
    errors.push(String(error))
  } finally {
    context.removeAllListeners('request')
    context.removeAllListeners('requestfailed')
    context.removeAllListeners('requestfinished')
    await Promise.all(details)
    await context.close()
  }
  const records = [...requests.values()]
  const requiredDocuments = [
    ...new Set([route.entry.split('#')[0], route.pathname])
  ]
  for (const pathname of requiredDocuments) {
    if (
      !records.some(
        (record) =>
          record.local &&
          record.type === 'document' &&
          record.status === 200 &&
          new URL(record.url).pathname === pathname
      )
    )
      errors.push(`No successful document transfer for ${pathname}`)
  }
  const byType = {}
  for (const request of records) {
    if (workerUrls.has(request.url)) request.type = 'worker-script'
    if (
      request.local &&
      (request.state === 'pending' ||
        request.status >= 400 ||
        (request.state === 'failed' && request.failure !== 'net::ERR_ABORTED'))
    )
      errors.push(
        `${request.url}: ${request.failure ?? request.status ?? request.state}`
      )
    if (!request.local || request.state !== 'finished') continue
    const totals = (byType[request.type] ??= {
      count: 0,
      servedBodyBytes: 0,
      playwrightResponseHeaderBytes: 0,
      playwrightResponseBodyBytes: 0
    })
    totals.count++
    totals.servedBodyBytes += request.servedBodyBytes ?? 0
    totals.playwrightResponseHeaderBytes +=
      request.playwrightResponseHeaderBytes ?? 0
    totals.playwrightResponseBodyBytes +=
      request.playwrightResponseBodyBytes ?? 0
  }
  return {
    route: route.name,
    sample: sampleNumber,
    entryUrl,
    readyMs,
    observationEndedMs,
    byType,
    workerUrls: [...workerUrls],
    requests: records,
    errors
  }
}

function range(values) {
  const [min, median, max] = values.sort((a, b) => a - b)
  return { min, median, max }
}

function summarize(samples) {
  if (samples.some(({ errors }) => errors.length)) return null
  const resourceTypes = new Set(
    samples.flatMap(({ byType }) => Object.keys(byType))
  )
  return {
    readyMs: range(samples.map(({ readyMs }) => readyMs)),
    byType: Object.fromEntries(
      [...resourceTypes]
        .sort()
        .map((type) => [
          type,
          Object.fromEntries(
            [
              'count',
              'servedBodyBytes',
              'playwrightResponseHeaderBytes',
              'playwrightResponseBodyBytes'
            ].map((field) => [
              field,
              range(samples.map(({ byType }) => byType[type]?.[field] ?? 0))
            ])
          )
        ])
    )
  }
}

async function main() {
  const [directory, expectedRevision, ...extra] = process.argv.slice(2)
  assert(
    directory && /^[a-f0-9]{40}$/.test(expectedRevision ?? '') && !extra.length,
    'Usage: node scripts/site-payload-diagnostic.mjs SITE_DIRECTORY EXPECTED_REVISION'
  )
  const root = path.resolve(directory)
  const revision = (
    await readFile(path.join(root, 'revision.txt'), 'utf8')
  ).trim()
  assert.equal(
    revision,
    expectedRevision,
    'Site revision differs from expected revision'
  )
  const git = (args) =>
    execFileSync('git', args, {
      cwd: new URL('../', import.meta.url),
      encoding: 'utf8'
    }).trim()
  const sourceRevision = git(['rev-parse', 'HEAD'])
  assert.equal(
    git(['status', '--porcelain']),
    '',
    'Commit the diagnostic before collecting evidence'
  )
  const before = artifactProof(root)
  const { server, mismatchedFiles } = serveArtifact(root, before.files)
  let browser
  let browserVersion
  const measured = []
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    browser = await chromium.launch({ headless: true })
    browserVersion = browser.version()
    const origin = `http://127.0.0.1:${server.address().port}`
    const servedRevision = async () =>
      (await (await globalThis.fetch(origin + '/revision.txt')).text()).trim()
    assert.equal(await servedRevision(), revision)
    for (const route of routes) {
      const samples = []
      for (let sample = 1; sample <= samplesPerRoute; sample++)
        samples.push(await measure(browser, origin, route, sample))
      measured.push({ route: route.name, summary: summarize(samples), samples })
    }
    assert.equal(await servedRevision(), revision)
  } finally {
    try {
      await browser?.close()
    } finally {
      server.closeAllConnections()
      if (server.listening) {
        const closed = once(server, 'close')
        server.close()
        await closed
      }
    }
  }
  const unchanged =
    before.sha256 === artifactProof(root).sha256 && mismatchedFiles.size === 0
  process.stdout.write(
    JSON.stringify({
      kind: 'site-payload-diagnostic',
      capturedAt: new Date().toISOString(),
      sourceRevision,
      artifact: {
        revision,
        sha256: before.sha256,
        fileCount: Object.keys(before.files).length,
        mismatchedFiles: [...mismatchedFiles].sort(),
        unchanged
      },
      environment: {
        node: process.version,
        browser: browserVersion,
        os: `${platform()} ${release()}`,
        cpu: cpus()[0]?.model,
        logicalCpus: cpus().length,
        viewport,
        deviceScaleFactor: 1,
        colorScheme: 'light',
        headless: true,
        network: 'Unthrottled HTTP loopback with no content compression',
        cache:
          'New context per sample, HTTP cache disabled, service workers blocked',
        observationTailMs
      },
      routes: measured
    }) + '\n'
  )
  if (!unchanged || measured.some(({ summary }) => summary === null))
    process.exitCode = 1
}

await main()
