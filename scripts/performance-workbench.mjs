// Run the built layout and renderer comparison pages on the same fixtures.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { URL, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { chromium } from '@playwright/test'
import { preview } from 'vite'

const fixtures = ['grid', 'tree', 'dense-hubs']
const graphicsModes = {
  default: [],
  software: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  disabled: ['--disable-webgl']
}
const viewport = { width: 1280, height: 800 }
const paths = {
  layout: 'performance/layout-comparison/',
  renderer: 'performance/renderer-comparison/'
}
const timeout = 120_000

export async function runWorkbench({
  root = 'dist/examples',
  nodes = 144,
  seed = 20260910,
  iterations = 40,
  frames = 20,
  warmups = 1,
  runs = 3,
  graphics = 'default'
} = {}) {
  checkInteger('nodes', nodes, 4, 5000)
  checkInteger('seed', seed, 0, 0xffffffff)
  checkInteger('iterations', iterations, 1)
  checkInteger('frames', frames, 2)
  checkInteger('warmups', warmups, 0)
  checkInteger('runs', runs, 1)
  if (!Object.hasOwn(graphicsModes, graphics))
    throw new RangeError('graphics must be default, software or disabled.')

  const outDir = path.resolve(root)
  const builds = Object.fromEntries(
    await Promise.all(
      Object.entries(paths).map(async ([name, route]) => [
        name,
        await fingerprint(path.join(outDir, route))
      ])
    )
  )
  const server = await preview({
    configFile: false,
    logLevel: 'silent',
    appType: 'mpa',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 }
  })
  let browser
  try {
    const origin = `http://127.0.0.1:${server.httpServer.address().port}/`
    const launchArgs = graphicsModes[graphics]
    const executablePath = process.env.GRAPHORA_CHROMIUM
    browser = await chromium.launch({
      headless: true,
      args: launchArgs,
      ...(executablePath ? { executablePath } : {})
    })
    const scenarios = []
    for (const fixture of fixtures) {
      const measures = { layout: [], canvas: [], webgl: [] }
      let sharedFixture
      const query = {
        fixture,
        nodes,
        seed,
        iterations,
        frames,
        readback: 'off'
      }
      const getLayout = () =>
        measure(browser, origin, paths.layout, query, 'comparison-ready')
      const getRenderer = (renderer) =>
        measure(
          browser,
          origin,
          paths.renderer,
          { ...query, renderer },
          'workload-ready'
        )
      for (let index = 0; index < warmups + runs; index += 1) {
        const layout = await getLayout()
        const canvas = await getRenderer('canvas')
        const webgl = await getRenderer('webgl')
        validate({ layout, canvas, webgl }, query)
        if (sharedFixture) assert.deepEqual(layout.workbench, sharedFixture)
        sharedFixture = layout.workbench
        if (index < warmups) continue
        const { timings, ...webglLayout } = layout.gpu
        measures.layout.push({
          forceOptions: layout.forceOptions,
          observedWorkers: layout.observedWorkers,
          cpuMain: layout.cpuMain,
          cpuWorker: layout.cpuWorker,
          webgl:
            webglLayout.backend === 'webgl'
              ? { ...webglLayout, timings }
              : webglLayout,
          graphics: describeGraphics(layout.renderer, layout.gpu.backend)
        })
        for (const [name, result] of [
          ['canvas', canvas],
          ['webgl', webgl]
        ]) {
          measures[name].push({
            requested: name,
            actual: result.backend,
            fallbackReason: result.fallbackReason ?? null,
            backendChanges: result.workbench.rendererBackends,
            graphics: describeGraphics(
              result.gl?.renderer,
              result.backend,
              result.gl?.vendor
            ),
            devicePixelRatio: result.devicePixelRatio,
            draw: {
              pan: submission(result.pan),
              zoom: submission(result.zoom)
            },
            filter: result.workbench.filter,
            highlight: result.workbench.highlight
          })
        }
      }
      scenarios.push({ fixture: sharedFixture, ...measures })
    }
    return {
      schema: 'graphspotlight-performance-workbench/v1',
      environment: {
        headless: true,
        cpu: os.cpus()[0]?.model ?? 'unknown',
        logicalCpus: os.cpus().length,
        os: `${os.platform()} ${os.release()}`,
        arch: os.arch(),
        browser: browser.version(),
        browserSource: executablePath
          ? 'custom executable'
          : 'Playwright Chromium',
        node: process.version,
        graphicsRequest: graphics,
        launchArgs,
        viewport,
        devicePixelRatio: 1
      },
      builds,
      workload: {
        nodes,
        seed,
        iterations,
        frames,
        warmups,
        runs,
        features: [
          'sparse labels',
          'camera pan and zoom',
          'one node filter hiding cluster zero',
          'direct-neighbor highlight'
        ],
        rendererLayout:
          'same seeded CPU-main layout for both renderer requests',
        drawBoundary: 'time inside renderer.render(), without pixel readback',
        warmupScope:
          'full page run per fixture and request, discarded before samples'
      },
      scenarios
    }
  } finally {
    try {
      await browser?.close()
    } finally {
      await new Promise((resolve, reject) =>
        server.httpServer.close((error) => (error ? reject(error) : resolve()))
      )
    }
  }
}

