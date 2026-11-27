import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, open, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const libraryRoot = fileURLToPath(new URL('..', import.meta.url))
const originalRows = readFileSync(
  new URL(
    '../docs/evidence/integrated-quality-2026-11-17/graphora-quality-primitive-9a40fe8d-1000-r3.jsonl',
    import.meta.url
  ),
  'utf8'
)
  .trim()
  .split('\n')
  .map((line) => JSON.stringify(JSON.parse(line).record))

// Supply the actual CLI with a successful preflight and synthetic child I/O.
// Deliberately deliver pipes after exit, as Node permits.
const preload = String.raw`
import childProcesses from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'

const { artifact, output, status, errorOutput } = JSON.parse(process.env.GRAPHORA_QUALITY_TEST)
globalThis.fetch = async (target) => new Response(await readFile(join(
  artifact, new URL(target).pathname.endsWith('/') ? 'index.html' : 'entry.js'
)))
childProcesses.execFileSync = (command, args) => {
  if (command !== 'git') throw new Error('Unexpected synchronous subprocess')
  if (args[0] === 'rev-parse') return 'a'.repeat(40)
  if (args[0] === 'status') return ''
  throw new Error('Unexpected Git arguments')
}
childProcesses.spawn = (command, args) => {
  if (command !== process.execPath || args[0] !== 'scripts/performance-benchmark.mjs')
    throw new Error('Unexpected primitive child')
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(), stderr: new PassThrough()
  })
  queueMicrotask(() => {
    child.emit('exit', status)
    setImmediate(() => {
      child.stdout.end(output)
      child.stderr.end(errorOutput)
      child.emit('close', status)
    })
  })
  return child
}
syncBuiltinESMExports()
`

async function runPrimitive(
  output: string,
  { shape = 'both', status = 0, errorOutput = '' } = {}
) {
  const directory = await mkdtemp(join(tmpdir(), 'graphora-primitive-output-'))
  const artifact = join(directory, 'artifact')
  const hook = join(directory, 'preload.mjs')
  const report = join(directory, 'report.jsonl')
  try {
    await mkdir(artifact)
    await Promise.all([
      writeFile(
        join(artifact, 'index.html'),
        '<script src="./entry.js"></script>'
      ),
      writeFile(join(artifact, 'entry.js'), 'export {}'),
      writeFile(hook, preload)
    ])
    const stdout = await open(report, 'w')
    let code
    try {
      const child = spawn(
        process.execPath,
        [
          '--import',
          hook,
          'scripts/quality-evidence.mjs',
          '--phase',
          'primitive',
          '--base-url',
          'https://example.test',
          '--artifact-root',
          artifact,
          '--shape',
          shape
        ],
        {
          cwd: libraryRoot,
          env: {
            ...process.env,
            GRAPHORA_QUALITY_TEST: JSON.stringify({
              artifact,
              output,
              status,
              errorOutput
            })
          },
          stdio: ['ignore', stdout.fd, 'inherit']
        }
      )
      const [exitCode] = await once(child, 'close')
      code = exitCode
    } finally {
      await stdout.close()
    }
    const records = readFileSync(report, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    return { code, records }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

it('waits for both primitive records and preserves archived record contents', async () => {
  const { code, records } = await runPrimitive(`${originalRows.join('\n')}\n`)
  expect(code).toBe(0)
  expect(records).toHaveLength(2)
  expect(records.every((row) => row.kind === 'primitive')).toBe(true)
  expect(records.map((row) => JSON.stringify(row.record))).toEqual(originalRows)
})

it('accepts exactly the requested single primitive shape', async () => {
  const { code, records } = await runPrimitive(`${originalRows[1]}\n`, {
    shape: 'dense-hubs'
  })
  expect(code).toBe(0)
  expect(records).toHaveLength(1)
  expect(JSON.stringify(records[0].record)).toBe(originalRows[1])
})

it.each([
  ['no rows', '', 'received 0'],
  ['missing second row', `${originalRows[0]}\n`, 'received 1'],
  [
    'duplicate shape',
    `${originalRows[0]}\n${originalRows[0]}\n`,
    'expected shape dense-hubs'
  ],
  ['invalid JSON', `${originalRows[0]}\n{invalid}\n`, 'invalid JSONL record 2'],
  [
    'incomplete row',
    `${originalRows[0]}\n${originalRows[1]}`,
    'incomplete JSONL record'
  ]
])(
  'rejects %s without emitting a partial success',
  async (_name, output, message) => {
    const { code, records } = await runPrimitive(output)
    expect(code).toBe(1)
    expect(records).toEqual([
      { kind: 'quality-error', message: expect.stringContaining(message) }
    ])
  }
)

it('retains late stderr and emits no success after an unsuccessful exit', async () => {
  const { code, records } = await runPrimitive(`${originalRows[0]}\n`, {
    status: 3,
    errorOutput: 'simulated browser failure'
  })
  expect(code).toBe(1)
  expect(records).toEqual([
    {
      kind: 'quality-error',
      message: expect.stringContaining(
        'Primitive harness failed (3): simulated browser failure'
      )
    }
  ])
})
