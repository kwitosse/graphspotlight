import { execFileSync, spawn } from 'node:child_process'
import os from 'node:os'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { URL } from 'node:url'

import { chromium } from '@playwright/test'

const options = parseArguments(process.argv.slice(2))
const port = 4185
const configuredBaseUrl = process.env.GRAPHORA_BASE_URL
const baseUrl = configuredBaseUrl ?? `http://127.0.0.1:${port}`
const server =
  configuredBaseUrl === undefined
    ? spawn(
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
        {
          stdio: ['ignore', 'pipe', 'pipe']
        }
      )
    : undefined

try {
  if (server !== undefined)
    await waitForServer(`${baseUrl}/performance/medium-graph/`, server)
  const browser = await chromium.launch({ headless: true })
  try {
    const browserVersion = browser.version()
    const scenarios = options.shapes.flatMap((shape) =>
      options.nodes.flatMap((nodeCount) =>
        options.densities.map((density) => ({ shape, nodeCount, density }))
      )
    )
    const environment = {
      command: formatCommand(process.argv.slice(2)),
      node: process.version,
      browser: `Chromium ${browserVersion}`,
      os: `${os.platform()} ${os.release()}`,
      architecture: os.arch(),
      cpu: os.cpus()[0]?.model ?? 'unknown',
      viewport: { width: 1280, height: 800 },
      headless: true,
      runs: options.runs,
      sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8'
      }).trim(),
      sourceDirty:
        execFileSync('git', ['status', '--porcelain'], {
          encoding: 'utf8'
        }).trim().length > 0
    }

    for (const scenario of scenarios) {
      const samples = []
      for (let run = 0; run < options.runs; run += 1) {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 800 }
        })
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message))
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text())
        })
        const url = new URL('/performance/medium-graph/', baseUrl)
        url.searchParams.set('nodes', String(scenario.nodeCount))
        url.searchParams.set('density', String(scenario.density))
        url.searchParams.set('shape', scenario.shape)
        url.searchParams.set('seed', String(options.seed))
        url.searchParams.set('layout', options.layout)
        url.searchParams.set('detail', options.detail)
        url.searchParams.set('labels', options.labels)
        await page.goto(url.toString(), {
          waitUntil: 'domcontentloaded',
          timeout: 120_000
        })
        await page
          .locator('#graph[data-ready="true"]')
          .waitFor({ timeout: 120_000 })
        await page
          .getByRole('button', { name: 'Run interaction workload' })
          .click()
        await page.locator('#graph[data-interaction-ready="true"]').waitFor()
        const evidence = await page.evaluate(
          () => globalThis.__GRAPHORA_PERFORMANCE__
        )
        if (evidence === undefined)
          throw new Error('Performance page did not expose evidence.')
        if (errors.length > 0)
          throw new Error(`Browser runtime errors: ${errors.join('; ')}`)
        samples.push(evidence)
        await page.close()
      }

      process.stdout.write(
        `${JSON.stringify({
          environment,
          fixture: samples[0].fixture,
          layoutMode: options.layout === 'main' ? 'main-thread' : 'worker',
          workload: samples[0].workload,
          displayDetail: samples[0].displayDetail,
          labeled: samples[0].labeled,
          labelWorkload: samples[0].labelWorkload,
          statistics: summarizeSamples(
            samples.map((sample) => sample.measurements)
          )
        })}\n`
      )
    }
  } finally {
    await browser.close()
  }
} finally {
  server?.kill('SIGTERM')
}

function parseArguments(args) {
  args = args.filter((argument) => argument !== '--')
  const values = new Map()
  for (let index = 0; index < args.length; index += 2)
    values.set(args[index], args[index + 1])
  return {
    nodes: values.has('--nodes')
      ? [positiveInteger(values.get('--nodes'), '--nodes')]
      : [1000, 5000],
    densities: values.has('--density')
      ? [positiveNumber(values.get('--density'), '--density')]
      : [1.8, 3],
    runs: values.has('--runs')
      ? positiveInteger(values.get('--runs'), '--runs')
      : 3,
    shapes: values.has('--shape')
      ? [fixtureShape(values.get('--shape'))]
      : ['clustered', 'dense-hubs'],
    seed: values.has('--seed')
      ? nonnegativeInteger(values.get('--seed'), '--seed')
      : 20260910,
    detail: values.get('--detail') ?? 'off',
    labels: values.get('--labels') ?? 'sparse',
    layout: values.get('--layout') === 'main' ? 'main' : 'worker'
  }
}

function positiveInteger(value, name) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new Error(`${name} must be a positive integer.`)
  return parsed
}

function positiveNumber(value, name) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0)
    throw new Error(`${name} must be positive.`)
  return parsed
}

function nonnegativeInteger(value, name) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0)
    throw new Error(`${name} must be a nonnegative integer.`)
  return parsed
}

function fixtureShape(value) {
  if (value !== 'clustered' && value !== 'dense-hubs')
    throw new Error('--shape must be clustered or dense-hubs.')
  return value
}

function formatCommand(args) {
  return ['pnpm perf:manual', ...args].join(' ')
}

function summarizeSamples(samples) {
  const metricNames = Object.keys(samples[0] ?? {})
  return Object.fromEntries(
    metricNames.map((name) => {
      const values = samples
        .map((sample) => sample[name])
        .filter((value) => typeof value === 'number')
        .sort((a, b) => a - b)
      const middle = Math.floor(values.length / 2)
      const median =
        values.length % 2 === 0
          ? (values[middle - 1] + values[middle]) / 2
          : values[middle]
      return [
        name,
        {
          medianMs: round(median),
          minMs: round(values[0]),
          maxMs: round(values.at(-1))
        }
      ]
    })
  )
}

function round(value) {
  return Math.round(value * 100) / 100
}

async function waitForServer(url, child) {
  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null)
      throw new Error(`Performance server exited early: ${stderr}`)
    try {
      const response = await globalThis.fetch(url)
      if (response.ok) return
    } catch {
      // The server may still be binding its port.
    }
    await delay(250)
  }
  throw new Error(`Timed out waiting for ${url}`)
}
