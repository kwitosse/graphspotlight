import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import os from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { URL, URLSearchParams } from 'node:url'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const [baseline, candidate, count = '7', ...requested] = process.argv.slice(2)
const pairCount = Number(count)
const fixtures = {
  small: { nodes: 400, density: 1.8, shape: 'clustered' },
  medium: { nodes: 3000, density: 3, shape: 'clustered' },
  dense: { nodes: 8000, density: 6, shape: 'dense-hubs' }
}
const profiles = Object.entries(fixtures).flatMap(([size, fixture]) =>
  ['canvas', 'webgl'].map((renderer) => ({
    name: `${size}/${renderer}`,
    fixture: { ...fixture, renderer }
  }))
)
if (
  !baseline ||
  !candidate ||
  !Number.isSafeInteger(pairCount) ||
  pairCount < 1 ||
  requested.some((name) => !profiles.some((profile) => profile.name === name))
)
  throw new Error(
    'Usage: node scripts/performance-interactive-comparison.mjs <baseline examples> <candidate examples> [pairs=7] [small/canvas|small/webgl|medium/canvas|medium/webgl|dense/canvas|dense/webgl ...]'
  )

const viewport = { width: 1280, height: 800 }
const deviceScaleFactor = 1
const workload = { frames: 40, seed: 20260910, readback: 'off' }
const warmupRuns = 1
const channel = process.env.GRAPHORA_CHROME_CHANNEL ?? 'chrome'
const launchArgs =
  os.platform() === 'darwin'
    ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal']
    : []
const pagePath = '/performance/renderer-comparison/'
const limit = 120_000
const write = (row) => process.stdout.write(`${JSON.stringify(row)}\n`)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const servers = []
let browser

try {
  const builds = []
  for (const dir of [baseline, candidate]) {
    const root = resolve(dir)
    const files = await fingerprint(join(root, pagePath))
    const server = await preview({
      configFile: false,
      logLevel: 'silent',
      appType: 'mpa',
      build: { outDir: root },
      preview: {
        host: '127.0.0.1',
        port: 0,
        headers: { 'Cache-Control': 'no-store' }
      }
    })
    servers.push(server)
    builds.push({
      root,
      files,
      address: `http://127.0.0.1:${server.httpServer.address().port}`
    })
  }
  browser = await chromium.launch({
    channel,
    headless: true,
    args: launchArgs
  })
  write({
    type: 'environment',
    startedAt: new Date().toISOString(),
    load: os.loadavg(),
    browser: browser.version(),
    channel,
    launchArgs,
    node: process.version,
    os: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0]?.model,
    logicalCpus: os.cpus().length,
    viewport,
    deviceScaleFactor,
    pairCount,
    warmupRuns,
    workload,
    builds
  })
  for (const { name, fixture } of profiles) {
    if (requested.length > 0 && !requested.includes(name)) continue
    const measurements = []
    for (let pair = 0; pair < pairCount; pair++) {
      const order = pair % 2 === 0 ? [0, 1] : [1, 0]
      const samples = []
      for (const side of order) {
        const sample = await measure(builds[side].address, fixture)
        samples[side] = sample
        write({ type: 'sample', name, pair, side, order, ...sample })
      }
      assert.deepEqual(samples[0].semantics, samples[1].semantics, name)
      measurements.push(samples.map(({ metrics }) => metrics))
    }
    const metrics = Object.fromEntries(
      Object.keys(measurements[0][0]).map((key) => {
        const before = measurements.map(([a]) => a[key])
        const after = measurements.map(([, b]) => b[key])
        const deltas = before.map((value, i) => value - after[i])
        return [
          key,
          {
            baseline: spread(before),
            candidate: spread(after),
            pairedGain: spread(deltas),
            positivePairs: deltas.filter((delta) => delta > 0).length,
            medianGainPercent: median(
              deltas.map((delta, i) =>
                before[i] === 0 ? 0 : (100 * delta) / before[i]
              )
            )
          }
        ]
      })
    )
    write({ type: 'summary', name, metrics })
  }
} catch (error) {
  write({ type: 'failure', error: String(error), load: os.loadavg() })
  throw error
} finally {
  await browser?.close()
  await Promise.all(servers.map((server) => server.close()))
}

async function fingerprint(directory) {
  const files = {}
  for (const file of (await readdir(directory, { recursive: true })).sort()) {
    if (!/\.(?:js|html|css|wasm)$/.test(file)) continue
    files[file] = digest(await readFile(join(directory, file)))
  }
  assert.ok(files['index.html'], `Missing renderer example in ${directory}`)
  return files
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const center = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[center]
    : (sorted[center - 1] + sorted[center]) / 2
}

function spread(values) {
  const middle = median(values)
  return {
    median: middle,
    min: Math.min(...values),
    max: Math.max(...values),
    mad: median(values.map((value) => Math.abs(value - middle)))
  }
}

