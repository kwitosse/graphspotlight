import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import process from 'node:process'
import {
  setTimeout,
  setInterval,
  clearTimeout,
  clearInterval
} from 'node:timers'
import { parseArgs } from 'node:util'

function rss(pid) {
  if (process.platform !== 'linux') return null
  try {
    const match = readFileSync(`/proc/${pid}/status`, 'utf8').match(
      /^VmRSS:\s+(\d+)\s+kB$/m
    )
    return match ? Number(match[1]) * 1024 : null
  } catch {
    return null /* RSS telemetry is optional; never strand compiler children. */
  }
}

/** Native, isolated tsc processes only. A failure stops admission before stdio close. */
export function runExampleCliProjects(
  configs,
  {
    concurrency = 2,
    compiler = createRequire(import.meta.url).resolve('typescript/lib/tsc.js'),
    cwd = process.cwd(),
    writeStdout = (bytes) => process.stdout.write(bytes),
    writeStderr = (bytes) => process.stderr.write(bytes),
    sampleIntervalMs = 50,
    killGraceMs = 1500
  } = {}
) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 2)
    throw new RangeError('Example CLI concurrency must be 1 or 2.')
  if (
    !Array.isArray(configs) ||
    configs.length === 0 ||
    configs.some(
      (config) => typeof config !== 'string' || config.length === 0
    ) ||
    new Set(configs).size !== configs.length
  )
    throw new TypeError('Expected explicit example project paths.')
  if (
    !Number.isFinite(sampleIntervalMs) ||
    sampleIntervalMs < 10 ||
    !Number.isFinite(killGraceMs) ||
    killGraceMs < 0
  )
    throw new RangeError('Invalid CLI sampling/cleanup interval.')
  return new Promise((resolve) => {
    const started = process.hrtime.bigint(),
      active = new Map(),
      projects = []
    let next = 0,
      stopping = false,
      resultCode = 0,
      primaryFailure = null,
      killTimer,
      finished = false
    let maxActiveCli = 0,
      sampledMaxCombinedRssBytes = 0,
      peakSample = null,
      samples = 0,
      incompleteRssSamples = 0
    const sample = () => {
      const driverRssBytes = rss(process.pid)
      const children = [...active.keys()]
        .filter(
          (child) =>
            child.pid && child.exitCode === null && child.signalCode === null
        )
        .map((child) => ({ pid: child.pid, rssBytes: rss(child.pid) }))
      maxActiveCli = Math.max(maxActiveCli, children.length)
      samples++
      if (
        driverRssBytes === null ||
        children.some((child) => child.rssBytes === null)
      ) {
        incompleteRssSamples++
        return
      }
      const total =
        driverRssBytes +
        children.reduce((sum, child) => sum + child.rssBytes, 0)
      if (total > sampledMaxCombinedRssBytes) {
        sampledMaxCombinedRssBytes = total
        peakSample = { driverRssBytes, children, totalRssBytes: total }
      }
    }
    const signalChildren = (signal) => {
      for (const child of active.keys()) {
        // A synchronous spawn failure (for example, a missing cwd) never
        // owns a process. Let its error/close events drain without signaling.
        if (
          child.pid === undefined ||
          child.exitCode !== null ||
          child.signalCode !== null
        )
          continue
        // ChildProcess.kill owns the original handle; never signal an unrelated PID.
        try {
          if (child.kill(signal))
            active.get(child).terminationRequested = signal
        } catch (error) {
          if (error.code !== 'ESRCH')
            primaryFailure ??= { kind: 'cleanup', message: error.message }
        }
      }
    }
    const stop = (code, failure) => {
      if (stopping) return
      stopping = true
      resultCode = code
      primaryFailure = failure
      signalChildren('SIGTERM')
      if (active.size)
        killTimer = setTimeout(() => signalChildren('SIGKILL'), killGraceMs)
    }
    const interrupted = (signal) =>
      stop(signal === 'SIGINT' ? 130 : 143, { kind: 'driver-signal', signal })
    const onInterrupt = () => interrupted('SIGINT'),
      onTerminate = () => interrupted('SIGTERM')
    const outputError = (error) =>
      stop(1, { kind: 'output', message: error.message })
    process.on('SIGINT', onInterrupt)
    process.on('SIGTERM', onTerminate)
    process.stdout.on('error', outputError)
    process.stderr.on('error', outputError)
    const timer = setInterval(sample, sampleIntervalMs)
    const finish = () => {
      if (finished || active.size || (!stopping && next < configs.length))
        return
      finished = true
      sample()
      clearInterval(timer)
      clearTimeout(killTimer)
      process.off('SIGINT', onInterrupt)
      process.off('SIGTERM', onTerminate)
      process.stdout.off('error', outputError)
      process.stderr.off('error', outputError)
      resolve({
        requestedProjects: configs.length,
        startedProjects: projects.length,
        projects,
        passed:
          !stopping &&
          projects.length === configs.length &&
          projects.every((project) => project.exitCode === 0),
        exitCode: resultCode,
        primaryFailure,
        maxActiveCli,
        finalActiveChildren: active.size,
        sampledMaxCombinedRssBytes: peakSample
          ? sampledMaxCombinedRssBytes
          : null,
        peakSample,
        samples,
        incompleteRssSamples,
        sampleIntervalMs,
        rssScope:
          'Linux VmRSS samples summed for this driver plus its currently running direct CLI children; shared pages can be counted more than once; not a mathematical continuous peak',
        elapsedMs: Number(process.hrtime.bigint() - started) / 1e6,
        node: process.version
      })
    }
    const admit = () => {
      while (!stopping && active.size < concurrency && next < configs.length) {
        const index = next++,
          config = configs[index]
        const child = spawn(process.execPath, [compiler, '-p', config], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe']
        })
        const record = {
          index,
          config,
          pid: child.pid,
          args: ['-p', config],
          exitCode: null,
          signal: null,
          cancelled: false
        }
        projects.push(record)
        active.set(child, record)
        const stdout = [],
          stderr = []
        child.stdout.on('data', (data) => stdout.push(data))
        child.stderr.on('data', (data) => stderr.push(data))
        child.once('error', (error) => {
          record.error = error.message
          stop(1, { kind: 'spawn', index, config, message: error.message })
        })
        child.once('exit', (code, signal) => {
          if (!stopping && (code !== 0 || signal))
            stop(
              code ??
                (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1),
              { kind: 'compiler', index, config, exitCode: code, signal }
            )
        })
        child.once('close', (code, signal) => {
          record.exitCode = code
          record.signal = signal
          record.cancelled = Boolean(
            record.terminationRequested &&
            signal &&
            primaryFailure?.index !== index
          )
          active.delete(child)
          try {
            for (const bytes of stdout) writeStdout(bytes)
            for (const bytes of stderr) writeStderr(bytes)
          } catch (error) {
            outputError(error)
          }
          if (!stopping) admit()
          finish()
        })
        sample()
      }
      finish()
    }
    sample()
    admit()
  })
}

