// Measures first image, pan and zoom. Usage and method: README.md.
/* global window, AbortController, performance */
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'

import {
  browserDefaults,
  launch,
  parseOptions,
  root,
  serveDist
} from './browser.mjs'
import { countPresentedFrames } from './stats.mjs'

const options = parseOptions({
  ...browserDefaults,
  libraries:
    'blank,graphspotlight,react-flow,cytoscape,sigma,graphspotlight-webgl,cytoscape-webgl',
  nodes: '100,500,2000,10000',
  density: 3,
  runs: 5,
  warmup: 1,
  seconds: 3,
  dpr: 2,
  'budget-seconds': 120,
  out: 'results.jsonl',
  screenshots: '',
  trace: false
})
const DURATION = options.seconds * 1000
const libraries = options.libraries.split(',')
const out = path.resolve(options.out)
writeFileSync(out, '')
const emit = (record) => appendFileSync(out, `${JSON.stringify(record)}\n`)
if (options.screenshots) mkdirSync(options.screenshots, { recursive: true })

const server = await serveDist()
const browser = await launch(options)
let failures = 0
try {
  emit({ type: 'environment', ...(await environment()) })
  const aborted = new Map()
  for (const nodes of options.nodes.split(',').map(Number))
    for (let round = -options.warmup; round < options.runs; round++)
      // Rotating the order spreads heat and background load over everyone.
      for (const library of rotate(libraries, round + options.warmup)) {
        if (aborted.get(library) <= nodes) continue
        const sample = await measure(library, nodes, round)
        emit({ type: 'sample', library, nodes, round, ...sample })
        if (sample.status !== 'measured') {
          failures++
          // Too slow here means too slow for larger graphs. Errors do not.
          if (sample.status === 'aborted') aborted.set(library, nodes)
        }
        process.stderr.write(
          `${nodes} ${round < 0 ? 'warm-up' : `run ${round + 1}`} ${library}: ` +
            (sample.status === 'measured'
              ? `first ${sample.firstImageMs.toFixed(0)} ms, drag ${sample.drag.fps.toFixed(0)} fps, zoom ${sample.zoom.fps.toFixed(0)} fps\n`
              : `${sample.status} in ${sample.step}: ${sample.error}\n`)
        )
      }
} finally {
  await browser.close()
  server.close()
}
process.exitCode = failures > 0 ? 1 : 0

async function measure(library, nodes, round) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: options.dpr
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  let step = 'load'
  const work = async () => {
    const cdp = await context.newCDPSession(page)
    await page.goto(
      `${server.url}/${library}.html?nodes=${nodes}&density=${options.density}`
    )
    await page.bringToFront()
    await cdp.send('HeapProfiler.collectGarbage')
    await sleep(300)

    step = 'first image'
    await page.evaluate(() => window.comparison.start())
    for (;;) {
      const state = await page.evaluate(() => ({
        phase: window.comparison.phase,
        error: window.comparison.error
      }))
      if (state.phase === 'failed') throw new Error(state.error)
      if (state.phase === 'mounted') break
      await sleep(50)
    }
    const { edges, firstImageMs } = await page.evaluate(() => ({
      edges: window.comparison.edges,
      firstImageMs: window.comparison.firstImageMs
    }))
    await shot(page, library, nodes, round, 'first')
    await sleep(1500)
    await shot(page, library, nodes, round, 'settled')

    step = 'drag'
    const drag = await record(cdp, page, async () => {
      const mouse = (type, x, y) =>
        cdp.send('Input.dispatchMouseEvent', {
          type,
          x,
          y,
          button: 'left',
          buttons: type === 'mouseReleased' ? 0 : 1,
          clickCount: 1
        })
      // The corner is empty in every scene, so this pans and moves no node.
      await mouse('mousePressed', 10, 10)
      const sent = await everyFewMs((progress) => {
        const swing = Math.sin(Math.PI * 2 * progress) ** 2
        return mouse('mouseMoved', 10 + 400 * swing, 10 + 250 * swing)
      })
      if (options.screenshots) await shot(page, library, nodes, round, 'drag')
      await mouse('mouseReleased', 10, 10)
      return sent
    })
    await page.evaluate(() => window.comparison.resetCamera())
    await sleep(500)

    step = 'zoom'
    const zoom = await record(cdp, page, () =>
      page.evaluate((ms) => window.comparison.zoomPath(ms), DURATION)
    )
    await page.evaluate(() => window.comparison.resetCamera())
    await sleep(500)

    step = 'wheel'
    const wheel = await record(cdp, page, () =>
      everyFewMs((progress) =>
        cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x: 640,
          y: 400,
          deltaX: 0,
          deltaY: progress < 0.5 ? -20 : 20
        })
      )
    )
    if (library !== 'blank') {
      if (drag.travelPx < 50)
        throw new Error(`Drag moved the graph only ${drag.travelPx} px.`)
      if (wheel.maxZoom / wheel.minZoom < 1.1)
        throw new Error('The wheel did not zoom.')
    }
    if (errors.length > 0) throw new Error(errors.join('; '))
    return { status: 'measured', edges, firstImageMs, drag, zoom, wheel }
  }
  const limit = new AbortController()
  try {
    return await Promise.race([
      work(),
      sleep(options['budget-seconds'] * 1000, undefined, {
        signal: limit.signal
      }).then(() => ({
        status: 'aborted',
        step,
        error: `Over ${options['budget-seconds']} s`
      }))
    ])
  } catch (error) {
    return { status: 'failed', step, error: String(error.message ?? error) }
  } finally {
    limit.abort()
    await context.close().catch(() => {})
  }
}

