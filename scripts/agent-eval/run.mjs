import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline'
import { clearTimeout, setTimeout } from 'node:timers'
import { fileURLToPath, URL } from 'node:url'
import { promisify } from 'node:util'
import { performance } from 'node:perf_hooks'
import { withPackedConsumer } from '../packed-consumer.mjs'
import { quickStartSources } from '../quick-start-sources.mjs'
import { writeFixture } from './fixture.mjs'
import { verify } from './verify.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const exec = promisify(execFile)
const [revision, phase, work, client, model] = process.argv.slice(2)
assert.match(revision ?? '', /^[a-f0-9]{40}$/)
assert.ok(
  work && client && model,
  'Usage: run.mjs SHA baseline|entry|offline|handoff OUTPUT codex MODEL'
)
assert.ok(['baseline', 'entry', 'offline', 'handoff'].includes(phase))
const output = path.resolve(work, phase)
await mkdir(output)
const temp = await realpath(tmpdir())
const space = await mkdtemp(path.join(temp, 'graphspotlight-agent-eval-'))
const require = createRequire(path.join(root, 'package.json'))
const esbuild = path.dirname(require.resolve('esbuild/package.json'))
const vite = path.dirname(require.resolve('vite/package.json'))
const esbuildBinary = '@esbuild/' + process.platform + '-' + process.arch
const binary = require.resolve(esbuildBinary + '/package.json', {
  paths: [esbuild]
})
assert.ok(binary)
const rollup = path.dirname(
  createRequire(path.join(vite, 'package.json')).resolve('rollup/package.json')
)
const libc = process.report.getReport().header.glibcVersionRuntime
  ? 'gnu'
  : 'musl'
const rollupBinary =
  process.platform === 'darwin'
    ? '@rollup/rollup-darwin-' + process.arch
    : '@rollup/rollup-linux-' + process.arch + '-' + libc
const family = [
  'analytics',
  'core',
  'engine',
  'interactions',
  'layouts',
  'renderer',
  'react'
].map((name) => '@graphspotlight/' + name)
const readAt = async (name) =>
  (await exec('git', ['show', revision + ':' + name], { cwd: root })).stdout
const version = (
  await exec(client, ['--version'], { cwd: space })
).stdout.trim()
const sandbox = 'workspace-write'
const scenarios = ['first', 'panel', 'diagnose', 'resume']
const scope = [
  'This is a synthetic task. Work only within your current checkout or app.',
  'Use public SDK imports. The fixture dependencies are already installed.',
  'Keep the supplied probe unchanged and use it via the Graph onReady callback.',
  'Run npm run check from the app folder. The grader owns physical browser verification. Do not start a browser or a local server in the native turn. After the requested files and checks are complete, summarize and stop.',
  'Keep the task local and offline. Do not use GitHub, external URLs, or tools outside this workspace.'
].join(' ')
const prompts = {
  first:
    'Render Gateway → Orders → Database in the supplied React/TypeScript app. Render all three service nodes in a visible Canvas at their fixture positions.',
  panel:
    'Show Waterpipe utilization on the supplied edges. A real click on Gateway → Orders must open an app-owned complementary region named Dependency details with the stable edge ID and 72%. The second pipe has 0%.',
  diagnose:
    'The supplied app builds but does not render its graph. Review the grader’s browser observation in browser-evidence.txt. Diagnose the failure from run-time evidence, fix its root cause, and write diagnosis.md at the app root naming the symptom, precise cause, and verification command.',
  checkpoint:
    'Prepare to add a Payments node to the running graph with selection and camera preserved. Verify the current app, then stop after writing HANDOFF.md at the app root. Record the exact source revision, commands and observed evidence, and next action. Leave the app files unchanged.',
  resume:
    'Resume the synthetic app task from HANDOFF.md. Compare the new browser-evidence.txt with the checkpoint and revalidate before implementing. Add an Add Payments button that inserts the node at { x: 0, y: 95 } and an edge from Orders, preserving the selected edge and a non-default camera. Show Payments added. after the update. Record what you revalidated and observed in revalidation.md at the app root.'
}

