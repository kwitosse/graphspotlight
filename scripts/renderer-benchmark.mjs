// Compare CanvasGraphRenderer and the optional WebGLGraphRenderer on the
// deterministic performance fixture (GAP-R13, ADR 0074). Prints one JSON line
// per scenario and a Markdown summary. Usage:
//   pnpm renderer:benchmark -- --nodes 1000,5000 --runs 3 [--gpu]
// Set GRAPHORA_CHROMIUM to a Chromium binary; --gpu asks Chromium for the
// hardware GPU instead of its default headless software rasterizer.
import { spawn } from 'node:child_process'
import http from 'node:http'
import os from 'node:os'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { URL } from 'node:url'

import { chromium } from '@playwright/test'

const options = parseArguments(process.argv.slice(2))
const port = 4186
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

const metrics = [
  ['pan', 'renderMedianMs'],
  ['pan', 'renderAndSyncMedianMs'],
  ['pan', 'renderAndSyncP95Ms'],
  ['zoom', 'renderMedianMs'],
  ['zoom', 'renderAndSyncMedianMs']
]

try {
  if (server)
    await waitForServer(`${baseUrl}/performance/renderer-comparison/`, server)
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
    for (const nodes of options.nodes)
      for (const renderer of ['canvas', 'webgl']) {
        const samples = []
        for (let run = 0; run < options.runs; run++)
          samples.push(await runScenario(browser, renderer, nodes))
        const row = {
          renderer,
          backend: samples[0].backend,
          fixture: samples[0].fixture,
          gl: samples[0].gl,
          devicePixelRatio: samples[0].devicePixelRatio,
          panReusedBuffers: samples[0].panReusedBuffers,
          environment: {
            browser: `Chromium ${browser.version()}`,
            os: `${os.platform()} ${os.release()}`,
            cpu: os.cpus()[0]?.model ?? 'unknown',
            runs: options.runs
          },
          medians: Object.fromEntries(
            metrics.map(([phase, name]) => [
              `${phase}.${name}`,
              median(samples.map((sample) => sample[phase][name]))
            ])
          ),
          highlightRenderAndSyncMs: median(
            samples.map((sample) => sample.highlight.renderAndSyncMs)
          )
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

async function runScenario(browser, renderer, nodes) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    const url = new URL('/performance/renderer-comparison/', baseUrl)
    url.searchParams.set('renderer', renderer)
    url.searchParams.set('nodes', String(nodes))
    url.searchParams.set('density', String(options.density))
    url.searchParams.set('frames', String(options.frames))
    await page.goto(url.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: 120_000
    })
    await page
      .locator('#graph[data-ready="true"]')
      .waitFor({ timeout: 120_000 })
    await page.getByRole('button', { name: 'Run render workload' }).click()
    await page
      .locator('#graph[data-workload-ready="true"]')
      .waitFor({ timeout: 120_000 })
    if (errors.length) throw new Error(errors.join('; '))
    return await page.evaluate(
      () => globalThis.__GRAPHORA_RENDERER_COMPARISON__
    )
  } finally {
    await page.close()
  }
}

function table(rows) {
  const header = [
    'nodes',
    'edges',
    'renderer',
    'backend',
    ...metrics.map(([p, n]) => `${p} ${n.replace(/Ms$/, '')} ms`),
    'highlight ms'
  ]
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`
  ]
  for (const row of rows)
    lines.push(
      `| ${[
        row.fixture.nodeCount,
        row.fixture.edgeCount,
        row.renderer,
        row.backend,
        ...metrics.map(([p, n]) => row.medians[`${p}.${n}`]),
        row.highlightRenderAndSyncMs
      ].join(' | ')} |`
    )
  const gl = rows.find((row) => row.gl)?.gl
  if (gl) lines.push('', `WebGL: ${gl.renderer}`)
  return lines.join('\n')
}

function median(values) {
  const sorted = values
    .filter((value) => typeof value === 'number')
    .sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const middle = Math.floor(sorted.length / 2)
  const value =
    sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2
  return Math.round(value * 100) / 100
}

function parseArguments(args) {
  args = args.filter((argument) => argument !== '--')
  const values = new Map()
  const flags = new Set()
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--gpu') flags.add('gpu')
    else values.set(args[index], args[++index])
  }
  const list = (value) =>
    value.split(',').map((item) => positive(item, '--nodes'))
  return {
    nodes: values.has('--nodes') ? list(values.get('--nodes')) : [1000, 5000],
    density: values.has('--density') ? Number(values.get('--density')) : 1.8,
    runs: values.has('--runs') ? positive(values.get('--runs'), '--runs') : 3,
    frames: values.has('--frames')
      ? positive(values.get('--frames'), '--frames')
      : 40,
    gpu: flags.has('gpu')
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