async function measure(address, fixture) {
  const startedAt = new Date().toISOString()
  const loadBefore = os.loadavg()
  const page = await browser.newPage({ viewport, deviceScaleFactor })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const graph = page.locator('#graph')
  const button = page.getByRole('button', { name: 'Run render workload' })
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    return {
      ...(await cdp.send('Runtime.getHeapUsage')),
      ...(await cdp.send('Memory.getDOMCounters'))
    }
  }
  let phase = 'startup'
  try {
    const url = new URL(pagePath, address)
    url.search = new URLSearchParams({ ...fixture, ...workload })
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: limit })
    await page.locator('#graph[data-ready="true"]').waitFor({ timeout: limit })
    await page.evaluate(() => {
      const { engine } = globalThis.__graphoraRendererComparison
      globalThis.document.querySelector('#run').addEventListener(
        'click',
        (event) => {
          const off = engine.onLifecycle('render:after', () => {
            off()
            globalThis.__firstInput = {
              trusted: event.isTrusted,
              renderMs: globalThis.performance.now() - event.timeStamp
            }
          })
        },
        { capture: true, once: true }
      )
    })
    for (let run = 0; run <= warmupRuns; run++) {
      phase = run < warmupRuns ? 'warmup' : 'measurement'
      await button.click({ timeout: limit })
      await page
        .locator('#graph[data-workload-ready="true"]')
        .waitFor({ timeout: limit })
    }
    const timings = await page.evaluate(() => {
      const { engine } = globalThis.__graphoraRendererComparison
      return {
        firstInput: globalThis.__firstInput,
        render: globalThis.__GRAPHORA_RENDERER_COMPARISON__,
        frames: globalThis.__GRAPHORA_RENDERER_FRAME_SAMPLES__,
        fittedViewport: engine.getViewport()
      }
    })
    assert.equal(
      timings.firstInput?.trusted,
      true,
      'Missing trusted first input'
    )
    assert.equal(
      timings.render.backend,
      fixture.renderer,
      'Unexpected renderer backend'
    )
    assert.equal(timings.render.readback, false)
    assert.equal(timings.render.devicePixelRatio, deviceScaleFactor)
    if (fixture.renderer === 'webgl') assert.ok(timings.render.panReusedBuffers)
    for (const [name, frames] of [
      ['pan', workload.frames],
      ['zoom', workload.frames / 2]
    ]) {
      assert.equal(timings.frames[name].intervals.length, frames - 1, name)
      assert.ok(timings.frames[name].samples.length > 0, name)
    }
    phase = 'fidelity and lifecycle'
    const mounted = await heap()
    const hit = await page.evaluate(() => {
      const { engine } = globalThis.__graphoraRendererComparison
      const viewport = engine.getViewport()
      const node = engine.snapshot().nodes[0]
      const point = {
        x:
          (node.position.x - viewport.center.x) * viewport.zoom +
          viewport.width / 2,
        y:
          (node.position.y - viewport.center.y) * viewport.zoom +
          viewport.height / 2
      }
      const started = globalThis.performance.now()
      const pick = engine.pick(point)
      const pickMs = globalThis.performance.now() - started
      const miss = engine.pick({ x: -10000, y: -10000 })
      return {
        expected: node.id,
        picked: pick?.nodeId,
        miss: miss?.type,
        pickMs
      }
    })
    assert.equal(
      hit.picked,
      hit.expected,
      'Node center stopped picking its node'
    )
    assert.equal(
      hit.miss ?? 'canvas',
      'canvas',
      'An offscreen miss picked a graph item'
    )
    const pixels = []
    for (const phase of ['pan', 'zoom']) {
      await page.evaluate(async (phase) => {
        const { engine } = globalThis.__graphoraRendererComparison
        const view = engine.getViewport()
        engine.setViewport(
          phase === 'pan'
            ? {
                center: {
                  x: view.center.x + 24 / view.zoom,
                  y: view.center.y - 16 / view.zoom
                }
              }
            : { zoom: view.zoom * 1.14 }
        )
        await new Promise((resolve) => globalThis.setTimeout(resolve, 160))
        await new Promise((resolve) =>
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(resolve)
          )
        )
      }, phase)
      pixels.push(digest(await graph.screenshot({ timeout: limit })))
    }
    const dispose = await page.evaluate(() => {
      const data = globalThis.__graphoraRendererComparison
      const started = globalThis.performance.now()
      data.engine.destroy()
      const duration = globalThis.performance.now() - started
      delete globalThis.__graphoraRendererComparison
      return {
        duration,
        children: globalThis.document.querySelector('#graph').childElementCount
      }
    })
    assert.equal(dispose.children, 0)
    const disposed = await heap()
    assert.deepEqual(errors, [], 'Browser errors')
    const { pan, zoom, readyMs, firstRenderMs, layoutComputationMs } =
      timings.render
    return {
      startedAt,
      finishedAt: new Date().toISOString(),
      loadBefore,
      loadAfter: os.loadavg(),
      semantics: {
        fixture: timings.render.fixture,
        backend: timings.render.backend,
        gl: timings.render.gl,
        viewport: timings.fittedViewport,
        hit: hit.picked,
        panSamples: timings.frames.pan.samples.length,
        zoomSamples: timings.frames.zoom.samples.length,
        pixels
      },
      metrics: {
        readyMs,
        firstRenderMs,
        layoutComputationMs,
        firstInputMs: timings.firstInput.renderMs,
        pickMs: hit.pickMs,
        panFrameP50Ms: pan.frameIntervalMedianMs,
        panFrameP95Ms: pan.frameIntervalP95Ms,
        zoomFrameP50Ms: zoom.frameIntervalMedianMs,
        zoomFrameP95Ms: zoom.frameIntervalP95Ms,
        panCpuP95Ms: pan.renderP95Ms,
        zoomCpuP95Ms: zoom.renderP95Ms,
        mountedHeapBytes: mounted.usedSize,
        disposedHeapBytes: disposed.usedSize,
        disposeMs: dispose.duration
      },
      timings,
      mounted,
      disposed
    }
  } catch (error) {
    const details = errors.length
      ? ` Browser errors: ${errors.join(' | ')}`
      : ''
    throw new Error(
      `${fixture.renderer} ${fixture.nodes}: ${phase}: ${error}.${details}`,
      {
        cause: error
      }
    )
  } finally {
    await page.close()
  }
}
