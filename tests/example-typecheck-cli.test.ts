import { expect, it } from 'vitest'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  runExampleCliProjects,
  selectShard
} from '../scripts/typecheck-examples-cli.mjs'

async function fixture(use: (root: string, compiler: string) => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), 'graphora-cli-pool-'))
  const compiler = path.join(root, 'compiler.mjs')
  try {
    await writeFile(
      compiler,
      `
import { appendFileSync } from 'node:fs';
const name = process.argv[3];
appendFileSync('starts.txt', name + '\\n');
if (name === 'hang') { process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); }
else setTimeout(() => { process.stdout.write('out:' + name + '\\n'); process.stderr.write('err:' + name + '\\n'); process.exit(name === 'fail' ? 2 : 0); }, name === 'fail' ? 300 : 60);
`
    )
    await use(root, compiler)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

it('runs the exact native argument list with at most two isolated children and reaps all', async () => {
  await fixture(async (cwd, compiler) => {
    const stdout: string[] = [],
      stderr: string[] = []
    const signals = process.listenerCount('SIGTERM')
    const report = await runExampleCliProjects(['a', 'b', 'c', 'd'], {
      cwd,
      compiler,
      writeStdout: (bytes: Buffer) => stdout.push(String(bytes)),
      writeStderr: (bytes: Buffer) => stderr.push(String(bytes))
    })
    expect(report.passed).toBe(true)
    expect(report.maxActiveCli).toBe(2)
    expect(report.finalActiveChildren).toBe(0)
    expect(
      report.projects.map((project: { args: string[] }) => project.args)
    ).toEqual(['a', 'b', 'c', 'd'].map((config) => ['-p', config]))
    expect(stdout.join('').split('\n').filter(Boolean).sort()).toEqual([
      'out:a',
      'out:b',
      'out:c',
      'out:d'
    ])
    expect(stderr.join('').split('\n').filter(Boolean).sort()).toEqual([
      'err:a',
      'err:b',
      'err:c',
      'err:d'
    ])
    expect(process.listenerCount('SIGTERM')).toBe(signals)
    if (process.platform === 'linux') {
      expect(report.peakSample.children.length).toBe(2)
      expect(report.peakSample.totalRssBytes).toBe(
        report.peakSample.driverRssBytes +
          report.peakSample.children.reduce(
            (sum: number, child: { rssBytes: number }) => sum + child.rssBytes,
            0
          )
      )
    }
  })
})

it('preserves the first compiler failure, stops admission, kills a refusing peer and drains diagnostics', async () => {
  await fixture(async (cwd, compiler) => {
    const output: string[] = []
    const report = await runExampleCliProjects(['fail', 'hang', 'never'], {
      cwd,
      compiler,
      killGraceMs: 50,
      writeStdout: (bytes: Buffer) => output.push(String(bytes)),
      writeStderr: (bytes: Buffer) => output.push(String(bytes))
    })
    expect(report.exitCode).toBe(2)
    expect(report.primaryFailure).toMatchObject({
      kind: 'compiler',
      index: 0,
      exitCode: 2
    })
    expect(report.startedProjects).toBe(2)
    expect(report.finalActiveChildren).toBe(0)
    expect(report.projects[1]).toMatchObject({
      cancelled: true,
      signal: 'SIGKILL'
    })
    expect(output.join('')).toBe('out:fail\nerr:fail\n')
    expect(
      (await readFile(path.join(cwd, 'starts.txt'), 'utf8'))
        .split('\n')
        .filter(Boolean)
        .sort()
    ).toEqual(['fail', 'hang'])
  })
})

it('rejects excess concurrency and reports spawn failure without leaving active children', async () => {
  expect(() => runExampleCliProjects(['a'], { concurrency: 3 })).toThrow(
    RangeError
  )
  await fixture(async (cwd, compiler) => {
    const report = await runExampleCliProjects(['a', 'b', 'never'], {
      cwd: path.join(cwd, 'missing'),
      compiler
    })
    expect(report.exitCode).toBe(1)
    expect(report.primaryFailure.kind).toBe('spawn')
    expect(report.startedProjects).toBeLessThanOrEqual(2)
    expect(report.finalActiveChildren).toBe(0)
  })
})

it('reaps owned children and returns conventional exit status when the driver is terminated', async () => {
  await fixture(async (cwd, compiler) => {
    const wrapper = path.join(cwd, 'wrapper.mjs')
    const driver = fileURLToPath(
      new URL('../scripts/typecheck-examples-cli.mjs', import.meta.url)
    )
    await writeFile(
      wrapper,
      `
import {
  runExampleCliProjects,
  selectShard
} from ${JSON.stringify(driver)};
import { readFileSync } from 'node:fs';
const pending = runExampleCliProjects(['hang', 'a', 'never'], { compiler: ${JSON.stringify(compiler)}, killGraceMs: 50, writeStdout() {}, writeStderr() {} });
const ready = setInterval(() => { try { if (readFileSync('starts.txt', 'utf8').includes('hang')) { clearInterval(ready); process.send('ready'); } } catch {} }, 10);
const report = await pending;
clearInterval(ready);
process.send(report, (error) => {
  process.exitCode = error ? 1 : report.exitCode;
  process.disconnect();
});
`
    )
    const child = spawn(process.execPath, [wrapper], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    })
    const messages: unknown[] = []
    const closed = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    child.on('message', (message) => {
      messages.push(message)
      if (message === 'ready') child.kill('SIGTERM')
    })
    try {
      expect(await closed).toBe(143)
      expect(messages.at(-1)).toMatchObject({
        exitCode: 143,
        primaryFailure: { kind: 'driver-signal', signal: 'SIGTERM' },
        finalActiveChildren: 0
      })
    } finally {
      if (child.exitCode === null) child.kill('SIGKILL')
    }
  })
}, 10000)

