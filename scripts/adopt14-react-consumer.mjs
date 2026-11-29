/* global Buffer, console, document, window */
// ADOPT-14 (#185) measurement-only baseline for packed React consumers.
//
// Packs every workspace package, installs the tarballs offline into an
// isolated consumer (shared helper, read-only), then:
//   1. bundles Vanilla/React minimal consumers with Vite and records
//      raw/minified, gzip and brotli bytes per entry, chunk and Worker,
//      plus which packages and Graphora modules land in the entry;
//   2. drives a React Profiler fixture in Chromium and counts commits and
//      component renders for hover and camera changes;
//   3. checks a consumer matrix: React 18/19 (bundle, type check, browser),
//      TypeScript 4.9 to 7.0 (type check) and Node 20/22/24 (SSR import).
//
// Usage: node scripts/adopt14-react-consumer.mjs [output-directory]
//   GRAPHORA_CHROMIUM=/path/to/chromium  use a specific Chromium build
//   ADOPT14_SKIP_MATRIX=1                skip registry installs (React 19, TS, Node)
//   ADOPT14_NODE_BINARIES=a:b:c          Node binaries for the SSR matrix
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const fixtures = fileURLToPath(new URL('./adopt14/fixtures', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? '/tmp/graphora-adopt14-react-consumer'
)
const skipMatrix = process.env.ADOPT14_SKIP_MATRIX === '1'
const REACT19 = process.env.ADOPT14_REACT19 ?? '19.3.1'
const TYPESCRIPT_VERSIONS = [
  '4.9.5',
  '5.0.4',
  '5.4.5',
  '5.9.3',
  '6.0.3',
  '7.0.2'
]
const BUNDLES = [
  'react-baseline',
  'vanilla-graph',
  'react-graph',
  'react-selector'
]
const PROFILE_MODES = ['quiet', 'hover-state', 'viewport-state', 'naive']
const REACT_PACKAGES = new Set([
  'react',
  'react-dom',
  'scheduler',
  'loose-envify',
  'js-tokens',
  '@types/react',
  '@types/react-dom',
  '@types/prop-types',
  'csstype',
  'prop-types'
])

const require = createRequire(import.meta.url)
const toolVersions = {
  node: process.version,
  vite: require('vite/package.json').version,
  rollup: require(
    require.resolve('rollup/package.json', {
      paths: [path.dirname(require.resolve('vite'))]
    })
  ).version,
  esbuild: require('esbuild/package.json').version,
  playwright: require('@playwright/test/package.json').version,
  gzip: 'node:zlib gzip level 9',
  brotli: 'node:zlib brotli quality 11'
}

await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })

const sh = (command, args, cwd, extra = {}) =>
  execFileSync(command, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '', ...extra }
  })
