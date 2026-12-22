// Long-session soak: repeats graph lifecycles or one long session in Chromium
// and fails when Workers, DOM nodes, listeners or retained heap accumulate.
// Timings are recorded for context and never decide the result.
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'

import { chromium } from '@playwright/test'

import { evaluateSoak, MIN_SAMPLES } from './soak-analysis.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    mode: { type: 'string', default: 'lifecycle' },
    renderer: { type: 'string', default: 'canvas' },
    nodes: { type: 'string', default: '1000' },
    cycles: { type: 'string', default: '40' },
    minutes: { type: 'string' },
    warmup: { type: 'string', default: '20' },
    'max-heap-kib-per-cycle': { type: 'string', default: '32' },
    'inject-leak': { type: 'boolean', default: false },
    out: { type: 'string' },
    chromium: { type: 'string', default: process.env.GRAPHORA_CHROMIUM },
    'browser-args': {
      type: 'string',
      default: process.env.GRAPHORA_BROWSER_ARGS ?? ''
    }
  }
})
const oneOf = (name, allowed) => {
  if (!allowed.includes(values[name]))
    throw new Error(`--${name} must be ${allowed.join(' or ')}.`)
  return values[name]
}
const positive = (name) => {
  const value = Number(values[name])
  if (!Number.isFinite(value) || value <= 0)
    throw new Error(`--${name} must be positive.`)
  return value
}
const mode = oneOf('mode', ['lifecycle', 'session'])
const renderer = oneOf('renderer', ['canvas', 'webgl'])
const nodes = positive('nodes')
const warmup = positive('warmup')
const cycles = positive('cycles')
const maxHeapBytesPerCycle = positive('max-heap-kib-per-cycle') * 1024
// With --minutes the run lasts that long and --cycles is only the minimum.
const durationMs =
  values.minutes === undefined ? 0 : positive('minutes') * 60_000
if (cycles - warmup < MIN_SAMPLES)
  throw new Error(`Run at least ${MIN_SAMPLES} cycles after --warmup.`)

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  const file = path.join(root, 'dist', path.normalize(pathname))
  if (!/\.(?:html|js)$/.test(file) || !existsSync(file)) {
    response.writeHead(404).end()
    return
  }
  response.setHeader(
    'content-type',
    file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8'
  )
  createReadStream(file).pipe(response)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const report = {
  environment: {
    command: ['node benchmarks/adoption/soak.mjs', ...process.argv.slice(2)]
      .join(' ')
      .trim(),
    date: new Date().toISOString(),
    sourceRevision: git('rev-parse', 'HEAD'),
    sourceDirty: git('status', '--porcelain') !== '',
    node: process.version,
    os: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0]?.model ?? 'unknown',
    logicalCpus: os.cpus().length
  },
  options: { mode, renderer, nodes, warmup, maxHeapBytesPerCycle },
  samples: []
}
const browser = await chromium.launch({
  ...(values.chromium ? { executablePath: values.chromium } : {}),
  args: values['browser-args'].split(',').filter(Boolean)
})
try {
  report.environment.browser = `Chromium ${browser.version()}`
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const workers = { started: 0, closed: 0 }
  page.on('worker', (worker) => {
    workers.started++
    worker.on('close', () => workers.closed++)
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('HeapProfiler.enable')
  const measure = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage')
    const dom = await cdp.send('Memory.getDOMCounters')
    return {
      heapBytes: heap.usedSize,
      domNodes: dom.nodes,
      jsEventListeners: dom.jsEventListeners,
      workers: page.workers().length,
      hostChildren: await page.evaluate(
        () => globalThis.document.querySelector('#graph').childElementCount
      )
    }
  }

  const url = new URL(`http://127.0.0.1:${server.address().port}/soak.html`)
  url.searchParams.set('mode', mode)
  url.searchParams.set('renderer', renderer)
  url.searchParams.set('nodes', String(nodes))
  if (values['inject-leak']) url.searchParams.set('leak', '1')
  await page.goto(url.toString())
  report.baseline = await measure()

  const startedAt = Date.now()
  for (
    let cycle = 1;
    cycle <= cycles || Date.now() - startedAt < durationMs;
    cycle++
  ) {
    const cycleStartedAt = Date.now()
    await page.evaluate(() => globalThis.__SOAK__.cycle())
    const cycleMs = Date.now() - cycleStartedAt
    report.samples.push({ cycle, cycleMs, ...(await measure()) })
    if (errors.length > 0) throw new Error(errors.join('; '))
  }
  await page.evaluate(() => globalThis.__SOAK__.dispose())
  report.end = await measure()
  report.workerTotals = workers
  report.seconds = (Date.now() - startedAt) / 1000
  report.result = evaluateSoak({
    ...report.options,
    baseline: report.baseline,
    samples: report.samples,
    end: report.end
  })
} finally {
  await browser.close()
  server.close()
  if (values.out)
    await writeFile(values.out, `${JSON.stringify(report, null, 2)}\n`)
}
const { samples, ...summary } = report
process.stdout.write(
  `${JSON.stringify({ ...summary, cycles: samples.length, last: samples.at(-1) }, null, 2)}\n`
)
if (!report.result.passed) process.exitCode = 1