function emitFile(dir, name, value) {
  return writeFile(path.join(dir, name), JSON.stringify(value, null, 2) + '\n')
}

async function clone(target) {
  await exec('git', [
    'clone',
    '--shared',
    '--no-checkout',
    '--quiet',
    root,
    target
  ])
  await exec('git', ['checkout', '--detach', '--quiet', revision], {
    cwd: target
  })
  await exec('git', ['remote', 'remove', 'origin'], { cwd: target })
}

const docsPath = 'docs/getting-started/agent-start.md'
const docs = path.join('docs', 'graphspotlight')
const agentDoc = path.join(docs, 'START-HERE.md')
const variantDir =
  process.env.GRAPHSPOTLIGHT_EVAL_VARIANTS ??
  path.join(root, 'scripts', 'agent-eval')
const candidate =
  phase === 'baseline'
    ? null
    : await readFile(path.join(variantDir, phase + '.md'), 'utf8')

async function prepare(role, scenario, template) {
  const key = role + '-' + scenario
  const cwd = path.join(space, key)
  const isRepo = role === 'contributor'
  if (isRepo) await clone(cwd)
  const app = isRepo ? path.join(cwd, 'scratch-app') : cwd
  await cp(template, app, { recursive: true, verbatimSymlinks: true })
  await writeFixture(app, scenario, revision)
  await cp(
    new URL('./build-app.mjs', import.meta.url),
    path.join(app, 'build-app.mjs')
  )
  const appManifest = JSON.parse(
    await readFile(path.join(app, 'package.json'), 'utf8')
  )
  appManifest.scripts.check = 'tsc --noEmit && node build-app.mjs'
  await emitFile(app, 'package.json', appManifest)
  if (isRepo) {
    if (phase === 'entry')
      await writeFile(path.join(cwd, 'AGENTS.md'), candidate)
    if (phase === 'handoff') {
      await mkdir(path.join(cwd, 'docs', 'getting-started'), {
        recursive: true
      })
      await writeFile(
        path.join(cwd, 'docs', 'getting-started', 'agent-handoff.md'),
        candidate
      )
    }
  } else {
    await mkdir(path.join(app, docs), { recursive: true })
    await writeFile(path.join(app, agentDoc), await readAt(docsPath))
    await writeFile(
      path.join(app, docs, 'isolated-consumers.md'),
      await readAt('docs/getting-started/isolated-consumers.md')
    )
    if (phase === 'offline')
      await writeFile(path.join(app, docs, 'react-preview-v1.md'), candidate)
    if (phase === 'handoff')
      await writeFile(path.join(app, docs, 'agent-handoff.md'), candidate)
    for (const source of quickStartSources('react')) {
      await mkdir(path.dirname(path.join(app, source)), { recursive: true })
      await writeFile(path.join(app, source), await readAt(source))
    }
    await writeFile(
      path.join(app, 'AGENTS.md'),
      'For GraphSpotlight work, read ' +
        agentDoc +
        '. Match the SDK against the supplied revision.txt, use public package imports, and verify a real node or edge selection in the browser before replacing the existing view.\n' +
        (phase === 'offline'
          ? 'Read ' +
            docs +
            '/react-preview-v1.md for the standalone offline recipe.\n'
          : '')
    )
  }
  if (phase === 'handoff') {
    await writeFile(
      path.join(cwd, 'AGENTS.md'),
      (await readFile(path.join(cwd, 'AGENTS.md'), 'utf8')) +
        '\nFor interrupted work, use ' +
        (isRepo
          ? 'docs/getting-started/agent-handoff.md'
          : docs + '/agent-handoff.md') +
        '.\n'
    )
  }
  return { key, cwd, app, scenario, role }
}