const tryRun = (command, args, cwd, extra) => {
  try {
    return { ok: true, output: sh(command, args, cwd, extra).trim() }
  } catch (error) {
    return {
      ok: false,
      output: `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().slice(0, 4000)
    }
  }
}

function packageOf(id) {
  const clean = id.replace(/^\0/, '').split('?')[0]
  const index = clean.lastIndexOf('/node_modules/')
  if (index < 0) return clean.includes('/fixture/') ? 'app' : 'other'
  const rest = clean.slice(index + '/node_modules/'.length).split('/')
  return rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]
}

function compressed(buffer) {
  return {
    bytes: buffer.length,
    gzip: gzipSync(buffer, { level: 9 }).length,
    brotli: brotliCompressSync(buffer, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_SIZE_HINT]: buffer.length
      }
    }).length
  }
}

/** Collects Rollup's per-module rendering so entry contents can be attributed. */
function moduleAttribution(sink) {
  return {
    name: 'adopt14-module-attribution',
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        sink.push({
          fileName: chunk.fileName,
          isEntry: chunk.isEntry,
          isDynamicEntry: chunk.isDynamicEntry,
          imports: chunk.imports,
          dynamicImports: chunk.dynamicImports,
          modules: Object.entries(chunk.modules).map(([id, module]) => ({
            id,
            renderedLength: module.renderedLength
          }))
        })
      }
    }
  }
}

async function bundleFixture(
  consumer,
  name,
  outDir,
  { profiling = false } = {}
) {
  const chunks = []
  const workerChunks = []
  await build({
    root: path.join(consumer, 'fixture', name),
    configFile: false,
    logLevel: 'warn',
    mode: 'production',
    esbuild: { jsx: 'automatic' },
    resolve: profiling
      ? { alias: { 'react-dom/client': 'react-dom/profiling' } }
      : undefined,
    plugins: [moduleAttribution(chunks)],
    worker: { plugins: () => [moduleAttribution(workerChunks)] },
    build: {
      outDir,
      emptyOutDir: true,
      manifest: true,
      target: 'es2022',
      reportCompressedSize: false
    }
  })
  return { chunks, workerChunks }
}

async function listFiles(directory, prefix = '') {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name)
    if (entry.isDirectory())
      files.push(
        ...(await listFiles(path.join(directory, entry.name), relative))
      )
    else files.push(relative)
  }
  return files.sort()
}

async function measureBundle(outDir, { chunks, workerChunks }) {
  const manifest = JSON.parse(
    await readFile(path.join(outDir, '.vite/manifest.json'), 'utf8')
  )
  const manifestFiles = new Map(
    Object.values(manifest).map((item) => [item.file, item])
  )
  const entry = Object.values(manifest).find((item) => item.isEntry)
  const startup = new Set()
  const visit = (key) => {
    const item = manifest[key]
    if (!item || startup.has(item.file)) return
    startup.add(item.file)
    for (const css of item.css ?? []) startup.add(css)
    for (const child of item.imports ?? []) visit(child)
  }
  visit(Object.keys(manifest).find((key) => manifest[key] === entry))
  const workerFiles = new Set(workerChunks.map((chunk) => chunk.fileName))
  const files = []
  for (const file of await listFiles(outDir)) {
    if (file.startsWith('.vite/')) continue
    const buffer = await readFile(path.join(outDir, file))
    const kind = file.endsWith('.html')
      ? 'html'
      : startup.has(file)
        ? file === entry.file
          ? 'entry'
          : 'startup-chunk'
        : manifestFiles.get(file)?.isDynamicEntry
          ? 'lazy-chunk'
          : workerFiles.has(
                path.posix.basename(file).replace(/^assets\//, '')
              ) || /worker/i.test(file)
            ? 'worker'
            : manifestFiles.has(file)
              ? 'lazy-chunk'
              : 'asset'
    files.push({ file, kind, ...compressed(buffer) })
  }
  const sum = (kinds) =>
    files
      .filter((file) => kinds.includes(file.kind))
      .reduce(
        (total, file) => ({
          bytes: total.bytes + file.bytes,
          gzip: total.gzip + file.gzip,
          brotli: total.brotli + file.brotli
        }),
        { bytes: 0, gzip: 0, brotli: 0 }
      )
  const entryChunk = chunks.find((chunk) => chunk.fileName === entry.file)
  const byPackage = new Map()
  for (const chunk of chunks.filter((chunk) => startup.has(chunk.fileName)))
    for (const module of chunk.modules) {
      const name = packageOf(module.id)
      const group = byPackage.get(name) ?? { renderedLength: 0, modules: 0 }
      group.renderedLength += module.renderedLength
      if (module.renderedLength > 0) group.modules += 1
      byPackage.set(name, group)
    }
  const packages = []
  for (const [name, group] of [...byPackage].sort(
    (a, b) => b[1].renderedLength - a[1].renderedLength
  ))
    packages.push({
      package: name,
      modules: group.modules,
      // Rollup's rendered length before minification: a share, not shipped bytes.
      renderedBytes: group.renderedLength
    })
  const graphoraModules = (entryChunk?.modules ?? [])
    .filter((module) => packageOf(module.id).startsWith('@graphspotlight/'))
    .filter((module) => module.renderedLength > 0)
    .map((module) => {
      const name = packageOf(module.id)
      const file = module.id.split(`${name}/`).pop()
      return { module: `${name}/${file}`, renderedBytes: module.renderedLength }
    })
    .sort((a, b) => b.renderedBytes - a.renderedBytes)
  return {
    files,
    totals: {
      startup: sum(['entry', 'startup-chunk']),
      lazy: sum(['lazy-chunk']),
      workers: sum(['worker']),
      html: sum(['html'])
    },
    startupPackages: packages,
    entryGraphoraModules: graphoraModules,
    workerModules: workerChunks.map((chunk) => ({
      fileName: chunk.fileName,
      packages: [
        ...new Set(chunk.modules.map((module) => packageOf(module.id)))
      ]
    }))
  }
}

function serve(directory) {
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css'
  }
  const server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(
      new URL(request.url, 'http://x').pathname
    )
    const file = path.join(
      directory,
      pathname.endsWith('/') ? `${pathname}index.html` : pathname
    )
    try {
      assert(file.startsWith(directory))
      const body = await readFile(file)
      response.writeHead(200, {
        'content-type': types[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store'
      })
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, origin: `http://127.0.0.1:${server.address().port}` })
    )
  )
}

