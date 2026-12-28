// Runs all measurements and writes the raw data and a report. See README.md.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'

import { flatten } from './metrics.mjs'
import { createPlan, selectShard } from './plan.mjs'
import { writeReport } from './report.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const { values: options } = parseArgs({
  options: {
    quick: { type: 'boolean', default: false },
    /** Only areas that start with one of these, separated by commas. */
    areas: { type: 'string', default: '' },
    /** Only this repository, without the other libraries. */
    own: { type: 'boolean', default: false },
    /** One of several equally long parts, such as 1/3. */
    shard: { type: 'string', default: '1/1' },
    out: { type: 'string', default: path.join(here, 'results/latest') }
  }
})

if (!existsSync(path.join(here, '../../packages/core/dist/index.js')))
  throw new Error('Run `pnpm build` in the repository root first.')

const areas = options.areas.split(',').filter(Boolean)
const cases = selectShard(
  createPlan(options).filter(
    ({ area, own }) =>
      (areas.length === 0 || areas.some((prefix) => area.startsWith(prefix))) &&
      (own || !options.own)
  ),
  options.shard
)
const out = path.resolve(options.out)
mkdirSync(path.dirname(out), { recursive: true })

const records = []
for (const [index, item] of cases.entries()) {
  const { area, name, options: task, timeoutMs } = item
  const startedAt = performance.now()
  const outcome = await runTask(task, timeoutMs)
  const seconds = (performance.now() - startedAt) / 1000
  records.push({ area, name, options: task, ...outcome })
  process.stderr.write(
    `${index + 1}/${cases.length} ${area} ${name} ${task.library ?? ''} ` +
      `${outcome.error ? `FAILED ${outcome.error.split('\n')[0]}` : 'ok'} ` +
      `(${seconds.toFixed(1)} s)\n`
  )
}

const { packages } = JSON.parse(
  readFileSync(path.join(here, 'package-lock.json'), 'utf8')
)
const data = {
  environment: {
    date: new Date().toISOString(),
    commit: await commit(),
    node: process.version,
    cpu: os.cpus()[0]?.model,
    cores: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 1e9),
    os: `${os.platform()} ${os.release()} ${os.arch()}`,
    quick: options.quick,
    dependencies: packages[''].devDependencies
  },
  metrics: records.flatMap((record) => (record.result ? flatten(record) : [])),
  records
}
writeFileSync(`${out}.json`, `${JSON.stringify(data, round)}\n`)
writeFileSync(`${out}.md`, writeReport(data))
process.stdout.write(`${out}.json\n${out}.md\n`)
// A reference may fail or be too slow. Our own cases must work.
if (records.some(({ error }, index) => error && cases[index].own))
  process.exitCode = 1

function runTask(task, timeout) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [
        '--expose-gc',
        '--max-old-space-size=8192',
        path.join(here, 'task.mjs'),
        JSON.stringify(task)
      ],
      { timeout, killSignal: 'SIGKILL', maxBuffer: 1 << 28 },
      (error, stdout, stderr) => {
        const [, json] = stdout.split('\n@@')
        if (json) resolve({ result: JSON.parse(json) })
        else
          resolve({
            error: error?.killed
              ? `over ${timeout / 1000} s`
              : (stderr.trim() || String(error)).slice(0, 500)
          })
      }
    )
  })
}

function commit() {
  return new Promise((resolve) =>
    execFile('git', ['rev-parse', 'HEAD'], { cwd: here }, (_, stdout) =>
      resolve(stdout.trim())
    )
  )
}

function round(_, value) {
  return typeof value === 'number' ? Number(value.toPrecision(6)) : value
}
