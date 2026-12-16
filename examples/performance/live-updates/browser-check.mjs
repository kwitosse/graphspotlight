/* global console, document, performance, window */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

import { chromium } from '@playwright/test'
import { preview } from 'vite'

const root = path.resolve('dist/live-updates-browser')
const reportFile = path.resolve(
  process.argv[2] ?? 'dist/live-updates-browser-report.json'
)
const viewport = { width: 1280, height: 800 }
const checks = []
const simulateTailStall =
  process.env.GRAPHSPOTLIGHT_LIVE_TEST_TAIL_STALL === '1'
const report = {
  date: new Date().toISOString(),
  scenario: simulateTailStall ? 'tail-stall' : 'normal',
  device: {
    platform: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    model: os.cpus()[0]?.model,
    logicalCpuCount: os.cpus().length,
    availableParallelism: os.availableParallelism(),
    memoryBytes: os.totalmem(),
    headless: true
  },
  checks
}

function check(label, passed) {
  checks.push({ label, passed: Boolean(passed) })
}
function percentiles(values) {
  const ordered = [...values].sort((a, b) => a - b)
  const percentile = (p) =>
    ordered.length ? ordered[Math.ceil(ordered.length * p) - 1] : null
  return { n: ordered.length, p50: percentile(0.5), p95: percentile(0.95) }
}
function summarize(samples) {
  return Object.fromEntries(
    ['batch', 'snapshot', 'pointer', 'keyboard'].map((kind) => {
      const own = samples.filter((sample) => sample.kind === kind)
      if (kind === 'keyboard' && own.length === 1) {
        const { renderAfterMs, nextRafMs } = own[0]
        return [kind, { n: 1, renderAfterMs, nextRafMs }]
      }
      return [
        kind,
        {
          renderAfterMs: percentiles(own.map((sample) => sample.renderAfterMs)),
          nextRafMs: percentiles(
            own.flatMap((sample) =>
              sample.nextRafMs === null ? [] : [sample.nextRafMs]
            )
          )
        }
      ]
    })
  )
}
function normalizedGraph(graph, pinnedPosition) {
  const byId = (a, b) => String(a.id).localeCompare(String(b.id))
  return {
    nodes: graph.nodes
      .map(({ id, data, label, position, attributes }) => ({
        id,
        data,
        label,
        position: id === 4 && pinnedPosition ? pinnedPosition : position,
        attributes: attributes ?? {}
      }))
      .sort(byId),
    edges: graph.edges
      .map(({ id, source, target, directed, data, label, attributes }) => ({
        id,
        source,
        target,
        directed: directed ?? true,
        data,
        label,
        attributes: attributes ?? {}
      }))
      .sort(byId)
  }
}
function matches(graph, reference, pinnedPosition) {
  try {
    assert.deepEqual(
      normalizedGraph(graph),
      normalizedGraph(reference, pinnedPosition)
    )
    return true
  } catch (error) {
    if (error instanceof assert.AssertionError) return false
    throw error
  }
}

