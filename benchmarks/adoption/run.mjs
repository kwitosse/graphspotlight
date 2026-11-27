// Cross-library adoption benchmark runner (ADOPT-09 #180).
//
// Serves the built pages from ./dist, runs every library x scenario cell in a
// fresh browser context and writes JSONL to stdout (or --out): one
// environment record, every sample (warm-up, aborted and failed ones too)
// and one summary per cell. Nothing here is a CI gate.
/* global window, document, requestAnimationFrame, fetch, createImageBitmap, OffscreenCanvas */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { clearTimeout, setTimeout } from 'node:timers'
import { fileURLToPath, URL } from 'node:url'

import { chromium } from '@playwright/test'

import { scenarioKey, summarizeSamples } from './stats.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const distRoot = path.join(root, 'dist')
const options = parseArguments(process.argv.slice(2))
const records = []
const emit = (record) => {
  records.push(record)
  if (options.out === undefined)
    process.stdout.write(`${JSON.stringify(record)}\n`)
  else process.stderr.write(progressLine(record))
}

const server = await serve(distRoot)
const baseUrl = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({
  headless: true,
  ...(options.executablePath ? { executablePath: options.executablePath } : {}),
  args: options.browserArgs
})

try {
  emit({ type: 'environment', ...(await environment(browser)) })
  const abortedFrom = new Map()
  for (const scenario of scenarios(options)) {
    const hashes = new Map()
    for (const library of options.libraries) {
      if (library !== 'graphora' && scenario.layout !== 'preset') continue
      const abortKey = `${library}/${scenario.layout}/${scenario.shape}/${scenario.density}`
      const abortedAt = abortedFrom.get(abortKey)
      if (abortedAt !== undefined && scenario.nodes >= abortedAt) {
        emit({
          type: 'summary',
          library,
          scenario,
          key: scenarioKey(scenario),
          status: 'skipped-after-abort',
          reason: `A ${abortedAt}-node sample of this series exceeded the abort limit.`
        })
        continue
      }
      const stress = scenario.nodes >= options.stressFrom
      const runs = stress ? options.stressRuns : options.runs
      const warmups = stress ? 0 : options.warmup
      const measured = []
      let cellStatus = 'measured'
      for (let index = 0; index < warmups + runs; index++) {
        const sample = await runSample(browser, library, scenario, {
          warmup: index < warmups,
          index: index - warmups
        })
        emit(sample)
        if (sample.fixture?.sha256) hashes.set(library, sample.fixture.sha256)
        if (sample.status !== 'measured') {
          cellStatus = sample.status
          if (sample.status === 'aborted' || sample.status === 'unresponsive')
            abortedFrom.set(abortKey, scenario.nodes)
          break
        }
        if (!sample.warmup) measured.push(sample)
      }
      emit({
        type: 'summary',
        library,
        scenario,
        key: scenarioKey(scenario),
        stress,
        status: cellStatus,
        measuredSamples: measured.length,
        warmups,
        fixture: measured[0]?.fixture,
        unavailable: measured[0]?.unavailable ?? [],
        statistics: summarizeSamples(
          measured.map((sample) => ({
            ...sample.measurements,
            ...flattenMemory(sample.memory)
          }))
        ),
        allVisible:
          measured.length > 0 &&
          measured.every((sample) => sample.visible?.nonblank)
      })
    }
    const distinct = new Set(hashes.values())
    emit({
      type: 'hash-check',
      key: scenarioKey(scenario),
      consistent: distinct.size <= 1,
      hashes: Object.fromEntries(hashes)
    })
  }
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
  if (options.out !== undefined)
    await writeFile(
      options.out,
      records.map((record) => JSON.stringify(record)).join('\n') + '\n'
    )
}

if (options.check) {
  // Smoke gate for non-stress cells: every sample measured and visible, and
  // every library parsed byte-identical fixture text. Timings never gate.
  const problems = records.filter(
    (record) =>
      (record.type === 'sample' &&
        record.scenario.nodes < options.stressFrom &&
        record.status !== 'measured') ||
      (record.type === 'hash-check' && !record.consistent)
  )
  for (const problem of problems)
    process.stderr.write(
      `check failed: ${problem.type} ${problem.library ?? ''} ${problem.key} ${problem.status ?? 'hash mismatch'} ${problem.error ?? ''}\n`
    )
  if (problems.length > 0) process.exitCode = 1
}