function validate({ layout, canvas, webgl }, expected) {
  assert.deepEqual(canvas.workbench.fixture, layout.workbench)
  assert.deepEqual(webgl.workbench.fixture, layout.workbench)
  assert.equal(layout.workbench.shape, expected.fixture)
  assert.equal(layout.workbench.nodeCount, expected.nodes)
  assert.equal(layout.workbench.seed, expected.seed)
  assert.equal(layout.iterations, expected.iterations)
  assert.equal(layout.cpuMain.backend, 'cpu')
  assert.equal(layout.cpuWorker.backend, 'cpu')
  assert.ok(layout.observedWorkers > 0, 'The layout page started no Worker.')
  assert.ok(['cpu', 'webgl'].includes(layout.gpu.backend))
  if (layout.gpu.backend === 'cpu') assert.ok(layout.gpu.fallbackReason)
  for (const result of [layout.cpuMain, layout.cpuWorker, layout.gpu])
    assertTiming(result.runMs)

  for (const result of [canvas, webgl]) {
    assert.deepEqual(result.workbench.forceOptions, layout.forceOptions)
    assert.equal(result.readback, false)
    assert.ok(
      result.workbench.rendererBackends.every(
        ({ backend, fallbackReason }) =>
          backend === result.backend && fallbackReason === result.fallbackReason
      ),
      'Renderer changed backend during the workload.'
    )
    assert.equal(result.devicePixelRatio, 1)
    assert.ok(result.pan.frames > 0 && result.zoom.frames > 0)
    const { filter, highlight } = result.workbench
    assert.ok(filter.visibleNodes < expected.nodes && filter.visibleNodes > 0)
    assert.ok(filter.visibleEdges < layout.workbench.edgeCount)
    assert.ok(highlight.highlightedNodes > 1 && highlight.highlightedEdges > 0)
    assertTiming(filter.updateMs)
    assertTiming(highlight.deriveMs)
    for (const phase of [filter, highlight]) {
      assert.ok(
        phase.draw.length > 0,
        'Expected a renderer call after the action.'
      )
      for (const sample of phase.draw) assertTiming(sample.renderMs)
    }
  }
  for (const key of ['visibleNodes', 'visibleEdges'])
    assert.equal(canvas.workbench.filter[key], webgl.workbench.filter[key])
  for (const key of ['highlightedNodes', 'highlightedEdges'])
    assert.equal(
      canvas.workbench.highlight[key],
      webgl.workbench.highlight[key]
    )
  assert.equal(canvas.backend, 'canvas')
  assert.ok(['canvas', 'webgl'].includes(webgl.backend))
  if (webgl.backend === 'canvas') assert.ok(webgl.fallbackReason)
}

async function measure(browser, origin, route, query, ready) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  const errors = []
  let observedWorkers = 0
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('worker', () => {
    observedWorkers += 1
  })
  try {
    const url = new URL(route, origin)
    for (const [key, value] of Object.entries(query))
      url.searchParams.set(key, String(value))
    const response = await page.goto(url.href, {
      waitUntil: 'domcontentloaded',
      timeout
    })
    assert.ok(response?.ok(), `Could not load ${url.pathname}.`)
    await page
      .locator('#graph[data-ready="true"], #graph[data-error="true"]')
      .waitFor({ timeout })
    if ((await page.locator('#graph[data-error="true"]').count()) === 0) {
      await page.locator('#run').click({ timeout })
      await page
        .locator(`#graph[data-${ready}="true"], #graph[data-error="true"]`)
        .waitFor({ timeout })
    }
    const status = await page.locator('#status').textContent()
    assert.equal(
      await page.locator('#graph[data-error="true"]').count(),
      0,
      status
    )
    assert.deepEqual(errors, [], status)
    return {
      ...JSON.parse(await page.locator('#result').textContent()),
      observedWorkers
    }
  } finally {
    await page.close()
  }
}

function submission(summary) {
  return {
    samples: summary.frames,
    renderMedianMs: summary.renderMedianMs,
    renderP95Ms: summary.renderP95Ms
  }
}

function describeGraphics(renderer, backend, vendor) {
  return {
    renderer: renderer ?? null,
    vendor: vendor ?? null,
    implementation:
      backend !== 'webgl'
        ? 'webgl-not-used'
        : /swiftshader|llvmpipe|softpipe|software raster|basic render driver/i.test(
              renderer ?? ''
            )
          ? 'reported-software'
          : renderer
            ? 'reported-renderer-unverified'
            : 'unreported'
  }
}

function assertTiming(value) {
  assert.ok(Number.isFinite(value) && value >= 0, `Invalid duration: ${value}`)
}

function checkInteger(name, value, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new RangeError(
      `${name} must be an integer from ${minimum} to ${maximum}.`
    )
}

async function fingerprint(directory) {
  const hash = createHash('sha256')
  const files = (
    await readdir(directory, { recursive: true, withFileTypes: true })
  )
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(directory, path.join(entry.parentPath, entry.name))
    )
    .sort()
  assert.ok(
    files.includes('index.html'),
    `No built comparison in ${directory}.`
  )
  for (const file of files) {
    hash.update(file.split(path.sep).join('/'))
    hash.update('\0')
    hash.update(
      createHash('sha256')
        .update(await readFile(path.join(directory, file)))
        .digest()
    )
  }
  return { files: files.length, sha256: hash.digest('hex') }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { values } = parseArgs({
    options: {
      root: { type: 'string' },
      nodes: { type: 'string' },
      seed: { type: 'string' },
      iterations: { type: 'string' },
      frames: { type: 'string' },
      warmups: { type: 'string' },
      runs: { type: 'string' },
      graphics: { type: 'string' }
    }
  })
  for (const name of [
    'nodes',
    'seed',
    'iterations',
    'frames',
    'warmups',
    'runs'
  ])
    if (values[name] !== undefined) values[name] = Number(values[name])
  process.stdout.write(
    `${JSON.stringify(await runWorkbench(values), null, 2)}\n`
  )
}