/** Runs one gesture. Uses the page's stats unless the gesture returns some. */
async function record(cdp, page, gesture) {
  const events = []
  const collect = ({ value }) => events.push(...value)
  if (options.trace) {
    cdp.on('Tracing.dataCollected', collect)
    await cdp.send('Tracing.start', {
      transferMode: 'ReportEvents',
      traceConfig: {
        includedCategories: ['cc', 'benchmark'],
        excludedCategories: ['*']
      }
    })
  }
  await page.evaluate(() => window.comparison.beginFrames())
  const result = await gesture()
  const stats = await page.evaluate(() => window.comparison.endFrames())
  if (options.trace) {
    const done = new Promise((resolve) =>
      cdp.once('Tracing.tracingComplete', resolve)
    )
    await cdp.send('Tracing.end')
    await done
    cdp.off('Tracing.dataCollected', collect)
  }
  return {
    ...stats,
    ...result,
    ...(options.trace ? { trace: countPresentedFrames(events) } : {})
  }
}

/**
 * Sends one input about every 8 ms by the clock, whether or not the page keeps
 * up, then waits until the page has handled the last one.
 */
async function everyFewMs(send) {
  const startedAt = performance.now()
  const pending = []
  let inputs = 0
  for (;;) {
    const progress = (performance.now() - startedAt) / DURATION
    if (progress >= 1) break
    pending.push(send(progress))
    inputs++
    await sleep(8)
  }
  const lastAt = performance.now()
  await Promise.all(pending)
  return { inputs, catchUpMs: performance.now() - lastAt }
}

async function shot(page, library, nodes, round, name) {
  if (!options.screenshots || round !== 0) return
  await page.screenshot({
    path: path.join(options.screenshots, `${library}-${nodes}-${name}.png`),
    scale: 'device'
  })
}

function rotate(list, by) {
  const start = by % list.length
  return [...list.slice(start), ...list.slice(0, start)]
}

async function environment() {
  const page = await browser.newPage()
  const gpu = await page.evaluate(() => {
    const gl = window.document.createElement('canvas').getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null
  })
  await page.close()
  const lock = readFileSync(path.join(root, 'package-lock.json'))
  const { packages } = JSON.parse(lock)
  return {
    date: new Date().toISOString(),
    versions: Object.fromEntries(
      Object.keys(packages[''].dependencies).map((name) => [
        name,
        packages[`node_modules/${name}`].version
      ])
    ),
    lockSha256: createHash('sha256').update(lock).digest('hex'),
    browser: browser.version(),
    gpu,
    softwareRendering: /swiftshader|llvmpipe|software/i.test(gpu ?? ''),
    cpu: os.cpus()[0]?.model,
    cores: os.cpus().length,
    memoryGiB: Math.round(os.totalmem() / 1024 ** 3),
    os: `${os.platform()} ${os.release()} ${os.arch()}`,
    options
  }
}