async function openReady(browser, url) {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', async (response) => {
    const body = await response.body().catch(() => Buffer.alloc(0))
    requests.push({ url: new URL(response.url()).pathname, bytes: body.length })
  })
  await page.goto(url)
  try {
    await page.waitForFunction(
      () => document.body.dataset.ready === 'true',
      null,
      {
        timeout: 20_000
      }
    )
  } catch (error) {
    throw new Error(`${url} never became ready: ${errors.join(' | ')}`, {
      cause: error
    })
  }
  await page.waitForTimeout(150)
  const nonblank = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    if (!canvas) return false
    const context = canvas.getContext('2d')
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let painted = 0
    for (let index = 3; index < data.length; index += 4)
      if (data[index] > 0) painted++
    return painted > 100
  })
  return { page, errors, requests: [...requests], nonblank }
}

/** Interaction script shared by every profiler mode, all through real pointer input. */
async function profileMode(browser, origin, mode) {
  const { page, errors, nonblank } = await openReady(
    browser,
    `${origin}/index.html?mode=${mode}`
  )
  const box = await page.locator('.graph').boundingBox()
  const reset = () => page.evaluate(() => window.adopt14.reset())
  const snapshot = () =>
    page.evaluate(() =>
      JSON.parse(
        JSON.stringify({
          renders: window.adopt14.renders,
          commits: window.adopt14.commits
        })
      )
    )
  const scenarios = {}

  // Hover: visit 8 nodes, 12 pointer moves inside each node, and one move to
  // empty canvas between nodes. 8 node targets + 8 empty targets.
  await page.mouse.move(box.x + 2, box.y + 2)
  await reset()
  const points = (await page.evaluate(() => window.adopt14.points())).slice(
    1,
    9
  )
  let hoverMoves = 0
  let hoverTargets = 0
  for (const point of points) {
    for (let step = 0; step < 12; step++) {
      await page.mouse.move(
        point.x + (step % 4) - 1.5,
        point.y + Math.floor(step / 4) - 1
      )
      hoverMoves++
    }
    hoverTargets++
    await page.mouse.move(
      box.x + box.width / 2 + 20,
      box.y + box.height / 2 + 20
    )
    hoverMoves++
    hoverTargets++
  }
  await page.waitForTimeout(100)
  scenarios.hover = {
    pointerMoves: hoverMoves,
    targetChanges: hoverTargets,
    ...(await snapshot())
  }

  // Camera, wheel: 20 wheel ticks over empty canvas.
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 20)
  await page.waitForTimeout(50)
  await reset()
  for (let tick = 0; tick < 20; tick++) {
    await page.mouse.wheel(0, tick < 10 ? -60 : 60)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(100)
  scenarios.wheelZoom = { wheelTicks: 20, ...(await snapshot()) }

  // Camera, drag pan from an empty corner: 40 moves.
  await page.mouse.move(box.x + 12, box.y + 12)
  await page.waitForTimeout(50)
  await reset()
  await page.mouse.down()
  for (let step = 1; step <= 40; step++)
    await page.mouse.move(box.x + 12 + step * 4, box.y + 12 + step * 2)
  await page.mouse.up()
  await page.waitForTimeout(100)
  scenarios.dragPan = { pointerMoves: 40, ...(await snapshot()) }

  // Control: one node click changes app-owned selection, which should render
  // the details panel exactly once per change in every mode.
  await page.mouse.move(box.x + 6, box.y + box.height - 6)
  await page.evaluate(() => window.adopt14.setZoom(1))
  await page.waitForTimeout(100)
  const target = (await page.evaluate(() => window.adopt14.points()))[3]
  await reset()
  await page.mouse.click(target.x, target.y)
  await page.waitForTimeout(100)
  scenarios.selectNode = {
    clicks: 1,
    details: await page.locator('#details').textContent(),
    ...(await snapshot())
  }
  await page.close()
  return { mode, nonblank, errors, scenarios }
}