async function runSample(browser, library, scenario, { warmup, index }) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400)
      errors.push(`HTTP ${response.status()} ${response.url()}`)
  })
  const base = {
    type: 'sample',
    library,
    scenario,
    key: scenarioKey(scenario),
    warmup,
    index
  }
  const hardLimitMs = options.budgetMs + options.graceMs
  try {
    const cdp = await context.newCDPSession(page)
    await cdp.send('HeapProfiler.enable')
    const url = new URL(`/${library}.html`, baseUrl)
    url.searchParams.set('nodes', String(scenario.nodes))
    url.searchParams.set('density', String(scenario.density))
    url.searchParams.set('shape', scenario.shape)
    url.searchParams.set('seed', String(options.seed))
    url.searchParams.set('layout', scenario.layout)
    url.searchParams.set('budgetMs', String(options.budgetMs))
    await page.goto(url.toString(), { waitUntil: 'load' })
    await waitForPhase(page, ['fixture-ready', 'failed'], hardLimitMs)
    const baseline = await memory(cdp)
    await page.evaluate(() => window.__ADOPTION__.start())
    const phase = await waitForPhase(
      page,
      ['measured', 'aborted', 'failed'],
      hardLimitMs
    )
    const state = await readState(page)
    if (phase !== 'measured') {
      return {
        ...base,
        status: phase,
        fixture: state.fixture,
        abortedPhase: state.currentPhase,
        completedPhases: state.completedPhases,
        error: state.error ?? errors.join('; '),
        limitMs: options.budgetMs
      }
    }
    // The control page draws nothing by design.
    const visible =
      library === 'control'
        ? { nonblank: true, control: true }
        : await checkVisible(page, cdp, base)
    const live = await memory(cdp)
    await page.evaluate(() => window.__ADOPTION__.dispose())
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    )
    const afterDispose = await memory(cdp)
    const disposed = await readState(page)
    if (errors.length > 0)
      return {
        ...base,
        status: 'failed',
        fixture: state.fixture,
        error: errors.join('; ')
      }
    return {
      ...base,
      status: visible.nonblank ? 'measured' : 'failed',
      ...(visible.nonblank
        ? {}
        : { error: 'Screenshot of the graph host was blank.' }),
      libraryInfo: state.library,
      fixture: state.fixture,
      fixtureTimings: state.fixtureTimings,
      measurements: { ...state.measurements, disposeMs: disposed.disposeMs },
      details: state.details,
      unavailable: state.unavailable,
      visible,
      memory: {
        baseline,
        live,
        afterDispose,
        residualContainerChildren: disposed.residualContainerChildren
      }
    }
  } catch (error) {
    const timedOut = error instanceof PhaseTimeoutError
    let state
    if (timedOut) state = await readState(page, 2_000).catch(() => undefined)
    return {
      ...base,
      status: timedOut ? (state ? 'aborted' : 'unresponsive') : 'failed',
      fixture: state?.fixture,
      abortedPhase: state?.currentPhase,
      completedPhases: state?.completedPhases,
      error: error instanceof Error ? error.message : String(error),
      limitMs: hardLimitMs
    }
  } finally {
    await context.close().catch(() => {})
  }
}

class PhaseTimeoutError extends Error {}

/** Polls with plain evaluate calls; waitForFunction would add page listeners. */
async function waitForPhase(page, phases, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    let timer
    const phase = await Promise.race([
      page.evaluate(() => window.__ADOPTION__?.phase),
      new Promise((resolve) => {
        timer = setTimeout(
          () => resolve(undefined),
          Math.max(0, deadline - Date.now())
        )
      })
    ]).finally(() => clearTimeout(timer))
    if (phases.includes(phase)) return phase
    if (Date.now() >= deadline)
      throw new PhaseTimeoutError(
        `No phase ${phases.join('/')} within ${timeoutMs} ms.`
      )
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

async function readState(page, timeoutMs = 10_000) {
  let timer
  return Promise.race([
    page.evaluate(() => JSON.parse(JSON.stringify(window.__ADOPTION__))),
    new Promise((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('Page unresponsive.')),
        timeoutMs
      )
    })
  ]).finally(() => clearTimeout(timer))
}

