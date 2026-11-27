import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

export const runtimeBase =
  process.env.GRAPHORA_DIAGNOSTIC_RUNTIME_REF ??
  'd82677c66e7552e709f32fa787ec97aa0b18cb84'
if (!/^[a-f0-9]{40}$/.test(runtimeBase))
  throw new Error('Diagnostic runtime ref must be a pinned full Git SHA')
export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex')
export const harnessFiles = [
  'scripts/incremental-await-diagnostic.mjs',
  'scripts/incremental-diagnostic-provenance.mjs',
  'scripts/replay-cache-lookups.mjs',
  'examples/performance/incremental-diagnostic/index.html',
  'examples/performance/incremental-diagnostic/vite.config.ts',
  'examples/performance/incremental-diagnostic/tsconfig.json',
  'examples/performance/incremental-diagnostic/src/main.ts',
  'examples/performance/incremental-diagnostic/src/trace.ts',
  'examples/performance/incremental-diagnostic/src/native-attribution.ts',
  'examples/performance/incremental-diagnostic/src/cache-accounting.ts',
  'examples/performance/incremental-diagnostic/src/cache-accounting-probe.ts'
]
export function runtimeProof(libraryRoot) {
  const root = path.resolve(libraryRoot, '..')
  const git = (args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const tree = git([
    'ls-tree',
    '-r',
    '--name-only',
    runtimeBase,
    '--',
    'graph-library/packages'
  ]).split('\n')
  const protectedFiles = tree.filter(
    (name) =>
      name.includes('/src/') ||
      name.endsWith('/package.json') ||
      name.endsWith('/tsconfig.json')
  )
  protectedFiles.push(
    ...[
      'pnpm-lock.yaml',
      'package.json',
      'tsconfig.base.json',
      'examples/vanilla/vite.config.ts',
      'examples/performance/combined-quality/src/fixture.ts',
      'examples/performance/combined-quality/src/workload.ts',
      'examples/performance/combined-quality/src/resources.ts',
      'examples/performance/combined-quality/src/neighbor-page.json',
      'examples/performance/combined-quality/src/style.css',
      'examples/performance/medium-graph/src/fixture.ts'
    ].map((name) => 'graph-library/' + name)
  )
  const changed = git([
    'diff',
    '--name-only',
    runtimeBase,
    '--',
    'graph-library/packages',
    ...protectedFiles
  ])
    .split('\n')
    .filter(
      (name) =>
        name &&
        (protectedFiles.includes(name) ||
          name.includes('/src/') ||
          name.endsWith('/package.json') ||
          name.endsWith('/tsconfig.json'))
    )
    .join('\n')
  if (changed)
    throw new Error(
      'Diagnostic requires unchanged runtime/fixture/workload: ' + changed
    )
  const sources = {}
  for (const name of protectedFiles.sort()) {
    const baseline = execFileSync('git', ['show', `${runtimeBase}:${name}`], {
      cwd: root
    })
    const bytes = readFileSync(path.join(root, name))
    if (sha256(bytes) !== sha256(baseline))
      throw new Error('Working source differs from runtime base: ' + name)
    sources[name] = sha256(bytes)
  }
  const compiled = {}
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (entry.isFile() && entry.name.endsWith('.js'))
        compiled[path.relative(libraryRoot, file)] = sha256(readFileSync(file))
    }
  }
  for (const entry of readdirSync(path.join(libraryRoot, 'packages'), {
    withFileTypes: true
  }))
    if (entry.isDirectory())
      walk(path.join(libraryRoot, 'packages', entry.name, 'dist'))
  const harness = Object.fromEntries(
    harnessFiles.map((name) => [
      name,
      sha256(readFileSync(path.join(libraryRoot, name)))
    ])
  )
  return {
    harness,
    runtimeBase,
    sourceRevision: git(['rev-parse', 'HEAD']),
    sourceDirty: Boolean(git(['status', '--porcelain'])),
    runtimeSourceTreeSha256: sha256(JSON.stringify(sources)),
    sources,
    compiled
  }
}
export function artifactProof(directory) {
  const files = {}
  function walk(root) {
    for (const entry of readdirSync(root, { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const file = path.join(root, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (entry.isFile())
        files[path.relative(directory, file)] = {
          bytes: readFileSync(file).length,
          sha256: sha256(readFileSync(file))
        }
    }
  }
  walk(directory)
  return { sha256: sha256(JSON.stringify(files)), files }
}