async function browserChecks(browser, consumer, label, report) {
  const results = { bundles: {}, profiler: {} }
  for (const name of BUNDLES) {
    const directory = path.join(output, label, 'dist', name)
    const { server, origin } = await serve(directory)
    try {
      const { page, errors, requests, nonblank } = await openReady(
        browser,
        `${origin}/index.html`
      )
      await page.close()
      results.bundles[name] = {
        nonblank,
        errors,
        requests: requests.length,
        startupTransferBytes: requests.reduce(
          (total, item) => total + item.bytes,
          0
        ),
        requestPaths: requests.map((item) => item.url)
      }
      if (name !== 'react-baseline')
        assert(nonblank, `${label}/${name} drew a blank canvas`)
      assert.deepEqual(errors, [], `${label}/${name} logged errors`)
    } finally {
      server.close()
    }
  }
  const { server, origin } = await serve(
    path.join(output, label, 'dist', 'react-profiler')
  )
  try {
    for (const mode of PROFILE_MODES) {
      const result = await profileMode(browser, origin, mode)
      assert(result.nonblank, `${label} profiler ${mode} blank`)
      assert.deepEqual(result.errors, [], `${label} profiler ${mode} errors`)
      results.profiler[mode] = result
    }
  } finally {
    server.close()
  }
  report.browser = results
  return results
}

async function measureConsumer(consumer, label) {
  const report = { label, bundles: {} }
  for (const name of [...BUNDLES, 'react-profiler']) {
    const outDir = path.join(output, label, 'dist', name)
    const collected = await bundleFixture(consumer, name, outDir, {
      profiling: name === 'react-profiler'
    })
    report.bundles[name] = await measureBundle(outDir, collected)
  }
  return report
}

function installedVersions(consumer) {
  const read = (name) => {
    try {
      return JSON.parse(
        execFileSync(
          'node',
          ['-p', `JSON.stringify(require('${name}/package.json'))`],
          {
            cwd: consumer,
            encoding: 'utf8'
          }
        )
      ).version
    } catch {
      return null
    }
  }
  return Object.fromEntries(
    [
      'react',
      'react-dom',
      '@types/react',
      '@types/react-dom',
      'typescript'
    ].map((name) => [name, read(name)])
  )
}

async function writeTypecheckProject(consumer) {
  await writeFile(
    path.join(consumer, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'Bundler',
          jsx: 'react-jsx',
          types: []
        },
        include: ['fixture/**/*.ts', 'fixture/**/*.tsx']
      },
      null,
      2
    )
  )
  await writeFile(
    path.join(consumer, 'tsconfig.node.json'),
    JSON.stringify(
      {
        compilerOptions: {
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          target: 'ES2022',
          lib: ['ES2022', 'DOM'],
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          jsx: 'react-jsx',
          types: []
        },
        files: ['ssr.mts']
      },
      null,
      2
    )
  )
  // Typed twin of ssr.mjs, checked under NodeNext resolution.
  await writeFile(
    path.join(consumer, 'ssr.mts'),
    `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { Graph, reactPackageName } from '@graphspotlight/react'
import { createGraphStore } from '@graphspotlight/core'
const html: string = renderToString(createElement(Graph, { graph: { nodes: [{ id: 'a' }], edges: [] } }))
const store = createGraphStore({ nodes: [{ id: 'a' }], edges: [] })
console.log(reactPackageName, html.length, store.snapshot().nodes.length)
`
  )
}

async function typecheckMatrix(consumer, scratch) {
  const results = []
  const local = tryRun(
    process.execPath,
    ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
    consumer
  )
  results.push({
    typescript: `${installedVersions(consumer).typescript} (installed)`,
    bundler: local
  })
  if (skipMatrix) return results
  for (const version of TYPESCRIPT_VERSIONS) {
    const prefix = path.join(scratch, `typescript-${version}`)
    await mkdir(prefix, { recursive: true })
    const install = tryRun(
      'npm',
      [
        'install',
        '--prefix',
        prefix,
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
        `typescript@${version}`
      ],
      prefix
    )
    if (!install.ok) {
      results.push({ typescript: version, install })
      continue
    }
    const tsc = path.join(prefix, 'node_modules/typescript/bin/tsc')
    results.push({
      typescript: version,
      bundler: tryRun(process.execPath, [tsc, '-p', 'tsconfig.json'], consumer),
      nodeNext: tryRun(
        process.execPath,
        [tsc, '-p', 'tsconfig.node.json'],
        consumer
      )
    })
  }
  return results
}

