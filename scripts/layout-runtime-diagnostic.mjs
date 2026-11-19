/* global window */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

const library = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(library, 'scripts/layout-runtime-fixture')
const dist = await mkdtemp(path.join(os.tmpdir(), 'graphora-layout-runtime-'))
const samples = Number(process.env.GRAPHORA_LAYOUT_SAMPLES ?? 1)
const instrument = process.env.GRAPHORA_LAYOUT_INSTRUMENT !== '0'
const lifecycle = process.env.GRAPHORA_LAYOUT_CANCELLATION === '1'
const sizePayload = process.env.GRAPHORA_LAYOUT_SIZE_PAYLOAD === '1'
assert.ok(Number.isInteger(samples) && samples >= 1 && samples <= 30)
assert.ok((!sizePayload && !lifecycle) || instrument)
const available = ['force', 'worker', 'incremental']
const modes = process.env.GRAPHORA_LAYOUT_MODES?.split(',') ?? available
assert.ok(modes.length > 0 && modes.every((mode) => available.includes(mode)))
const initialMovable = process.env.GRAPHORA_LAYOUT_INITIAL_MOVABLE === '1'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const scenarios = ['first', 'repeat', 'small-change']

// A diagnostic-only Vite worker build. No messages other than the production
// reply cross the protocol, and normal elapsed samples use the original module.
function observeWorkerEntry() {
  return {
    name: 'graphora-layout-runtime-worker-phases',
    transform(source, id) {
      if (!id.endsWith('/layouts/dist/force-worker.js')) return
      assert.ok(source.includes('const workerScope = self;'))
      return source.replace(
        'const workerScope = self;',
        `const workerScope = self;
        const now = () => performance.timeOrigin + performance.now();
        const readyAt = now();
        let enteredAt;
        workerScope.addEventListener('message', ({ data }) => {
          enteredAt = now();
          if (data.diagnosticCancel) {
            const channel = new BroadcastChannel('graphora-layout-probe');
            channel.postMessage(enteredAt);
            channel.close();
          }
        });
        const originalPost = workerScope.postMessage.bind(workerScope);
        workerScope.postMessage = (message) => {
          originalPost({ ...message, diagnostic: { readyAt, enteredAt, replyAt: now() } });
        };`
      )
    }
  }
}

function observeIncrementalTicks() {
  return {
    name: 'graphora-layout-runtime-incremental-ticks',
    transform(source, id) {
      if (!id.endsWith('/layouts/dist/incremental.js')) return
      assert.ok(source.includes('simulation.tick();'))
      return source.replace(
        'simulation.tick();',
        `const tickStart = performance.now();
        simulation.tick();
        globalThis.__graphoraRecordLayoutTick?.(performance.now() - tickStart);`
      )
    }
  }
}

let server, browser
try {
  await build({
    root: fixture,
    configFile: path.join(library, 'examples/vanilla/vite.config.ts'),
    base: '/',
    plugins: instrument ? [observeIncrementalTicks()] : [],
    worker: { plugins: () => (instrument ? [observeWorkerEntry()] : []) },
    build: { outDir: dist, emptyOutDir: true }
  })
  server = await preview({
    root: fixture,
    configFile: false,
    build: { outDir: dist },
    preview: { host: '127.0.0.1', port: 0 }
  })
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({
    executablePath: process.env.GRAPHORA_CHROMIUM,
    headless: true
  })
  const artifacts = Object.fromEntries(
    await Promise.all(
      (await readdir(path.join(dist, 'assets'))).sort().map(async (name) => {
        return [name, hash(await readFile(path.join(dist, 'assets', name)))]
      })
    )
  )
  process.stdout.write(
    JSON.stringify({
      type: 'conditions',
      revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: library })
        .toString()
        .trim(),
      node: process.version,
      browser: browser.version(),
      os: os.release(),
      samples,
      instrument,
      sizePayload,
      modes,
      initialMovable,
      artifacts
    }) + '\n'
  )
  for (let repeat = 0; repeat < samples; repeat++) {
    for (const mode of modes) {
      const context = await browser.newContext({
        viewport: { width: 1024, height: 768 },
        deviceScaleFactor: 1
      })
      try {
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message))
        await page.goto(origin)
        await page.evaluate(
          ([kind, phases, payload, movable]) =>
            window.createLayoutCase(kind, phases, payload, movable),
          [mode, instrument, sizePayload, initialMovable]
        )
        const button = await page.locator('#input').boundingBox()
        assert.ok(button)
        const cdp = await context.newCDPSession(page)
        for (const scenario of scenarios) {
          const beforeHeap = await cdp.send('Runtime.getHeapUsage')
          const work = page.evaluate(
            (name) => window.runLayoutSample(name),
            scenario
          )
          const input = page.mouse.click(
            button.x + button.width / 2,
            button.y + button.height / 2
          )
          const [report] = await Promise.all([work, input])
          const inputs = await page.evaluate(() => window.takeInputSamples())
          assert.equal(inputs.length, 1)
          const afterHeap = await cdp.send('Runtime.getHeapUsage')
          assert.equal(report.viewportPreserved, true)
          assert.equal(report.protectedPreserved, true)
          if (mode === 'worker' && instrument) {
            assert.equal(report.workers.length, 1)
            assert.ok(report.workers[0].phases)
            assert.ok(report.workers[0].terminatedAt)
          }
          const { positions, ...metrics } = report
          process.stdout.write(
            JSON.stringify({
              type: 'sample',
              repeat,
              ...metrics,
              inputs,
              beforeHeap,
              afterHeap,
              positionHash: hash(JSON.stringify(positions))
            }) + '\n'
          )
        }
        await page.evaluate(() => window.disposeLayoutCase())
        assert.deepEqual(errors, [])
      } finally {
        await context.close()
      }
    }
  }
  if (lifecycle) {
    const page = await browser.newPage()
    try {
      await page.goto(origin)
      for (const change of [
        'cancel',
        'source',
        'view',
        'supersession',
        'timeout',
        'destroy'
      ]) {
        const report = await page.evaluate(
          (reason) => window.runWorkerCancellation(reason),
          change
        )
        assert.notEqual(report.terminal, 'completed')
        assert.deepEqual(
          report.canonicalPosition,
          change === 'source' ? { x: -7, y: -8 } : { x: 0, y: 0 }
        )
        process.stdout.write(
          JSON.stringify({ type: 'cancellation', change, ...report }) + '\n'
        )
      }
    } finally {
      await page.close()
    }
  }
} finally {
  await browser?.close()
  if (server)
    await new Promise((resolve, reject) => {
      server.httpServer.close((error) => (error ? reject(error) : resolve()))
    })
  await rm(dist, { recursive: true, force: true })
}