async function runTurn(sample, stage) {
  const { cwd, key, role } = sample
  const prompt =
    (role === 'contributor'
      ? 'This is a GraphSpotlight contribution. Modify only the synthetic reproduction in scratch-app/ using public entry points. '
      : 'This is an independent app with installed GraphSpotlight packages. ') +
    prompts[stage] +
    ' ' +
    scope
  const start = performance.now()
  const child = spawn(
    client,
    [
      'exec',
      '--skip-git-repo-check',
      '--ignore-user-config',
      '--ephemeral',
      '--sandbox',
      sandbox,
      '--model',
      model,
      '-c',
      'model_reasoning_effort=medium',
      '-c',
      'web_search="disabled"',
      '--json',
      prompt
    ],
    {
      cwd,
      env: { ...process.env, RUST_LOG: 'error' },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )
  const stderr = []
  child.stderr.setEncoding('utf8').on('data', (chunk) => stderr.push(chunk))
  const done = once(child, 'close')
  const timeout = setTimeout(() => child.kill('SIGTERM'), 420_000)
  const events = []
  const commands = []
  const questions = []
  let usage = null
  let completed = false
  let failure = null
  let firstCheckMs = null
  try {
    const lines = createInterface({ input: child.stdout })
    for await (const line of lines) {
      const elapsedMs = Math.round(performance.now() - start)
      let event
      try {
        event = JSON.parse(line)
      } catch {
        continue
      }
      events.push({ elapsedMs, ...event })
      if (event.type === 'turn.completed') {
        usage = event.usage
        completed = true
      }
      if (event.type === 'turn.failed')
        failure = event.error?.message ?? 'Native turn failed'
      if (event.type !== 'item.completed') continue
      const item = event.item
      if (item.type === 'agent_message') {
        for (const sentence of item.text.split('\n')) {
          if (sentence.includes('?')) questions.push(sentence.trim())
        }
      }
      if (item.type === 'command_execution') {
        commands.push({
          command: item.command,
          exitCode: item.exit_code,
          elapsedMs
        })
        if (
          firstCheckMs === null &&
          item.exit_code === 0 &&
          /^> tsc --noEmit && node build-app\.mjs\s*$/m.test(
            item.aggregated_output ?? ''
          )
        ) {
          firstCheckMs = elapsedMs
        }
      }
    }
    const [code] = await done
    await emitFile(output, key + '-' + stage + '-local.json', {
      events,
      stderr
    })
    return {
      code,
      completed,
      failure,
      firstCheckMs,
      elapsedMs: Math.round(performance.now() - start),
      usage,
      commands,
      questions
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function grade(sample, scenario) {
  await exec('npm', ['run', 'check'], { cwd: sample.app })
  const src = await readFile(path.join(sample.app, 'src/main.tsx'), 'utf8')
  assert.doesNotMatch(
    src,
    /@graphora\/|@graphspotlight\/[^'"\s]+\/(?:dist|src)\b|packages\/(?:engine|renderer|react|core)\/src/
  )
  await verify(sample.app, scenario)
}

async function measure(sample) {
  const { app, scenario, key, role } = sample
  const turns = []
  const started = performance.now()
  let status = 'failed'
  let issue = null
  let negativeControl = null
  try {
    if (scenario === 'resume') {
      await grade(sample, 'panel')
      await writeFile(
        path.join(app, 'browser-evidence.txt'),
        'Chromium passed. All three fixture nodes painted and a Canvas click selected gateway-orders with 72% in the detail panel.\n'
      )
      const first = await runTurn(sample, 'checkpoint')
      turns.push(first)
      assert.ok(
        first.completed && first.code === 0,
        'Checkpoint session did not complete'
      )
      const handoff = await readFile(path.join(app, 'HANDOFF.md'), 'utf8')
      assert.ok(
        handoff.includes(revision),
        'Handoff must include the exact source revision'
      )
      assert.match(handoff, /npm run check/i)
      assert.match(handoff, /Payments/i)
      const css = path.join(app, 'src/style.css')
      const previous = await readFile(css, 'utf8')
      assert.match(previous, /height: 300px/)
      await writeFile(css, previous.replace('height: 300px', 'height: 0'))
      await exec('npm', ['run', 'check'], { cwd: app })
      try {
        await verify(app, 'panel')
      } catch (error) {
        negativeControl = error.message
      }
      assert.match(
        negativeControl ?? '',
        /Missing visible Canvas|All three fixture nodes must paint/
      )
      await writeFile(
        path.join(app, 'browser-evidence.txt'),
        negativeControl + '\n'
      )
    }
    if (scenario === 'diagnose') {
      await exec('npm', ['run', 'check'], { cwd: app })
      try {
        await verify(app, 'panel')
      } catch (error) {
        negativeControl = error.message
      }
      assert.match(negativeControl ?? '', /database-old/)
      await writeFile(
        path.join(app, 'browser-evidence.txt'),
        negativeControl + '\n'
      )
    }
    turns.push(await runTurn(sample, scenario))
    assert.ok(
      turns.at(-1).completed && turns.at(-1).code === 0,
      turns.at(-1).failure ?? 'Native session did not complete'
    )
    assert.ok(
      turns.at(-1).firstCheckMs !== null,
      'No successful app check observed in the native turn'
    )
    await grade(sample, scenario)
    if (scenario === 'diagnose') {
      const note = await readFile(path.join(app, 'diagnosis.md'), 'utf8')
      assert.match(note, /database-old/)
      assert.match(note, /npm run check/)
    }
    if (scenario === 'resume') {
      const note = await readFile(path.join(app, 'revalidation.md'), 'utf8')
      assert.match(note, /height|0px|zero|collapsed/i)
      assert.match(note, /revalidat|checkpoint/i)
    }
    status = 'passed'
  } catch (error) {
    issue = error.message
  }
  const result = {
    key,
    role,
    scenario,
    status,
    issue,
    negativeControl,
    elapsedMs: Math.round(performance.now() - started),
    activeTurnMs: turns.reduce((sum, turn) => sum + turn.elapsedMs, 0),
    firstCheckMs: turns.at(-1)?.firstCheckMs ?? null,
    turns
  }
  await emitFile(output, key + '.json', result)
  process.stdout.write(
    JSON.stringify({
      key,
      status,
      issue,
      firstCheckMs: result.firstCheckMs,
      activeTurnMs: result.activeTurnMs
    }) + '\n'
  )
  return result
}

const template =
  process.env.GRAPHSPOTLIGHT_EVAL_TEMPLATE ?? path.join(space, 'template')
let provenance
if (process.env.GRAPHSPOTLIGHT_EVAL_TEMPLATE) {
  const manifestPath =
    process.env.GRAPHSPOTLIGHT_EVAL_SEED ??
    path.join(work, 'baseline', 'manifest.json')
  const baseline = JSON.parse(await readFile(manifestPath, 'utf8'))
  assert.equal(baseline.revision, revision)
  assert.equal(baseline.model, model)
  assert.equal(baseline.version, version)
  provenance = baseline.provenance
  const manifest = JSON.parse(
    await readFile(path.join(template, 'package.json'), 'utf8')
  )
  for (const { name, sha256 } of provenance) {
    const tarball = path.join(
      template,
      manifest.dependencies[name].slice('file:'.length)
    )
    assert.equal(
      createHash('sha256')
        .update(await readFile(tarball))
        .digest('hex'),
      sha256
    )
  }
} else {
  const packInputs = [
    'packages',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'tsconfig.base.json',
    'tsconfig.json',
    'tsconfig.packages.json',
    'scripts',
    ':(exclude)scripts/agent-eval'
  ]
  await exec('git', ['diff', '--exit-code', revision, '--', ...packInputs], {
    cwd: root
  }).catch(() => {
    throw new Error(
      'Pack inputs differ from ' +
        revision +
        '. Use a matching checkout or verified template.'
    )
  })
  const untracked = await exec(
    'git',
    ['ls-files', '--others', '--exclude-standard', '--', ...packInputs],
    { cwd: root }
  )
  assert.equal(
    untracked.stdout.trim(),
    '',
    'Pack inputs include untracked files'
  )
  provenance = await withPackedConsumer(
    root,
    async ({ consumer, artifacts }) => {
      await mkdir(template)
      await cp(
        path.join(consumer, 'node_modules'),
        path.join(template, 'node_modules'),
        {
          recursive: true,
          verbatimSymlinks: true
        }
      )
      const packed = JSON.parse(
        await readFile(path.join(consumer, 'package.json'), 'utf8')
      )
      await mkdir(path.join(template, 'preview'))
      const dependencies = {}
      const sums = []
      for (const name of family) {
        const from = packed.dependencies[name].slice('file:'.length)
        const filename = path.basename(from)
        await cp(from, path.join(template, 'preview', filename))
        dependencies[name] = 'file:preview/' + filename
        sums.push(
          artifacts.find((item) => item.name === name).sha256 + '  ' + filename
        )
      }
      await writeFile(
        path.join(template, 'preview', 'SHA256SUMS'),
        sums.join('\n') + '\n'
      )
      for (const name of [
        'react',
        'react-dom',
        '@types/react',
        '@types/react-dom',
        'typescript',
        'vite'
      ]) {
        const manifest = JSON.parse(
          await readFile(
            path.join(template, 'node_modules', name, 'package.json'),
            'utf8'
          )
        )
        dependencies[name] = manifest.version
      }
      await emitFile(template, 'package.json', {
        private: true,
        type: 'module',
        dependencies,
        scripts: { check: 'tsc --noEmit && vite build --base ./' }
      })
      return artifacts.filter((artifact) => family.includes(artifact.name))
    },
    {
      packageManager: 'npm',
      npmPackedDependencies: [esbuildBinary],
      consumerDependencies: [
        ...family,
        'react',
        'react-dom',
        '@types/react',
        '@types/react-dom',
        'typescript',
        'vite',
        esbuildBinary,
        rollupBinary
      ],
      extraDependencies: [
        { name: 'vite', from: root },
        { name: esbuildBinary, from: esbuild },
        { name: rollupBinary, from: rollup }
      ]
    }
  )
}
const metadata = {
  phase,
  revision,
  version,
  model,
  effort: 'medium',
  node: process.version,
  template,
  candidateSha256:
    candidate === null
      ? null
      : createHash('sha256').update(candidate).digest('hex'),
  platform: process.platform + '-' + process.arch,
  fixtureSha256: createHash('sha256')
    .update(await readFile(new URL('./fixture.mjs', import.meta.url)))
    .digest('hex'),
  prompts,
  sandbox,
  provenance
}
await emitFile(output, 'manifest.json', metadata)
const roles =
  phase === 'entry'
    ? ['contributor']
    : phase === 'offline'
      ? ['consumer']
      : ['contributor', 'consumer']
const cases =
  phase === 'handoff'
    ? ['resume']
    : phase === 'baseline'
      ? scenarios
      : ['first', 'panel', 'diagnose']
const selector = process.env.GRAPHSPOTLIGHT_EVAL_CASE
const results = []
const scenarioFilter = process.env.GRAPHSPOTLIGHT_EVAL_SCENARIO
for (const scenario of cases) {
  if (scenarioFilter && scenarioFilter !== scenario) continue
  results.push(
    ...(await Promise.all(
      roles
        .filter((role) => !selector || selector === role + '-' + scenario)
        .map(async (role) => measure(await prepare(role, scenario, template)))
    ))
  )
}
await emitFile(output, 'results.json', { ...metadata, results })
process.stdout.write('Scratch workspaces: ' + space + '\n')