async function nodeMatrix(consumer) {
  await writeFile(
    path.join(consumer, 'ssr.mjs'),
    `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { Graph, reactPackageName } from '@graphspotlight/react'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
const html = renderToString(createElement(Graph, { graph: { nodes: [{ id: 'a' }], edges: [] }, ariaLabel: 'SSR' }))
if (!html.includes('aria-label="SSR"')) throw new Error('SSR markup missing: ' + html)
const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e', source: 'a', target: 'b' }] })
const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] }, layout: createCircularLayout() })
await engine.runLayout()
const placed = engine.snapshot().nodes.every((node) => Number.isFinite(node.position.x))
if (!placed) throw new Error('Headless layout did not place nodes')
engine.destroy()
console.log(JSON.stringify({ package: reactPackageName, ssrBytes: html.length, nodes: store.snapshot().nodes.length }))
`
  )
  const binaries = (process.env.ADOPT14_NODE_BINARIES ?? process.execPath)
    .split(':')
    .filter(Boolean)
  return binaries.map((binary) => ({
    node: tryRun(binary, ['--version'], consumer).output,
    result: tryRun(binary, ['ssr.mjs'], consumer)
  }))
}

async function react19Consumer(consumer, scratch) {
  const target = path.join(scratch, 'consumer-react19')
  await mkdir(target, { recursive: true })
  const manifest = JSON.parse(
    await readFile(path.join(consumer, 'package.json'), 'utf8')
  )
  const workspace = await readFile(
    path.join(consumer, 'pnpm-workspace.yaml'),
    'utf8'
  )
  const { overrides } = JSON.parse(workspace)
  const keep = (name) => !REACT_PACKAGES.has(name)
  const dependencies = Object.fromEntries(
    Object.entries(manifest.dependencies).filter(([name]) => keep(name))
  )
  Object.assign(dependencies, {
    react: REACT19,
    'react-dom': REACT19,
    '@types/react': '^19.2.0',
    '@types/react-dom': '^19.2.0'
  })
  await writeFile(
    path.join(target, 'package.json'),
    JSON.stringify({ ...manifest, dependencies }, null, 2)
  )
  await writeFile(
    path.join(target, 'pnpm-workspace.yaml'),
    JSON.stringify({
      packages: ['.'],
      overrides: Object.fromEntries(
        Object.entries(overrides).filter(([name]) => keep(name))
      )
    })
  )
  sh(
    'pnpm',
    ['install', '--ignore-scripts', '--config.minimum-release-age=0'],
    target
  )
  await cp(path.join(consumer, 'fixture'), path.join(target, 'fixture'), {
    recursive: true
  })
  return target
}

const report = {
  issue: '#185 ADOPT-14',
  generatedAt: new Date().toISOString(),
  revision: sh('git', ['rev-parse', 'HEAD'], root).trim(),
  dirty: sh('git', ['status', '--porcelain'], root).trim() !== '',
  toolVersions,
  consumers: []
}

await withPackedConsumer(
  root,
  async ({ consumer, artifacts, versionChecks, installation }) => {
    report.artifacts = artifacts.map(({ name, version, bytes, sha256 }) => ({
      name,
      version,
      bytes,
      sha256
    }))
    report.versionChecks = versionChecks
    report.installation = installation
    await cp(fixtures, path.join(consumer, 'fixture'), { recursive: true })
    await writeTypecheckProject(consumer)
    const scratch = path.join(path.dirname(consumer), 'adopt14')
    await mkdir(scratch, { recursive: true })
    const browser = await chromium.launch(
      process.env.GRAPHORA_CHROMIUM
        ? { executablePath: process.env.GRAPHORA_CHROMIUM }
        : {}
    )
    report.toolVersions.chromium = browser.version()
    try {
      const targets = [{ label: 'react18', directory: consumer }]
      if (!skipMatrix)
        targets.push({
          label: 'react19',
          directory: await react19Consumer(consumer, scratch)
        })
      for (const { label, directory } of targets) {
        if (label !== 'react18') {
          await writeTypecheckProject(directory)
        }
        const measured = await measureConsumer(directory, label)
        measured.versions = installedVersions(directory)
        await browserChecks(browser, directory, label, measured)
        measured.node = await nodeMatrix(directory)
        measured.typescript =
          label === 'react18'
            ? await typecheckMatrix(directory, scratch)
            : [
                {
                  typescript: `${measured.versions.typescript ?? 'workspace'} (installed)`,
                  bundler: tryRun(
                    process.execPath,
                    [
                      measured.versions.typescript
                        ? 'node_modules/typescript/bin/tsc'
                        : path.join(root, 'node_modules/typescript/bin/tsc'),
                      '-p',
                      'tsconfig.json'
                    ],
                    directory
                  )
                }
              ]
        report.consumers.push(measured)
      }
    } finally {
      await browser.close()
    }
  }
)

