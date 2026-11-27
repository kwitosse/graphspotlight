import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, readdir, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import { resolve, relative, extname, sep } from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { chromium } from '@playwright/test'
import { assertComparablePanPair } from './performance-pan-profile.mjs'

const [baselineDirectory, candidateDirectory, count = '3', variant = 'both'] =
  process.argv.slice(2)
if (
  !baselineDirectory ||
  !candidateDirectory ||
  !['both', 'original', 'diagnostic'].includes(variant)
)
  throw new Error(
    'Usage: node scripts/performance-pan-comparison.mjs <baseline dist/examples> <candidate dist/examples> [pairs=3] [both|original|diagnostic]'
  )
const pairs = Number(count)
if (!Number.isInteger(pairs) || pairs < 1 || pairs > 10)
  throw new Error('Pair count must be an integer in [1,10].')

const artifacts = await Promise.all(
  [baselineDirectory, candidateDirectory].map(async (directory) => {
    const root = resolve(directory)
    const files = {}
    async function hashDirectory(directory) {
      for (const entry of (
        await readdir(directory, { withFileTypes: true })
      ).sort((a, b) => a.name.localeCompare(b.name))) {
        const path = resolve(directory, entry.name)
        if (entry.isDirectory()) await hashDirectory(path)
        else
          files[relative(root, path)] = createHash('sha256')
            .update(await readFile(path))
            .digest('hex')
      }
    }
    await hashDirectory(resolve(root, 'performance/medium-graph'))
    return {
      root,
      sourceRevision: execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {
        encoding: 'utf8'
      }).trim(),
      sourceChanges: execFileSync(
        'git',
        ['-C', root, 'status', '--porcelain'],
        { encoding: 'utf8' }
      ).trim(),
      files
    }
  })
)

const servers = []
let browser
const write = (record) => process.stdout.write(`${JSON.stringify(record)}\n`)
try {
  for (const artifact of artifacts) {
    const server = createServer(async (request, response) => {
      try {
        if (request.url === '/favicon.ico') {
          response.writeHead(204).end()
          return
        }
        const requested = decodeURIComponent(
          new URL(request.url, 'http://localhost').pathname
        )
        let path = resolve(artifact.root, `.${requested}`)
        if (path !== artifact.root && !path.startsWith(artifact.root + sep)) {
          response.writeHead(403).end()
          return
        }
        if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html')
        const mime = {
          '.js': 'text/javascript',
          '.html': 'text/html',
          '.css': 'text/css',
          '.json': 'application/json',
          '.wasm': 'application/wasm'
        }
        response.writeHead(200, {
          'content-type': mime[extname(path)] ?? 'application/octet-stream',
          'cache-control': 'no-store'
        })
        response.end(await readFile(path))
      } catch {
        response.writeHead(404).end()
      }
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    servers.push(server)
    artifact.url = `http://127.0.0.1:${server.address().port}`
  }
  browser = await chromium.launch({ headless: true })
  const environment = {
    browser: browser.version(),
    node: process.version,
    os: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0]?.model,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    headless: true,
    pairs,
    startedAt: new Date().toISOString(),
    loadAtStart: os.loadavg(),
    fixture: {
      nodes: 5000,
      density: 3,
      seed: 20260910,
      layout: 'worker',
      detail: 'off',
      labels: 'sparse'
    }
  }
  write({ type: 'environment', environment, artifacts })
  const variants = variant === 'both' ? ['original', 'diagnostic'] : [variant]
  for (const shape of ['clustered', 'dense-hubs']) {
    for (const instrumentation of variants) {
      const samples = []
      for (let pair = 0; pair < pairs; pair++) {
        const order = pair % 2 === 0 ? [0, 1] : [1, 0]
        const paired = []
        for (const revision of order) {
          const page = await browser.newPage({
            viewport: environment.viewport,
            deviceScaleFactor: 1
          })
          const errors = []
          page.on('pageerror', (error) => errors.push(error.message))
          page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text())
          })
          try {
            const url = new URL(
              '/performance/medium-graph/',
              artifacts[revision].url
            )
            for (const [key, value] of Object.entries({
              ...environment.fixture,
              shape
            }))
              url.searchParams.set(key, String(value))
            if (instrumentation === 'diagnostic')
              url.searchParams.set('diagnostics', 'pan')
            await page.goto(url.href, {
              waitUntil: 'domcontentloaded',
              timeout: 120_000
            })
            await page
              .locator('#graph[data-ready="true"]')
              .waitFor({ timeout: 120_000 })
            await page
              .getByRole('button', { name: 'Run interaction workload' })
              .click()
            await page
              .locator('#graph[data-interaction-ready="true"]')
              .waitFor()
            const evidence = await page.evaluate(
              () => globalThis.__GRAPHORA_PERFORMANCE__
            )
            assert.ok(evidence, 'Missing original performance evidence')
            assert.deepEqual(errors, [], 'Browser errors')
            assert.ok(
              Number.isFinite(evidence.measurements.panRenderBoundaryMs),
              'Missing original pan metric'
            )
            if (instrumentation === 'diagnostic') {
              assert.ok(
                evidence.panDiagnostics,
                'Diagnostic source overlay is missing'
              )
              assert.equal(
                evidence.panDiagnostics.renderCount,
                1,
                'Unexpected renders inside pan boundary'
              )
              assert.equal(
                evidence.panDiagnostics.schedulerCallbackCount,
                1,
                'Unexpected scheduler callbacks'
              )
            } else
              assert.equal(
                evidence.panDiagnostics,
                undefined,
                'Original variant is instrumented'
              )
            paired[revision] = evidence
            write({
              type: 'sample',
              pair,
              order,
              revision: revision === 0 ? 'baseline' : 'candidate',
              shape,
              instrumentation,
              load: os.loadavg(),
              evidence
            })
          } catch (error) {
            write({
              type: 'failure',
              pair,
              order,
              revision: revision === 0 ? 'baseline' : 'candidate',
              shape,
              instrumentation,
              errors,
              error: String(error),
              load: os.loadavg()
            })
            throw error
          } finally {
            await page.close()
          }
        }
        try {
          assertComparablePanPair(paired[0], paired[1], environment.fixture)
        } catch (error) {
          write({
            type: 'failure',
            phase: 'pairing',
            pair,
            order,
            shape,
            instrumentation,
            error: String(error),
            load: os.loadavg()
          })
          throw error
        }
        samples.push(paired)
      }
      const before = samples.map(
        ([sample]) => sample.measurements.panRenderBoundaryMs
      )
      const after = samples.map(
        ([, sample]) => sample.measurements.panRenderBoundaryMs
      )
      const summaries = {}
      if (instrumentation === 'diagnostic') {
        for (const key of Object.keys(samples[0][0].panDiagnostics)) {
          summaries[key] = {
            baselineMedian: median(
              samples.map(([sample]) => sample.panDiagnostics[key])
            ),
            candidateMedian: median(
              samples.map(([, sample]) => sample.panDiagnostics[key])
            )
          }
        }
      }
      write({
        type: 'summary',
        shape,
        instrumentation,
        baselineMs: median(before),
        candidateMs: median(after),
        pairedMedianChangeMs: median(
          after.map((value, index) => value - before[index])
        ),
        pairedMedianChangePercent: median(
          after.map(
            (value, index) => (100 * (value - before[index])) / before[index]
          )
        ),
        rawPairs: before.map((value, index) => [value, after[index]]),
        diagnostics: summaries
      })
    }
  }
} finally {
  await browser?.close()
  await Promise.all(
    servers.map((server) => new Promise((resolve) => server.close(resolve)))
  )
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}