let server
let browser
let page
try {
  const build = createHash('sha256')
  for (const file of (
    await readdir(root, { recursive: true, withFileTypes: true })
  )
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name))
    )
    .sort()) {
    const digest = createHash('sha256')
      .update(await readFile(path.join(root, file)))
      .digest('hex')
    build.update(JSON.stringify([file, digest]))
  }
  report.builtArtifactSha256 = build.digest('hex')
  server = await preview({
    configFile: false,
    logLevel: 'silent',
    appType: 'mpa',
    build: { outDir: root },
    preview: { host: '127.0.0.1', port: 0 }
  })
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.GRAPHORA_CHROMIUM || undefined,
    args: ['--disable-webgl']
  })
  report.chromium = browser.version()
  page = await browser.newPage({
    viewport,
    screen: viewport,
    deviceScaleFactor: 1
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const read = () => page.evaluate(() => window.liveUpdates.diagnostics())
  const scene = async () => (await read()).scene
  const point = (id) =>
    page.evaluate((id) => window.liveUpdates.screenPoint(id), id)
  const waitFor = (predicate, arg) =>
    page.waitForFunction(predicate, arg, { timeout: 6000 })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`)
  const start = page.getByRole('button', { name: 'Start live feed' })
  await start.waitFor()
  await waitFor(() => window.liveUpdates.diagnostics().initialReady)
  const initial = await read()
  const initialGraph = await page.evaluate(() =>
    window.liveUpdates.sourceGraph()
  )
  const initialPixel = await page.evaluate(() => {
    const canvas = document.querySelector('#graph canvas')
    const rect = canvas.getBoundingClientRect()
    const point = window.liveUpdates.screenPoint(9)
    return Array.from(
      canvas
        .getContext('2d')
        .getImageData(
          Math.floor(((point.x - rect.left) * canvas.width) / rect.width),
          Math.floor(((point.y - rect.top) * canvas.height) / rect.height),
          1,
          1
        ).data
    )
  })
  check(
    'mounted Canvas draws a station pixel',
    initialPixel[3] === 255 &&
      initialPixel[2] > initialPixel[0] &&
      initialPixel[0] < 160
  )

  const filter = page.getByRole('button', { name: 'Hide station 8' })
  await filter.click()
  let current = await scene()
  check(
    'filter hides only the presentation member and leaves the group open',
    !current.visibleNodeKeys.includes('8') &&
      current.group.collapsed === false &&
      !current.group.visible.includes('8') &&
      current.sourceVersion === initial.scene.sourceVersion
  )
  await filter.click()
  const group = page.getByRole('button', { name: 'Station group' })
  await group.click()
  current = await scene()
  check(
    'collapse changes the grouped presentation while source stays intact',
    current.group.collapsed &&
      !current.visibleNodeKeys.includes('9') &&
      current.sourceVersion === initial.scene.sourceVersion
  )
  await group.click()
  current = await scene()
  check(
    'expanding restores the group members with filter off',
    current.group.collapsed === false &&
      current.group.visible.includes('8') &&
      current.sourceVersion === initial.scene.sourceVersion
  )

  const anchor = await point(4)
  await page.mouse.move(anchor.x, anchor.y)
  await page.mouse.down()
  await page.mouse.move(anchor.x + 18, anchor.y + 18, { steps: 5 })
  await page.mouse.up()
  check(
    'real pointer drag changes the retained source position',
    JSON.stringify((await scene()).pinnedPosition) !==
      JSON.stringify(initial.scene.pinnedPosition)
  )
  const zoomOrigin = await point(11)
  await page.mouse.move(zoomOrigin.x, zoomOrigin.y)
  await page.mouse.wheel(0, -40)
  await waitFor(
    (zoom) => window.liveUpdates.diagnostics().scene.viewport.zoom !== zoom,
    initial.scene.viewport.zoom
  )
  const inspectionStation = await point(initial.profile.stationCount)
  await page.mouse.click(inspectionStation.x, inspectionStation.y)
  await waitFor(
    (id) =>
      window.liveUpdates.diagnostics().scene.selection.includes(String(id)),
    initial.profile.stationCount
  )
  await waitFor(() =>
    window.liveUpdates.diagnostics().scene.panel.includes('Inspection station')
  )
  check(
    'Canvas selection opens the inspection panel',
    /Inspection station/.test((await scene()).panel)
  )

  const targets = { 9: await point(9), 10: await point(10) }
  await start.click()
  await waitFor(() => window.liveUpdates.diagnostics().latestTick >= 0)
  await page.keyboard.press('Tab')
  check(
    'Tab from Start reaches the named inspection control',
    await page.evaluate(() => document.activeElement.id === 'inspect')
  )
  await page.keyboard.press('Enter')
  await waitFor(() =>
    window.liveUpdates
      .diagnostics()
      .timing.some((sample) => sample.kind === 'keyboard')
  )
  check(
    'Enter focuses the station and updates visible keyboard context',
    (await page.locator('#keyboard-context').textContent()) ===
      'Station 9 focused on the graph.'
  )

  // Restore focus to the selected station so the retirement checks both.
  await page.mouse.click(inspectionStation.x, inspectionStation.y)
  await waitFor(
    (watchId) =>
      window.liveUpdates.diagnostics().scene.focusedNodeId === watchId,
    initial.profile.stationCount
  )

  const hoverTicks = [
    1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 15, 16, 18, 20, 22, 23, 24, 26, 27
  ]
  for (const [index, tick] of hoverTicks.entries()) {
    if (simulateTailStall && tick > 23) break
    await waitFor(
      (target) => window.liveUpdates.diagnostics().latestTick >= target,
      tick
    )
    const id = index % 2 === 0 ? 9 : 10
    await page.mouse.move(targets[id].x, targets[id].y)
    // Wait for a matching observed state, leaving the renderer free to coalesce
    // other activity scheduled for the same frame.
    await waitFor(
      (target) =>
        window.liveUpdates
          .diagnostics()
          .timing.some(
            (sample) =>
              sample.kind === 'pointer' &&
              sample.id === target.id &&
              sample.tick >= target.tick
          ),
      { id, tick }
    )
  }
  if (simulateTailStall) {
    // Stall the display thread while the real Worker continues to emit ticks.
    await page.evaluate(() => {
      const until = performance.now() + 600
      while (performance.now() < until) {
        /* intentional scheduler stall */
      }
    })
  }
  await waitFor(() => window.liveUpdates.diagnostics().settled)
  const result = await read()
  const actualGraph = await page.evaluate(() =>
    window.liveUpdates.sourceGraph()
  )
  report.browserEvidence = result
  report.initialGraphSize = {
    nodes: initialGraph.nodes.length,
    edges: initialGraph.edges.length
  }
  report.finalGraphSize = {
    nodes: actualGraph.nodes.length,
    edges: actualGraph.edges.length
  }
  report.initialStationPixel = initialPixel
  const head = result.sourceTicks[0]
  const tail = result.sourceTicks.at(-1)
  const observedTickMs =
    (tail.producedAtMs - head.producedAtMs) / (tail.tick - head.tick)
  report.rates = {
    nominalNormalMeasurementsPerSecond:
      (result.profile.normalSamples * 1000) / result.profile.tickMs,
    nominalBurstMeasurementsPerSecond:
      (result.profile.spikeSamples * 1000) / result.profile.tickMs,
    producedTicks: result.complete.producedTicks,
    observedTickMs,
    actualSourceEventsPerSecond:
      (result.complete.finalCursor * 1000) /
      (observedTickMs * result.complete.producedTicks),
    sourceEvents: result.complete.finalCursor,
    deliveredEvents: result.sourceTicks.reduce(
      (sum, tick) => sum + tick.delivered,
      0
    ),
    transportSkippedTicks: result.complete.transportSkips
  }
  report.timing = summarize(result.timing)
  report.pageErrors = errors

  check(
    'final topology and payloads equal the independent ordered reference',
    matches(
      actualGraph,
      result.complete.reference,
      result.invariantStart.pinnedPosition
    )
  )
  check(
    'final source cursor and drawn version agree',
    result.status.appliedThrough === result.complete.finalCursor &&
      result.scene.drawnSourceVersion === result.status.sdkVersion
  )
  check(
    'visible backpressure stays at or below the configured capacity',
    result.status.maxBacklog === result.profile.capacity &&
      result.status.overflows > 0
  )
  check(
    'intentional gap triggers an independently completed snapshot recovery',
    result.status.gaps >= 1 &&
      result.recoveries.some(
        ({ tick, reason, durationMs, renderedCurrentMs }) =>
          tick === result.profile.gapTick &&
          reason === 'gap' &&
          durationMs !== null &&
          renderedCurrentMs !== null
      )
  )
  check(
    'three separate burst episodes recover',
    [6, 14, 22].every((burst) =>
      result.recoveries.some(
        ({ tick, reason, durationMs, renderedCurrentMs }) =>
          tick === burst &&
          reason === 'overflow' &&
          durationMs !== null &&
          renderedCurrentMs !== null
      )
    )
  )
  check(
    'camera, pinned position, selection, panel and open group survive compatible batches and snapshots',
    !result.invariantViolations.length &&
      result.compatibilityFrames > 5 &&
      result.compatibilitySnapshotFrames >= 4
  )
  check(
    'permanent node retirement removes its link and clears selection, focus and details',
    result.retired?.incidentLinkGone &&
      result.retired.panel === 'Select a station on the graph.' &&
      !result.retired.selectedNodeIds.some(
        (id) => String(id) === String(result.profile.stationCount)
      ) &&
      result.retired.focusedNodeId === null
  )
  if (simulateTailStall)
    check(
      'a lost final transport tail triggers a bounded full reconciliation',
      result.complete.transportSkips > 0 && result.finalCursorResync
    )
  check(
    'actual input and exact-version update renders provide timing samples',
    report.timing.pointer.renderAfterMs.n >= 8 &&
      result.timing.some(({ kind }) => kind === 'keyboard') &&
      report.timing.batch.renderAfterMs.n > 5 &&
      report.timing.snapshot.renderAfterMs.n >= 4 &&
      result.timing.every(
        (item) =>
          item.renderAfterMs >= 0 &&
          item.nextRafMs !== null &&
          item.nextRafMs >= item.renderAfterMs
      )
  )
  check(
    'no reported SDK, Worker, page or apply failures',
    !result.errorEvents.length &&
      !errors.length &&
      result.batchFailures === 0 &&
      result.status.batchFailure === null
  )
} catch (error) {
  report.failure = error instanceof Error ? error.message : String(error)
  if (page && !report.browserEvidence) {
    report.browserEvidence = await page
      .evaluate(() => window.liveUpdates?.diagnostics())
      .catch(() => undefined)
  }
} finally {
  await browser?.close()
  await server?.close()
  report.passed =
    !report.failure &&
    checks.length > 0 &&
    checks.every((check) => check.passed)
  await mkdir(path.dirname(reportFile), { recursive: true })
  await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n')
  console.log(
    JSON.stringify(
      {
        passed: report.passed,
        checks,
        timing: report.timing,
        failure: report.failure
      },
      null,
      2
    )
  )
  if (!report.passed) process.exitCode = 1
}