// Compact summary for the evidence document.
const lines = []
for (const consumer of report.consumers) {
  lines.push(`## ${consumer.label} (react ${consumer.versions.react})`)
  const baseline = consumer.bundles['react-baseline'].totals.startup
  const graphShare = consumer.bundles['react-graph'].totals.startup
  consumer.graphoraShareOfReactGraph = {
    bytes: graphShare.bytes - baseline.bytes,
    gzip: graphShare.gzip - baseline.gzip,
    brotli: graphShare.brotli - baseline.brotli
  }
  lines.push(
    `graphora share of react-graph (minus react-baseline): ${JSON.stringify(consumer.graphoraShareOfReactGraph)}`
  )
  for (const [name, bundle] of Object.entries(consumer.bundles)) {
    const { startup, workers, lazy } = bundle.totals
    lines.push(
      `${name}: startup ${startup.bytes}/${startup.gzip}/${startup.brotli}, lazy ${lazy.bytes}, workers ${workers.bytes} (${bundle.files.filter((file) => file.kind === 'worker').length})`
    )
  }
  for (const [mode, result] of Object.entries(consumer.browser.profiler)) {
    const cells = Object.entries(result.scenarios).map(([scenario, value]) => {
      const commits = Object.entries(value.commits)
        .map(([id, entry]) => `${id}:${entry.update}/${entry.ms.toFixed(1)}ms`)
        .join(' ')
      const renders = Object.entries(value.renders)
        .map(([id, total]) => `${id}=${total}`)
        .join(' ')
      return `${scenario}[commits ${commits || '-'}; renders ${renders || '-'}]`
    })
    lines.push(`profiler ${mode}: ${cells.join(' ')}`)
  }
  lines.push(
    `node: ${consumer.node.map((item) => `${item.node} ${item.result.ok ? 'ok' : 'FAIL'}`).join(', ')}`
  )
  lines.push(
    `typescript: ${consumer.typescript.map((item) => `${item.typescript} bundler=${item.bundler?.ok ?? 'n/a'} nodeNext=${item.nodeNext?.ok ?? 'n/a'}`).join(', ')}`
  )
}
await writeFile(
  path.join(output, 'report.json'),
  JSON.stringify(report, null, 2) + '\n'
)
await writeFile(path.join(output, 'summary.txt'), lines.join('\n') + '\n')
console.log(lines.join('\n'))

// Matrix gate: every checked combination must pass, except TypeScript 4.9 with
// moduleResolution Bundler, which that compiler does not implement.
const failures = []
for (const consumer of report.consumers) {
  for (const item of consumer.node)
    if (!item.result.ok) failures.push(`${consumer.label} node ${item.node}`)
  for (const item of consumer.typescript) {
    const legacy = item.typescript.startsWith('4.')
    if (item.install && !item.install.ok)
      failures.push(`${consumer.label} install typescript ${item.typescript}`)
    if (item.bundler && item.bundler.ok === legacy)
      failures.push(`${consumer.label} typescript ${item.typescript} bundler`)
    if (item.nodeNext && !item.nodeNext.ok)
      failures.push(`${consumer.label} typescript ${item.typescript} nodeNext`)
  }
}
if (failures.length > 0) {
  console.error(`Consumer matrix failed: ${failures.join(', ')}`)
  process.exitCode = 1
}
console.log(`\nReport: ${path.join(output, 'report.json')}`)
