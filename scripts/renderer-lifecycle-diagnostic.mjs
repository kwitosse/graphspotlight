import { execFileSync, spawn } from 'node:child_process'
import os from 'node:os'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'

const baseUrl = process.env.GRAPHORA_BASE_URL ?? 'http://127.0.0.1:4196'
const server = process.env.GRAPHORA_BASE_URL
  ? undefined
  : spawn(
      'pnpm',
      [
        'exec',
        'vite',
        'dist/examples',
        '--host',
        '127.0.0.1',
        '--port',
        '4196',
        '--strictPort'
      ],
      { stdio: 'ignore' }
    )
let browser
try {
  for (let attempt = 0; ; attempt += 1) {
    try {
      if ((await globalThis.fetch(`${baseUrl}/performance/medium-graph/`)).ok)
        break
    } catch {
      /* Wait for Vite. */
    }
    if (attempt >= 100 || server?.exitCode != null)
      throw new Error('Lifecycle server unavailable.')
    await delay(100)
  }
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${baseUrl}/performance/medium-graph/?nodes=40&iterations=2`)
  await page.locator('#graph[data-ready="true"]').waitFor()
  const session = await page.context().newCDPSession(page)
  const sample = async () => {
    await session.send('HeapProfiler.collectGarbage')
    return {
      heap: await session.send('Runtime.getHeapUsage'),
      dom: await session.send('Memory.getDOMCounters')
    }
  }
  // Warm caches/JIT before judging retained memory; each batch yields between cycles.
  await page.evaluate(() => globalThis.__GRAPHORA_LIFECYCLE__(5, 1000))
  const before = await sample()
  const batches = []
  for (let batch = 0; batch < 3; batch += 1) {
    const workload = await page.evaluate(() =>
      globalThis.__GRAPHORA_LIFECYCLE__(10, 1000)
    )
    batches.push({ workload, retained: await sample() })
  }
  if (errors.length) throw new Error(errors.join('; '))
  const last = batches.at(-1).retained
  if (
    last.dom.nodes > before.dom.nodes ||
    last.dom.jsEventListeners > before.dom.jsEventListeners
  )
    throw new Error('DOM nodes or listeners increased after disposal.')
  process.stdout.write(
    `${JSON.stringify({
      environment: {
        command: 'node scripts/renderer-lifecycle-diagnostic.mjs',
        sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
          encoding: 'utf8'
        }).trim(),
        sourceDirty:
          execFileSync('git', ['status', '--porcelain'], {
            encoding: 'utf8'
          }).trim().length > 0,
        node: process.version,
        browser: `Chromium ${browser.version()}`,
        os: `${os.platform()} ${os.release()}`,
        cpu: os.cpus()[0]?.model,
        headless: true,
        forcedGC: true
      },
      before,
      batches,
      retainedHeapDeltaBytes: last.heap.usedSize - before.heap.usedSize,
      limitations:
        'Diagnostic after forced GC; not a proof of zero leaks or physical-device support. No layout workers in repeated workload; baseline page worker has completed.'
    })}\n`
  )
} finally {
  await browser?.close()
  server?.kill('SIGTERM')
}