/** Forced GC, then V8 heap and DOM counters; scalar values only. */
async function memory(cdp) {
  await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('HeapProfiler.collectGarbage')
  const heap = await cdp.send('Runtime.getHeapUsage')
  const dom = await cdp.send('Memory.getDOMCounters')
  return {
    usedHeapBytes: heap.usedSize,
    totalHeapBytes: heap.totalSize,
    documents: dom.documents,
    domNodes: dom.nodes,
    jsEventListeners: dom.jsEventListeners
  }
}

function flattenMemory(memory) {
  if (memory === undefined) return {}
  return {
    liveHeapDeltaMiB: mib(
      memory.live.usedHeapBytes - memory.baseline.usedHeapBytes
    ),
    retainedHeapAfterDisposeMiB: mib(
      memory.afterDispose.usedHeapBytes - memory.baseline.usedHeapBytes
    ),
    domNodesAfterDisposeDelta:
      memory.afterDispose.domNodes - memory.baseline.domNodes,
    listenersAfterDisposeDelta:
      memory.afterDispose.jsEventListeners - memory.baseline.jsEventListeners
  }
}

function mib(bytes) {
  return Math.round((bytes / 1024 / 1024) * 100) / 100
}

/**
 * Screenshot the host through CDP (a locator screenshot would add page
 * listeners) and count non-background pixels in the decoded image.
 */
async function checkVisible(page, cdp, sample) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: 1280, height: 800, scale: 1 }
  })
  if (options.screenshots !== undefined && !sample.warmup) {
    await mkdir(options.screenshots, { recursive: true })
    await writeFile(
      path.join(
        options.screenshots,
        `${sample.library}-${sample.key.replaceAll('/', '-')}-${sample.index}.png`
      ),
      Buffer.from(data, 'base64')
    )
  }
  return page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data
    // Every page paints #f8fafc behind the graph host.
    const background = '248,250,252'
    let differing = 0
    const colours = new Set()
    for (let index = 0; index < pixels.length; index += 4) {
      const colour = `${pixels[index]},${pixels[index + 1]},${pixels[index + 2]}`
      if (colour !== background) differing++
      if (colours.size < 4096) colours.add(colour)
    }
    const total = pixels.length / 4
    return {
      nonblank: differing / total > 0.002,
      nonBackgroundRatio: Math.round((differing / total) * 10_000) / 10_000,
      distinctColours: colours.size
    }
  }, data)
}

async function environment(browser) {
  const page = await browser.newPage()
  const webgl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (gl === null) return { available: false }
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      available: true,
      vendor: info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : 'masked',
      renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'masked'
    }
  })
  await page.close()
  return {
    command: [
      'node benchmarks/adoption/run.mjs',
      ...process.argv.slice(2)
    ].join(' '),
    date: new Date().toISOString(),
    sourceRevision: git(['rev-parse', 'HEAD']),
    sourceDirty: git(['status', '--porcelain']).length > 0,
    distSha256: hashDirectory(distRoot),
    libraries: {
      sigma: packageVersion('sigma'),
      graphology: packageVersion('graphology'),
      cytoscape: packageVersion('cytoscape'),
      graphora: 'workspace packages/*/dist at sourceRevision'
    },
    browser: `Chromium ${browser.version()}`,
    browserArgs: options.browserArgs,
    headless: true,
    webgl,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    node: process.version,
    os: `${os.platform()} ${os.release()}`,
    architecture: os.arch(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    logicalCpus: os.cpus().length,
    totalMemoryGiB: Math.round(os.totalmem() / 1024 ** 3),
    protocol: {
      seed: options.seed,
      runs: options.runs,
      warmup: options.warmup,
      stressFrom: options.stressFrom,
      stressRuns: options.stressRuns,
      stressWarmup: 0,
      budgetMs: options.budgetMs,
      hardLimitMs: options.budgetMs + options.graceMs,
      abortRule:
        'A sample that exceeds the in-page budget or the hard limit ends its cell; larger sizes of the same library/layout/shape/density are skipped.',
      p95: 'Reported only with at least 20 measured samples.'
    }
  }
}

