import { once } from 'node:events'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { resolve, join, relative } from 'node:path'
import os from 'node:os'
import process from 'node:process'
import { Buffer } from 'node:buffer'
import { pathToFileURL, URL } from 'node:url'
import { chromium, firefox, webkit } from '@playwright/test'
import {
  summarizeQualitySamples,
  combinedTargetLimits
} from './quality-comparison.mjs'

const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)
const git = (root, args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const digest = (value) => createHash('sha256').update(value).digest('hex')
function source(root) {
  return {
    sourceRevision: git(root, ['rev-parse', 'HEAD']),
    sourceDirty: git(root, ['status', '--porcelain']).length > 0
  }
}
function artifactStamp(root, sourceStamp) {
  const files = []
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile()) files.push(path)
    }
  }
  walk(root)
  const hash = createHash('sha256')
  for (const file of files)
    hash
      .update(relative(root, file))
      .update('\0')
      .update(readFileSync(file))
      .update('\0')
  return {
    ...sourceStamp,
    root,
    sha256: hash.digest('hex'),
    files: files.length
  }
}
async function verifyServedArtifact(root, url) {
  const fetchDirect = async (target) => {
    const response = await globalThis.fetch(target, { redirect: 'manual' })
    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.has('location')
    )
      throw new Error(
        `Artifact URL must be served directly without redirect: ${target.href}`
      )
    return response
  }
  const html = readFileSync(join(root, 'index.html'), 'utf8'),
    response = await fetchDirect(url)
  if (!response.ok || digest(await response.text()) !== digest(html))
    throw new Error(
      'Served HTML does not match the declared isolated build artifact.'
    )
  const script = html.match(/<script[^>]+\bsrc="([^"]+)"/)
  if (!script) throw new Error('Artifact has no module script.')
  const module = await fetchDirect(new URL(script[1], url)),
    local = readFileSync(join(root, script[1].replace(/^\.\//, '')))
  if (
    !module.ok ||
    digest(Buffer.from(await module.arrayBuffer())) !== digest(local)
  )
    throw new Error('Served module does not match the declared build artifact.')
}
export function resolveQualityPage(baseUrl, phase) {
  const base = new URL(baseUrl)
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password
  )
    throw new Error('Invalid measurement base URL.')
  if (phase === 'primitive' && base.href !== `${base.origin}/`)
    throw new Error(
      'Primitive measurements require --base-url at the origin root, without a path prefix, query or fragment.'
    )
  const path =
    phase === 'primitive'
      ? 'performance/medium-graph/'
      : 'performance/combined-quality/'
  const url = new URL(
    path,
    base.href.endsWith('/') ? base.href : `${base.href}/`
  )
  return { origin: base.origin, path, url }
}
async function main(options) {
  const inventory = Object.entries({ chromium, firefox, webkit }).map(
    ([name, launcher]) => ({
      name,
      executable: launcher.executablePath(),
      exists: existsSync(launcher.executablePath()),
      launcher
    })
  )
  if (options.phase === 'inventory') {
    for (const entry of inventory)
      emit({
        kind: 'browser-inventory',
        name: entry.name,
        executable: entry.executable,
        exists: entry.exists,
        launched: false
      })
    return
  }
  if (!options.baseUrl)
    throw new Error(
      'Provide --base-url for an independently built and served artifact.'
    )
  const { origin, path, url } = resolveQualityPage(
    options.baseUrl,
    options.phase
  )
  const root = resolve(options.sourceRoot),
    stamp = source(root)
  if (stamp.sourceDirty && options.phase !== 'smoke')
    throw new Error(
      'Measurement requires a clean committed source tree; smoke is functional only.'
    )
  const artifactRoot = resolve(
      options.artifactRoot ?? join(root, 'dist/examples', path)
    ),
    artifact = artifactStamp(artifactRoot, stamp)
  await verifyServedArtifact(artifactRoot, url)
  if (options.phase === 'primitive') {
    const sources = [
      'scripts/performance-benchmark.mjs',
      'examples/performance/medium-graph/src/main.ts',
      'examples/performance/medium-graph/src/fixture.ts'
    ]
    artifact.harnessSources = Object.fromEntries(
      sources.map((path) => [path, digest(readFileSync(join(root, path)))])
    )
    const args = [
      'scripts/performance-benchmark.mjs',
      '--nodes',
      String(options.nodes),
      '--density',
      '3',
      '--runs',
      String(options.runs),
      '--detail',
      'off',
      '--labels',
      'sparse',
      '--layout',
      'worker',
      '--seed',
      '20260910'
    ]
    if (options.shape !== 'both') args.push('--shape', options.shape)
    const child = spawn(process.execPath, args, {
      cwd: root,
      env: { ...process.env, GRAPHORA_BASE_URL: origin },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = '',
      stderr = ''
    child.stdout.setEncoding('utf8').on('data', (data) => {
      stdout += data
    })
    child.stderr.setEncoding('utf8').on('data', (data) => {
      stderr = (stderr + data).slice(-8000)
    })
    const [code, signal] = await once(child, 'close')
    if (code !== 0)
      throw new Error(`Primitive harness failed (${signal ?? code}): ${stderr}`)
    if (stdout.slice(stdout.lastIndexOf('\n') + 1).trim())
      throw new Error(
        'Primitive harness ended with an incomplete JSONL record.'
      )
    const expectedShapes =
      options.shape === 'both' ? ['clustered', 'dense-hubs'] : [options.shape]
    const lines = stdout.split('\n').filter((line) => line.trim())
    if (lines.length !== expectedShapes.length)
      throw new Error(
        `Primitive harness expected ${expectedShapes.length} JSONL record(s) for ${expectedShapes.join(', ')}, received ${lines.length}.`
      )
    const records = lines.map((line, index) => {
      let record
      try {
        record = JSON.parse(line)
      } catch {
        throw new Error(
          `Primitive harness returned invalid JSONL record ${index + 1}.`
        )
      }
      const expectedShape = expectedShapes[index]
      if (record?.fixture?.shape !== expectedShape)
        throw new Error(
          `Primitive harness record ${index + 1} expected shape ${expectedShape}, received ${record?.fixture?.shape ?? '(missing)'}.`
        )
      return record
    })
    const command = [process.execPath, ...args].join(' ')
    for (const record of records)
      emit({ kind: 'primitive', artifact, record, command })
    return
  }
  const buildResponse = await globalThis.fetch(
      new URL('quality-build.json', url)
    ),
    build = await buildResponse.json()
  if (
    !buildResponse.ok ||
    build.sourceRevision !== stamp.sourceRevision ||
    (options.phase !== 'smoke' && build.sourceDirty)
  )
    throw new Error(
      'Combined artifact was not built from this clean source revision.'
    )
  artifact.sources = build.sources
  let launched = 0
  for (const entry of inventory) {
    if (!entry.exists) {
      emit({
        kind: 'browser-availability',
        browser: entry.name,
        status: 'unavailable',
        reason: 'cached executable missing'
      })
      continue
    }
    let browser
    try {
      browser = await entry.launcher.launch({ headless: true })
    } catch (error) {
      emit({
        kind: 'browser-availability',
        browser: entry.name,
        status: 'unavailable',
        reason: error.message
      })
      continue
    }
    launched++
    const environment = {
      ...stamp,
      command: [
        'node',
        'scripts/quality-evidence.mjs',
        ...process.argv.slice(2)
      ].join(' '),
      node: process.version,
      browser: `${entry.name} ${browser.version()}`,
      os: `${os.platform()} ${os.release()}`,
      architecture: os.arch(),
      cpu: os.cpus()[0]?.model ?? 'unknown',
      cpuCount: os.cpus().length,
      viewport: { width: 1280, height: 800 },
      devicePixelRatio: 1,
      headless: true,
      runs: options.runs,
      startedAt: new Date().toISOString(),
      loadBefore: os.loadavg()
    }
    try {
      const page = await browser.newPage({
          viewport: environment.viewport,
          deviceScaleFactor: 1,
          reducedMotion: 'no-preference'
        }),
        errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      await page.goto(url.href)
      await page.locator('#graph[data-ready="true"]').waitFor()
      if (options.phase === 'smoke') {
        const report = await page.evaluate(() =>
          globalThis.__GRAPHORA_QUALITY__.run({ nodeCount: 25 })
        )
        if (errors.length) throw new Error(errors.join('; '))
        emit({
          kind: 'functional-smoke',
          environment,
          artifact,
          passed: true,
          ownership: report.ownership,
          routes: report.routes,
          limitations:
            'Functional smoke only; incidental timings are not measurement evidence.'
        })
      } else if (options.phase === 'lifecycle') {
        const cdp =
          entry.name === 'chromium'
            ? await page.context().newCDPSession(page)
            : null
        const memory = async () => {
          if (!cdp)
            return {
              status: 'unavailable',
              reason: 'CDP heap only applies to Chromium'
            }
          await cdp.send('HeapProfiler.collectGarbage')
          return {
            heap: await cdp.send('Runtime.getHeapUsage'),
            dom: await cdp.send('Memory.getDOMCounters')
          }
        }
        const warm = await page.evaluate(
          (nodes) => globalThis.__GRAPHORA_QUALITY__.lifecycle(5, nodes),
          options.nodes
        )
        const before = await memory(),
          batches = []
        emit({
          kind: 'lifecycle-warmup',
          environment,
          artifact,
          warm,
          memory: before
        })
        for (let batch = 0; batch < 3; batch++) {
          const workload = await page.evaluate(
              (nodes) => globalThis.__GRAPHORA_QUALITY__.lifecycle(10, nodes),
              options.nodes
            ),
            retained = await memory()
          const result = { batch, workload, retained }
          batches.push(result)
          emit({ kind: 'lifecycle-batch', environment, artifact, ...result })
        }
        const last = batches.at(-1).retained
        const structural =
          !cdp ||
          (last.dom.nodes <= before.dom.nodes &&
            last.dom.jsEventListeners <= before.dom.jsEventListeners)
        const retainedBytes = cdp
          ? last.heap.usedSize - before.heap.usedSize
          : null
        if (errors.length || !structural)
          throw new Error(
            `Combined lifecycle failed: ${errors.join('; ')}; DOM/listeners stable:${structural}`
          )
        emit({
          kind: 'lifecycle-summary',
          environment,
          artifact,
          ownershipPassed: batches.every((batch) => batch.workload.allDisposed),
          domListenersStable: structural,
          retainedBytes,
          retainedInvestigationTargetBytes: cdp
            ? Math.max(5 * 1024 * 1024, before.heap.usedSize * 0.2)
            : null,
          loadAfter: os.loadavg(),
          limitations:
            'Forced-GC bounded diagnostic; no zero-leak, physical device or cross-engine heap guarantee.'
        })
      } else {
        const shapes =
          options.shape === 'both'
            ? ['clustered', 'dense-hubs']
            : [options.shape]
        for (const shape of shapes) {
          const config = {
            nodeCount: options.nodes,
            shape,
            detail: options.detail,
            overview: options.overview,
            seed: 20260910
          }
          const warm = await page.evaluate(
            (config) => globalThis.__GRAPHORA_QUALITY__.run(config),
            config
          )
          emit({
            kind: 'combined-warmup',
            environment,
            artifact,
            fixture: warm.fixture,
            options: config,
            ownership: warm.ownership,
            excludedFromStatistics: true
          })
          const samples = []
          for (let run = 0; run < options.runs; run++) {
            const report = await page.evaluate(
              (config) => globalThis.__GRAPHORA_QUALITY__.run(config),
              config
            )
            samples.push(report)
            emit({
              kind: 'combined-sample',
              environment,
              artifact,
              run,
              report
            })
          }
          if (errors.length) throw new Error(errors.join('; '))
          const statistics = summarizeQualitySamples(
            samples.map((sample) => ({
              readyMs: sample.measurements.readyMs,
              rendererCallMs: sample.baseFacts.rendererMs,
              primaryPipelineMs: sample.baseFacts.primaryPipelineMs,
              auxiliaryLayerMs: sample.baseFacts.auxiliaryLayerMs,
              bundlingMs: sample.baseFacts.bundlingMs,
              panBoundaryMs: sample.measurements.panBoundaryMs,
              zoomBoundaryMs: sample.measurements.zoomBoundaryMs,
              fiveNodePicksMs: sample.measurements.fiveNodePicksMs,
              fiveMissPicksMs: sample.measurements.fiveMissPicksMs,
              incrementalComputeMs: sample.measurements.incrementalComputeMs,
              animationElapsedMs: sample.measurements.animationElapsedMs,
              routingMs: sample.measurements.routingMs,
              resultDomUpdateMs: sample.measurements.resultDomUpdateMs,
              pngExportMs: sample.measurements.pngExportMs,
              svgExportMs: sample.measurements.svgExportMs
            }))
          )
          const targets = combinedTargetLimits(options.nodes, options.detail)
          const investigated = Object.fromEntries(
            Object.entries(targets).map(([name, target]) => [
              name,
              {
                target,
                median: statistics[name].median,
                withinTarget: statistics[name].median <= target
              }
            ])
          )
          const noisy = Object.values(statistics).some(
            (value) =>
              value.median > 0 && (value.max - value.min) / value.median > 0.5
          )
          emit({
            kind: 'combined-summary',
            environment,
            artifact,
            fixture: samples[0].fixture,
            options: config,
            statistics,
            targets: investigated,
            needsRepeat:
              noisy ||
              Object.values(investigated).some((value) => !value.withinTarget),
            loadAfter: os.loadavg(),
            limitations:
              'Separate local combination goals; never replace the original20% primitive paired regression budget. No CI timing/FPS/node-count promise.'
          })
        }
      }
      await page.close()
    } finally {
      await browser.close()
    }
  }
  if (!launched)
    throw new Error(
      'No locally installed browser could launch; no host installation attempted.'
    )
}
function parse(args) {
  args = args.filter((argument) => argument !== '--')
  const values = new Map()
  for (let index = 0; index < args.length; index += 2) {
    if (
      !args[index]?.startsWith('--') ||
      args[index + 1] === undefined ||
      values.has(args[index])
    )
      throw new Error('Use unique --name value pairs.')
    values.set(args[index], args[index + 1])
  }
  const allowed = [
    '--phase',
    '--base-url',
    '--source-root',
    '--artifact-root',
    '--nodes',
    '--runs',
    '--shape',
    '--detail',
    '--overview'
  ]
  for (const name of values.keys())
    if (!allowed.includes(name))
      throw new Error(`Unknown quality argument ${name}`)
  const result = {
    phase: values.get('--phase') ?? 'inventory',
    baseUrl: values.get('--base-url') ?? process.env.GRAPHORA_BASE_URL,
    sourceRoot: values.get('--source-root') ?? process.cwd(),
    artifactRoot: values.get('--artifact-root'),
    nodes: Number(values.get('--nodes') ?? 180),
    runs: Number(values.get('--runs') ?? 3),
    shape: values.get('--shape') ?? 'both',
    detail: values.get('--detail') ?? 'auto',
    overview: values.get('--overview') === 'true'
  }
  if (
    !['inventory', 'smoke', 'combined', 'lifecycle', 'primitive'].includes(
      result.phase
    ) ||
    !['both', 'clustered', 'dense-hubs'].includes(result.shape) ||
    !['off', 'auto'].includes(result.detail)
  )
    throw new Error('Unknown quality phase/shape/detail.')
  if (
    !Number.isSafeInteger(result.nodes) ||
    result.nodes < 25 ||
    result.nodes > 5000 ||
    !Number.isSafeInteger(result.runs) ||
    result.runs < 1 ||
    result.runs > 7
  )
    throw new Error('Use25–5000 nodes and1–7 runs.')
  if (
    values.has('--overview') &&
    !['true', 'false'].includes(values.get('--overview'))
  )
    throw new Error('overview must be true/false.')
  return result
}
const entry = process.argv[1]
if (
  entry &&
  (import.meta.url === pathToFileURL(entry).href ||
    (existsSync(entry) &&
      import.meta.url === pathToFileURL(realpathSync(entry)).href))
) {
  const options = parse(process.argv.slice(2))
  main(options).catch((error) => {
    emit({
      kind: 'quality-error',
      message: error instanceof Error ? error.message : String(error)
    })
    process.exitCode = 1
  })
}