it.each([false, true])(
  'keeps real compiler globals isolated in either order (%s)',
  async (reverse) => {
    await fixture(async (cwd) => {
      await writeFile(
        path.join(cwd, 'globals.d.ts'),
        'interface Window {}\ndeclare const window: Window;\n'
      )
      await writeFile(
        path.join(cwd, 'provider.ts'),
        'export {}; declare global { interface Window { __OTHER_EXAMPLE__?: { mounts: number } } }\n'
      )
      await writeFile(
        path.join(cwd, 'victim.ts'),
        'window.__OTHER_EXAMPLE__?.mounts;\n'
      )
      for (const name of ['provider', 'victim'])
        await writeFile(
          path.join(cwd, name + '.json'),
          JSON.stringify({
            compilerOptions: {
              noEmit: true,
              strict: true,
              types: [],
              lib: ['ES2022']
            },
            files: ['globals.d.ts', name + '.ts']
          })
        )
      const output: string[] = []
      const configs = ['provider.json', 'victim.json']
      const report = await runExampleCliProjects(
        reverse ? configs.reverse() : configs,
        { cwd, writeStdout: (bytes: Buffer) => output.push(String(bytes)) }
      )
      expect(report.exitCode).toBe(2)
      expect(output.join('')).toContain('error TS2339:')
      expect(output.join('')).toContain('__OTHER_EXAMPLE__')
      expect(report.finalActiveChildren).toBe(0)
    })
  },
  15000
)

it('puts every project into exactly one shard', () => {
  const configs = ['a', 'b', 'c', 'd', 'e']
  expect(selectShard(configs, '1/3')).toEqual(['a', 'd'])
  expect(
    ['1/3', '2/3', '3/3'].flatMap((shard) => selectShard(configs, shard)).sort()
  ).toEqual(configs)
  for (const shard of ['0/3', '4/3', '3', '1/0', ''])
    expect(() => selectShard(configs, shard)).toThrow(RangeError)
})