function* scenarios(options) {
  for (const layout of options.layouts)
    for (const shape of options.shapes)
      for (const density of options.densities)
        for (const nodes of options.nodes)
          yield { layout, shape, density, nodes }
}

function serve(directory) {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8'
  }
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      const pathname = decodeURIComponent(
        new URL(request.url, 'http://localhost').pathname
      )
      const file = path.join(directory, path.normalize(pathname))
      if (!file.startsWith(directory) || !isFile(file)) {
        response.writeHead(404).end()
        return
      }
      response.writeHead(200, {
        'content-type': types[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store'
      })
      createReadStream(file).pipe(response)
    })
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

function isFile(file) {
  try {
    return statSync(file).isFile()
  } catch {
    return false
  }
}

function hashDirectory(directory) {
  const hash = createHash('sha256')
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else {
        hash.update(path.relative(directory, full))
        hash.update(readFileSync(full))
      }
    }
  }
  walk(directory)
  return hash.digest('hex')
}

function packageVersion(name) {
  return JSON.parse(
    readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')
  ).version
}

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
}

function progressLine(record) {
  if (record.type === 'sample')
    return `${record.library} ${record.key} ${record.warmup ? 'warmup' : `#${record.index}`} ${record.status}${record.abortedPhase ? ` (${record.abortedPhase})` : ''}\n`
  if (record.type === 'hash-check')
    return `hash ${record.key} ${record.consistent ? 'consistent' : 'MISMATCH'}\n`
  return ''
}

function parseArguments(args) {
  args = args.filter((argument) => argument !== '--')
  const values = new Map()
  for (let index = 0; index < args.length; index += 2) {
    if (args[index] === '--check') {
      values.set('--check', 'true')
      index -= 1
      continue
    }
    values.set(args[index], args[index + 1])
  }
  const list = (name, fallback) =>
    (values.get(name) ?? fallback).split(',').filter(Boolean)
  const integer = (name, fallback) => {
    const value = Number(values.get(name) ?? fallback)
    if (!Number.isInteger(value) || value < 0)
      throw new Error(`${name} must be a nonnegative integer.`)
    return value
  }
  const libraries = list('--libraries', 'control,graphora,sigma,cytoscape')
  for (const library of libraries)
    if (!['control', 'graphora', 'sigma', 'cytoscape'].includes(library))
      throw new Error(`Unknown library ${library}.`)
  const layouts = list('--layout', 'preset')
  for (const layout of layouts)
    if (!['preset', 'worker'].includes(layout))
      throw new Error('--layout must be preset and/or worker.')
  const shapes = list('--shapes', 'clustered,dense-hubs')
  for (const shape of shapes)
    if (!['clustered', 'dense-hubs'].includes(shape))
      throw new Error('--shapes must be clustered and/or dense-hubs.')
  return {
    libraries,
    layouts,
    shapes,
    nodes: list('--nodes', '1000,5000,10000,50000').map(Number),
    densities: list('--density', '3').map(Number),
    runs: integer('--runs', 5),
    warmup: integer('--warmup', 1),
    stressFrom: integer('--stress-from', 10000),
    stressRuns: integer('--stress-runs', 3),
    seed: integer('--seed', 20260910),
    budgetMs: integer('--budget-ms', 120000),
    graceMs: integer('--grace-ms', 30000),
    out: values.get('--out'),
    screenshots: values.get('--screenshots'),
    check: values.has('--check'),
    executablePath: values.get('--chromium') ?? process.env.GRAPHORA_CHROMIUM,
    browserArgs: list('--browser-args', process.env.GRAPHORA_BROWSER_ARGS ?? '')
  }
}
