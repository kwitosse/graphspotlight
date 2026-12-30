import { spawn } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'

/**
 * Import-side-effect contract for package manifests (PERF-09 #130).
 *
 * `false` declares that removing an unused import of any emitted module is
 * safe. An array lists the only emitted files whose evaluation is intended to
 * have an effect: worker entries that install their message handler. Packages
 * without an entry keep the bundler default and must not declare the field.
 * `export-browser` is a Node/Chromium job package with CLI and IIFE bundle
 * entries, so it stays undeclared.
 */
const contract = {
  core: false,
  engine: false,
  renderer: false,
  layouts: [
    './dist/force-worker.js',
    './dist/simulation-worker.js',
    './dist/hierarchical-worker.js',
    './dist/incremental-worker.js'
  ],
  interactions: false,
  react: false,
  vue: false,
  angular: false,
  analytics: false,
  'adapter-csv': false,
  'adapter-diagram': false,
  'adapter-gexf': false,
  'adapter-graphml': false,
  'adapter-graphology': false,
  'adapter-maplibre': false,
  'adapter-neo4j': false,
  'event-timeline': false,
  'layer-density': false,
  'layer-minimap': false,
  'layout-elk': false,
  'layout-webgl': false,
  'renderer-webgl': false,
  editing: false,
  spatial: false,
  // Starts a layout when a worker loads it.
  standalone: ['./dist/graphspotlight.js'],
  svelte: false
}

// Node cannot import Svelte components without compiling them first.
const loaders = {
  svelte: new URL(
    './framework-artifact-fixtures/svelte-loader.mjs',
    import.meta.url
  ).href
}

// Peer dependencies that write their own globals when they load. The app loads
// them anyway, so the probe imports them before it starts to observe. Angular
// packages are compiled by the app's build, or by this compiler without one.
const frameworks = {
  vue: ['vue'],
  angular: ['@angular/compiler', '@angular/core']
}

/** Return the declared manifest value, or undefined for undeclared packages. */
export function packageSideEffects(folder) {
  return Object.hasOwn(contract, folder) ? contract[folder] : undefined
}

/** Emitted JavaScript modules that the contract declares free of effects. */
export async function declaredPureModules(root, folder) {
  const declared = packageSideEffects(folder)
  if (declared === undefined) return []
  const effectful = new Set(
    (declared || []).map((file) => path.join(root, 'packages', folder, file))
  )
  const files = []
  const walk = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) await walk(file)
      else if (
        entry.name.endsWith('.js') &&
        !entry.name.endsWith('.test.js') &&
        !effectful.has(file)
      )
        files.push(file)
    }
  }
  await walk(path.join(root, 'packages', folder, 'dist'))
  return files.sort()
}