/** Every project belongs to exactly one shard. Neighbors land in different ones. */
export function selectShard(configs, shard) {
  const [, index, count] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(shard ?? '') ?? []
  if (!index || Number(index) > Number(count))
    throw new RangeError('Expected a shard such as 1/3.')
  return configs.filter(
    (_config, position) => position % Number(count) === Number(index) - 1
  )
}

async function main() {
  const {
    values: { shard },
    positionals
  } = parseArgs({
    allowPositionals: true,
    options: { shard: { type: 'string' } }
  })
  if (positionals.length > 1)
    throw new Error(
      'Usage: node scripts/typecheck-examples-cli.mjs [--shard 1/3] [report.json]'
    )
  const geoPackage = new URL(
    '../examples/geo-maplibre/package.json',
    import.meta.url
  )
  try {
    createRequire(geoPackage).resolve('maplibre-gl/package.json')
  } catch (cause) {
    throw new Error(
      'The Geo example has a separate lockfile. From graph-library, run ' +
        'pnpm --dir examples/geo-maplibre install --frozen-lockfile, then rerun pnpm typecheck.',
      { cause }
    )
  }
  const projects = JSON.parse(
    await readFile(
      new URL('./example-typecheck-projects.json', import.meta.url),
      'utf8'
    )
  )
  const configs = shard ? selectShard(projects, shard) : projects
  const report = await runExampleCliProjects(configs)
  if (positionals[0])
    await writeFile(
      path.resolve(positionals[0]),
      JSON.stringify(report, null, 2) + '\n'
    )
  process.exitCode = report.exitCode
  if (report.passed)
    process.stdout.write(
      `Checked ${report.projects.length} example projects with at most ${report.maxActiveCli} native tsc processes.\n`
    )
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main()
