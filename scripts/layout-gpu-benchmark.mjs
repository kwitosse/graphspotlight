// Compare the CPU force layout (main thread and Worker, including transfer)
// with the optional GPU force layout (GAP-L13, ADR 0075) on the deterministic
// performance fixture. Prints one JSON line per size and a Markdown summary.
//   pnpm layout:gpu:benchmark -- --nodes 1000,5000 [--gpu]
// GRAPHORA_CHROMIUM selects a Chromium binary; --gpu requests the hardware GPU.
import { spawn } from 'node:child_process'
import http from 'node:http'
import os from 'node:os'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { URL } from 'node:url'

import { chromium } from '@playwright/test'

const options = parseArguments(process.argv.slice(2))
const port = 4187
const baseUrl = process.env.GRAPHORA_BASE_URL ?? `http://127.0.0.1:${port}`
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
        String(port),
        '--strictPort'
      ],
      { stdio: ['ignore', 'ignore', 'pipe'], detached: true }
    )

try {
  if (server)
    await waitForServer(`${baseUrl}/performance/layout-comparison/`, server)
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.GRAPHORA_CHROMIUM
      ? { executablePath: process.env.GRAPHORA_CHROMIUM }
      : {}),
    args: [
      '--no-sandbox',
      ...(options.gpu
        ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=default']
        : [])
    ]
  })
  const rows = []
  try {
    for (const nodes of options.nodes) {
      const evidence = await runScenario(browser, nodes)
      const row = {
        ...evidence,
        environment: {
          browser: `Chromium ${browser.version()}`,
          os: `${os.platform()} ${os.release()}`,
          cpu: os.cpus()[0]?.model ?? 'unknown'
        }
      }
      rows.push(row)
      process.stdout.write(`${JSON.stringify(row)}\n`)
    }
  } finally {
    await browser.close()
  }
  process.stdout.write(`\n${table(rows)}\n`)
} finally {
  // Stop the whole process group: pnpm exec leaves Vite as a grandchild.
  if (server?.pid) process.kill(-server.pid, 'SIGTERM')
}

async function runScenario(browser, nodes) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    const url = new URL('/performance/layout-comparison/', baseUrl)
    url.searchParams.set('nodes', String(nodes))
    url.searchParams.set('density', String(options.density))
    url.searchParams.set('iterations', String(options.iterations))
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded' })
    await page
      .locator('#graph[data-ready="true"]')
      .waitFor({ timeout: 120_000 })
    await page.getByRole('button', { name: 'Run layout comparison' }).click()
    await page
      .locator(
        '#graph[data-comparison-ready="true"], #graph[data-error="true"]'
      )
      .waitFor({ timeout: 1_800_000 })
    if (errors.length) throw new Error(errors.join('; '))
    return await page.evaluate(() => globalThis.__GRAPHORA_LAYOUT_COMPARISON__)
  } finally {
    await page.close()
  }
}

function table(rows) {
  const lines = [
    '| nodes | edges | CPU main ms | CPU Worker ms (incl. transfer) | GPU total ms | GPU setup / upload / compute / readback ms | GPU backend | mean edge CPU / GPU | edge CV CPU / GPU | GPU repeat max Δ |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  ]
  for (const row of rows) {
    const t = row.gpu.timings ?? {}
    lines.push(
      `| ${[
        row.fixture.nodeCount,
        row.fixture.edgeCount,
        row.cpuMain?.runMs,
        row.cpuWorker?.runMs,
        row.gpu.runMs,
        [t.setupMs, t.uploadMs, t.computeMs, t.readbackMs].join(' / '),
        row.gpu.backend,
        `${row.cpuMain?.quality.meanEdgeLength} / ${row.gpu.quality.meanEdgeLength}`,
        `${row.cpuMain?.quality.edgeLengthCv} / ${row.gpu.quality.edgeLengthCv}`,
        row.gpuRepeatMaxDelta
      ].join(' | ')} |`
    )
  }
  const renderer = rows.find((row) => row.renderer)?.renderer
  if (renderer) lines.push('', `GPU: ${renderer}`)
  return lines.join('\n')
}

function parseArguments(args) {
  args = args.filter((argument) => argument !== '--')
  const values = new Map()
  let gpu = false
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--gpu') gpu = true
    else values.set(args[index], args[++index])
  }
  return {
    nodes: (values.get('--nodes') ?? '1000,5000')
      .split(',')
      .map((value) => positive(value, '--nodes')),
    density: Number(values.get('--density') ?? 1.8),
    iterations: positive(values.get('--iterations') ?? '120', '--iterations'),
    gpu
  }
}

function positive(value, name) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new Error(`${name} must be a positive integer.`)
  return parsed
}

async function waitForServer(url, child) {
  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null)
      throw new Error(`Benchmark server exited early: ${stderr}`)
    try {
      if ((await status(url)) === 200) return
    } catch {
      // The server may still be binding its port.
    }
    await delay(250)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

/** Plain loopback request; unlike fetch it never routes through HTTP proxies. */
function status(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { timeout: 2_000 }, (response) => {
      response.resume()
      resolve(response.statusCode)
    })
    request.on('timeout', () => request.destroy(new Error('timeout')))
    request.on('error', reject)
  })
}