// Runs in a fresh Node process. Each module is imported in sorted order and
// any global mutation, scheduled work, listener or console output observed
// during its evaluation (including dependencies it imports first) is reported.
const marker = '@@graphora-side-effect-findings@@'
const probe = `
const marker = ${JSON.stringify(marker)}
const files = JSON.parse(process.argv[1])
if (process.argv[3]) (await import('node:module')).register(process.argv[3])
for (const name of JSON.parse(process.argv[2])) await import(name)
const calls = []
const spy = (owner, name, label = name) => {
  const original = owner[name]
  if (typeof original !== 'function') return
  owner[name] = function (...args) {
    calls.push(label)
    return original.apply(this, args)
  }
}
for (const name of ['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'fetch', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'postMessage'])
  spy(globalThis, name)
for (const name of ['log', 'info', 'warn', 'error', 'debug'])
  spy(console, name, 'console.' + name)
for (const name of ['on', 'once', 'addListener', 'emitWarning'])
  spy(process, name, 'process.' + name)
// Browser-only installers are recorded instead of failing the import.
for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent', 'postMessage'])
  if (typeof globalThis[name] !== 'function') globalThis[name] = () => calls.push(name)
globalThis.requestAnimationFrame = () => (calls.push('requestAnimationFrame'), 0)
globalThis.customElements = { define: () => calls.push('customElements.define') }
const watched = { globalThis, Object, 'Object.prototype': Object.prototype, Array, 'Array.prototype': Array.prototype, 'Function.prototype': Function.prototype, 'String.prototype': String.prototype, 'Number.prototype': Number.prototype, 'Map.prototype': Map.prototype, 'Set.prototype': Set.prototype, 'WeakMap.prototype': WeakMap.prototype, 'Promise.prototype': Promise.prototype, 'Error.prototype': Error.prototype, 'EventTarget.prototype': EventTarget.prototype, Math, JSON, Reflect, Symbol, Promise }
// Node creates its fetch dispatcher symbol lazily; it is runtime-owned state.
const runtimeOwned = (key) => typeof key === 'symbol' && String(key.description).startsWith('undici.')
const snapshot = () => new Map(Object.entries(watched).map(([name, owner]) => [name, new Map(Reflect.ownKeys(owner).filter((key) => !runtimeOwned(key)).map((key) => [key, Object.getOwnPropertyDescriptor(owner, key)]))]))
const same = (a, b) => Object.is(a.value, b.value) && a.get === b.get && a.set === b.set && a.writable === b.writable && a.configurable === b.configurable && a.enumerable === b.enumerable
const findings = []
let before = snapshot()
for (const file of files) {
  calls.length = 0
  try {
    await import(new URL('file://' + file).href)
  } catch (error) {
    findings.push({ file, effect: 'import failed: ' + String(error?.message ?? error).split('\\n')[0] })
    continue
  }
  const after = snapshot()
  for (const [name, keys] of after) {
    const previous = before.get(name)
    for (const [key, descriptor] of keys) {
      const old = previous.get(key)
      if (old === undefined) findings.push({ file, effect: 'added ' + name + '.' + String(key) })
      else if (!same(old, descriptor)) findings.push({ file, effect: 'changed ' + name + '.' + String(key) })
    }
    for (const key of previous.keys()) if (!keys.has(key)) findings.push({ file, effect: 'removed ' + name + '.' + String(key) })
  }
  for (const call of new Set(calls)) findings.push({ file, effect: 'called ' + call })
  before = after
}
process.stdout.write('\\n' + marker + JSON.stringify(findings))
`

function runProbe(files, cwd, preload = [], loader = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        probe,
        JSON.stringify(files),
        JSON.stringify(preload),
        loader
      ],
      { cwd, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`Side-effect probe failed: ${stderr}`))
      else
        resolve(
          JSON.parse(stdout.slice(stdout.lastIndexOf(marker) + marker.length))
        )
    })
  })
}

/**
 * Evaluate every module that the contract declares pure in an instrumented
 * Node realm, one process per package. Returns findings and the module count.
 */
export async function inspectImportSideEffects(root) {
  const findings = []
  let modules = 0
  for (const folder of (await readdir(path.join(root, 'packages'))).sort()) {
    const files = await declaredPureModules(root, folder)
    if (files.length === 0) continue
    modules += files.length
    for (const finding of await runProbe(
      files,
      path.join(root, 'packages', folder),
      frameworks[folder],
      loaders[folder]
    ))
      findings.push({ ...finding, file: path.relative(root, finding.file) })
  }
  return { modules, findings }
}

/** Check manifests and worker entries against the contract. */
export async function checkSideEffectManifests(root) {
  const problems = []
  for (const folder of (await readdir(path.join(root, 'packages'))).sort()) {
    let manifest
    try {
      manifest = JSON.parse(
        await readFile(
          path.join(root, 'packages', folder, 'package.json'),
          'utf8'
        )
      )
    } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
    const expected = packageSideEffects(folder)
    if (JSON.stringify(manifest.sideEffects) !== JSON.stringify(expected))
      problems.push(
        `${folder}: sideEffects ${JSON.stringify(manifest.sideEffects)} != ${JSON.stringify(expected)}`
      )
    for (const file of expected || []) {
      const source = path
        .join(root, 'packages', folder, file)
        .replace(`${path.sep}dist${path.sep}`, `${path.sep}src${path.sep}`)
        .replace(/\.js$/, '.ts')
      try {
        await readFile(source)
      } catch {
        problems.push(
          `${folder}: declared side-effect entry ${file} has no source`
        )
      }
    }
  }
  return problems
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const problems = await checkSideEffectManifests(root)
  const { modules, findings } = await inspectImportSideEffects(root)
  process.stdout.write(
    JSON.stringify({ modules, problems, findings }, null, 2) + '\n'
  )
  if (problems.length || findings.length) process.exitCode = 1
}
