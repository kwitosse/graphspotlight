import { createServer } from 'node:http'
import { readFile, lstat } from 'node:fs/promises'
import { setTimeout, clearTimeout } from 'node:timers'
import process from 'node:process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import {
  runtimeProof,
  artifactProof,
  runtimeBase
} from './incremental-diagnostic-provenance.mjs'

const emit = (value) => process.stdout.write(JSON.stringify(value) + '\n')
async function deadline(promise, ms) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Single diagnostic deadline exceeded')),
          ms
        )
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}
async function main() {
  const nativeAttribution = process.env.GRAPHORA_DIAGNOSTIC_NATIVE_ATTRIBUTION
  if (nativeAttribution !== undefined && nativeAttribution !== '1')
    throw new Error('GRAPHORA_DIAGNOSTIC_NATIVE_ATTRIBUTION must be unset or 1')
  const cacheAccounting = process.env.GRAPHORA_DIAGNOSTIC_CACHE_ACCOUNTING
  if (cacheAccounting !== undefined && cacheAccounting !== '1')
    throw new Error('GRAPHORA_DIAGNOSTIC_CACHE_ACCOUNTING must be unset or 1')
  const cacheLookupTrace = process.env.GRAPHORA_DIAGNOSTIC_CACHE_LOOKUP_TRACE
  if (cacheLookupTrace !== undefined && cacheLookupTrace !== '1')
    throw new Error('GRAPHORA_DIAGNOSTIC_CACHE_LOOKUP_TRACE must be unset or 1')
  if (cacheLookupTrace === '1' && cacheAccounting !== '1')
    throw new Error(
      'GRAPHORA_DIAGNOSTIC_CACHE_LOOKUP_TRACE requires cache accounting'
    )
  const args = process.argv.slice(2),
    options = {}
  for (let i = 0; i < args.length; i += 2) {
    if (
      !['--artifact', '--port'].includes(args[i]) ||
      !args[i + 1] ||
      options[args[i]]
    )
      throw new Error('Use unique --artifact/--port pairs only')
    options[args[i]] = args[i + 1]
  }
  const libraryRoot = fileURLToPath(new URL('../', import.meta.url)),
    proof = runtimeProof(libraryRoot)
  if (proof.sourceDirty)
    throw new Error('Diagnostic requires committed clean sources')
  const root = path.resolve(
    options['--artifact'] ??
      path.join(libraryRoot, 'dist/diagnostics/incremental-await')
  )
  const build = JSON.parse(
    await readFile(path.join(root, 'diagnostic-build.json'), 'utf8')
  )
  const ordered = (value) =>
    JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
  if (
    build.runtimeBase !== runtimeBase ||
    build.sourceRevision !== proof.sourceRevision ||
    build.sourceDirty ||
    build.runtimeSourceTreeSha256 !== proof.runtimeSourceTreeSha256 ||
    ordered(build.compiled) !== ordered(proof.compiled) ||
    !build.harness ||
    ordered(build.harness) !== ordered(proof.harness)
  )
    throw new Error(
      'Diagnostic artifact does not match the clean unchanged runtime/build'
    )
  const artifact = artifactProof(root),
    port = Number(options['--port'] ?? 4192)
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
    throw new Error('Invalid loopback port')
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.map': 'application/json'
  }
  const server = createServer((request, response) => {
    void (async () => {
      const name = decodeURIComponent(
        new URL(request.url ?? '/', 'http://127.0.0.1').pathname
      )
      const file = path.resolve(
        root,
        '.' + (name === '/' ? '/index.html' : name)
      )
      if (!file.startsWith(root + path.sep)) {
        response.writeHead(403).end()
        return
      }
      const stat = await lstat(file)
      if (!stat.isFile()) {
        response.writeHead(404).end()
        return
      }
      response.setHeader(
        'Content-Type',
        types[path.extname(file)] ?? 'application/octet-stream'
      )
      response.setHeader('Cache-Control', 'no-store')
      response.end(await readFile(file))
    })().catch(() => {
      response.writeHead(404).end()
    })
  })
  let browser, page
  const cleanupErrors = []
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', resolve)
    })
    browser = await chromium.launch({ headless: true })
    page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference'
    })
    const errors = []
    const note = (message) => {
      if (errors.length < 32) errors.push(message)
      else if (errors.length === 32)
        errors.push('Further browser errors truncated')
    }
    page.on('pageerror', (error) => note(error.message))
    page.on('console', (entry) => {
      if (entry.type() === 'error') note(entry.text())
    })
    if (nativeAttribution === '1')
      await page.addInitScript(() => {
        globalThis.__GRAPHORA_NATIVE_ATTRIBUTION__ = true
      })
    if (cacheAccounting === '1')
      await page.addInitScript(() => {
        globalThis.__GRAPHORA_CACHE_ACCOUNTING__ = true
      })
    if (cacheLookupTrace === '1')
      await page.addInitScript(() => {
        globalThis.__GRAPHORA_CACHE_LOOKUP_TRACE__ = true
      })
    await page.goto(`http://127.0.0.1:${port}/`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    })
    await page
      .locator('html[data-diagnostic-ready="true"]')
      .waitFor({ timeout: 30000 })
    const environment = {
      node: process.version,
      browser: browser.version(),
      os: `${os.platform()} ${os.release()}`,
      cpu: os.cpus()[0]?.model,
      cpuCount: os.cpus().length,
      viewport: { width: 1280, height: 800 },
      devicePixelRatio: 1,
      headless: true,
      startedAt: new Date().toISOString(),
      loadBefore: os.loadavg()
    }
    const result = await deadline(
      page.evaluate(() => globalThis.__GRAPHORA_INCREMENTAL_DIAGNOSTIC__.run()),
      120000
    )
    emit({
      kind: 'single-incremental-diagnostic',
      environment,
      build,
      artifact,
      errors,
      result,
      loadAfter: os.loadavg(),
      limitations:
        'Exactly one instrumented Off/expanded/clustered1000 case. No warmup, repeats, timing pass or solver change.'
    })
    if (!result.controlsPassed || errors.length) process.exitCode = 1
  } finally {
    if (page && !page.isClosed())
      try {
        await deadline(
          page.evaluate(() =>
            globalThis.__GRAPHORA_INCREMENTAL_DIAGNOSTIC__?.restore()
          ),
          2000
        )
      } catch (error) {
        cleanupErrors.push(String(error))
      }
    try {
      await browser?.close()
    } catch (error) {
      cleanupErrors.push(String(error))
    }
    server.closeAllConnections()
    if (server.listening) await new Promise((resolve) => server.close(resolve))
    emit({
      kind: 'diagnostic-driver-cleanup',
      browserClosed: !browser?.isConnected(),
      serverClosed: !server.listening,
      cleanupErrors
    })
    if (cleanupErrors.length) process.exitCode = 1
  }
}
main().catch((error) => {
  emit({
    kind: 'diagnostic-driver-error',
    controlsPassed: false,
    message: error instanceof Error ? error.message : String(error)
  })
  process.exitCode = 1
})
