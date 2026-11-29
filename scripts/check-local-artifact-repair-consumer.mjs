import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  readFile,
  writeFile,
  mkdir,
  realpath,
  readdir,
  copyFile
} from 'node:fs/promises'
import { createServer } from 'node:http'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { inspectGraphoraArtifact } from './artifact-inspection.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? '/tmp/lay13-proof/public-consumer'
)
const consumer = path.join(output, 'consumer'),
  packs = path.join(output, 'packs')
await mkdir(consumer, { recursive: true })
await mkdir(packs, { recursive: true })
assert.deepEqual(
  await readdir(consumer),
  [],
  'Consumer must start physically empty'
)
const env = {
  ...process.env,
  NODE_PATH: '',
  NODE_OPTIONS: '',
  pnpm_config_verify_deps_before_run: 'warn'
}
let step = 0
const run = (command, args, cwd = root) => {
  const log = path.join(
    output,
    `${String(++step).padStart(2, '0')}-${path.basename(command)}.log`
  )
  try {
    const stdout = execFileSync(command, args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024
    })
    return writeFile(log, stdout).then(() => stdout)
  } catch (error) {
    return writeFile(
      log,
      String(error.stdout ?? '') + '\n' + String(error.stderr ?? '')
    ).then(() => {
      throw error
    })
  }
}
const pnpm = '/tmp/graphora-toolchain/node_modules/pnpm/bin/pnpm.cjs'
const npm = '/usr/lib/node_modules/npm/bin/npm-cli.js'
const manifests = [],
  graphora = ['core', 'renderer', 'layouts', 'engine']
for (const name of graphora) {
  const folder = path.join(root, 'packages', name)
  await run(
    process.execPath,
    [pnpm, 'pack', '--pack-destination', packs],
    folder
  )
  manifests.push({
    folder,
    manifest: JSON.parse(
      await readFile(path.join(folder, 'package.json'), 'utf8')
    )
  })
}
const external = new Map()
async function collect(name, from) {
  if (name.startsWith('@graphspotlight/')) return
  let current = from,
    folder
  for (;;) {
    try {
      folder = await realpath(path.join(current, 'node_modules', name))
      break
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      const parent = path.dirname(current)
      if (parent === current) throw error
      current = parent
    }
  }
  const manifest = JSON.parse(
    await readFile(path.join(folder, 'package.json'), 'utf8')
  )
  if (external.has(manifest.name)) {
    assert.equal(external.get(manifest.name).version, manifest.version)
    return
  }
  external.set(manifest.name, { version: manifest.version, source: folder })
  await run(
    process.execPath,
    [
      npm,
      'pack',
      '--offline',
      '--ignore-scripts',
      '--pack-destination',
      packs,
      '--cache',
      path.join(output, 'pack-cache')
    ],
    folder
  )
  for (const child of Object.keys(manifest.dependencies ?? {}))
    await collect(child, folder)
}
for (const { folder, manifest } of manifests)
  for (const name of Object.keys(manifest.dependencies ?? {}))
    await collect(name, folder)
await collect('typescript', root)
const dependencies = {},
  artifacts = []
for (const filename of await readdir(packs)) {
  const tarball = path.join(packs, filename)
  const packed = JSON.parse(
    await run('tar', ['-xOf', tarball, 'package/package.json'])
  )
  const files = new Set((await run('tar', ['-tf', tarball])).trim().split('\n'))
  if (packed.name.startsWith('@graphspotlight/'))
    inspectGraphoraArtifact(packed, files, (file) =>
      execFileSync('tar', ['-xOf', tarball, file], { encoding: 'utf8' })
    )
  dependencies[packed.name] = `file:${tarball}`
  const bytes = await readFile(tarball)
  artifacts.push({
    name: packed.name,
    version: packed.version,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex')
  })
}
await writeFile(
  path.join(consumer, 'package.json'),
  JSON.stringify({ private: true, type: 'module', dependencies }, null, 2)
)
await run(
  process.execPath,
  [
    npm,
    'install',
    '--offline',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--cache',
    path.join(output, 'install-cache')
  ],
  consumer
)
await copyFile(
  path.join(root, 'scripts/local-artifact-repair-consumer.ts'),
  path.join(consumer, 'probe.ts')
)
await run(
  process.execPath,
  [
    'node_modules/typescript/bin/tsc',
    '--strict',
    '--module',
    'NodeNext',
    '--moduleResolution',
    'NodeNext',
    '--target',
    'ES2022',
    '--outDir',
    'build',
    'probe.ts'
  ],
  consumer
)
await writeFile(
  path.join(consumer, 'run.mjs'),
  "import {runLocalArtifactRepairProbe} from './build/probe.js'; console.log(JSON.stringify(await runLocalArtifactRepairProbe()));"
)
const runtime = JSON.parse(await run(process.execPath, ['run.mjs'], consumer))
const resolutions = JSON.parse(
  await run(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import{realpathSync}from'node:fs';import{fileURLToPath}from'node:url';console.log(JSON.stringify(['@graphspotlight/core','@graphspotlight/renderer','@graphspotlight/layouts','@graphspotlight/engine'].map(name=>({name,path:realpathSync(fileURLToPath(import.meta.resolve(name)))}))))"
    ],
    consumer
  )
)
for (const resolution of resolutions)
  assert.ok(
    resolution.path.startsWith(consumer + '/node_modules/'),
    resolution.path
  )
const bundle = await build({
  absWorkingDir: consumer,
  entryPoints: ['probe.ts'],
  outfile: path.join(consumer, 'probe.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  tsconfigRaw: { compilerOptions: { target: 'ES2022' } },
  metafile: true,
  logLevel: 'warning'
})
const graphoraInputs = Object.keys(bundle.metafile.inputs).filter((name) =>
  name.includes('@graphspotlight/')
)
assert.ok(graphoraInputs.length > 0)
for (const input of graphoraInputs)
  assert.ok(input.startsWith('node_modules/@graphspotlight/'), input)
await writeFile(
  path.join(output, 'browser-metafile.json'),
  JSON.stringify(bundle.metafile, null, 2)
)
await writeFile(
  path.join(consumer, 'index.html'),
  '<!doctype html><html><body style="margin:0"><div id="graph" style="width:800px;height:600px"></div><script type="module">import {runLocalArtifactRepairProbe} from "./probe.js";try{window.__LAY13_RESULT__=await runLocalArtifactRepairProbe(document.querySelector("#graph"));}catch(e){window.__LAY13_ERROR__=String(e.stack??e);}</script></body></html>'
)
const server = createServer(async (req, res) => {
  try {
    const name = req.url === '/' ? 'index.html' : req.url.slice(1)
    assert.ok(['index.html', 'probe.js'].includes(name))
    res.setHeader(
      'content-type',
      name.endsWith('.js') ? 'text/javascript' : 'text/html'
    )
    res.end(await readFile(path.join(consumer, name)))
  } catch {
    res.statusCode = 404
    res.end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
const pageErrors = []
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  const page = await browser.newPage({
    viewport: { width: 900, height: 700 },
    deviceScaleFactor: 1
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.addInitScript(() => {
    globalThis.window.__LAY13_PAINT__ = []
    const original = globalThis.CanvasRenderingContext2D.prototype.fillText
    globalThis.CanvasRenderingContext2D.prototype.fillText = function (
      text,
      x,
      y,
      ...rest
    ) {
      globalThis.window.__LAY13_PAINT__.push({ text, x, y })
      return original.call(this, text, x, y, ...rest)
    }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(
    () =>
      globalThis.window.__LAY13_RESULT__ || globalThis.window.__LAY13_ERROR__
  )
  const browserResult = await page.evaluate(async () => {
    if (globalThis.window.__LAY13_ERROR__)
      throw new Error(globalThis.window.__LAY13_ERROR__)
    const result = globalThis.window.__LAY13_RESULT__
    const box = result.measureBox,
      point = result.labelPoint
    const count = (canvas) => {
      const route = result.routePoint
      const routeData = canvas
        .getContext('2d')
        .getImageData(
          Math.round(route.x) - 3,
          Math.round(route.y) - 3,
          7,
          7
        ).data
      let routePixels = 0
      for (let i = 0; i < routeData.length; i += 4)
        if (
          (routeData[i] < 230 ||
            routeData[i + 1] < 230 ||
            routeData[i + 2] < 230) &&
          routeData[i + 3] > 0
        )
          routePixels++
      const data = canvas
        .getContext('2d')
        .getImageData(
          Math.floor(point.x - box.width / 2),
          Math.floor(point.y - box.height / 2),
          Math.ceil(box.width),
          Math.ceil(box.height)
        ).data
      let dark = 0
      for (let i = 0; i < data.length; i += 4)
        if (
          data[i] < 120 &&
          data[i + 1] < 120 &&
          data[i + 2] < 160 &&
          data[i + 3] > 0
        )
          dark++
      return { label: dark, route: routePixels }
    }
    const raster = async (url) => {
      const image = new globalThis.Image()
      image.src = url
      await image.decode()
      const canvas = globalThis.document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d').drawImage(image, 0, 0)
      return count(canvas)
    }
    const svgUrl = globalThis.URL.createObjectURL(
      new globalThis.Blob([result.svg.svg], { type: 'image/svg+xml' })
    )
    const pixels = {
      live: count(globalThis.document.querySelector('#graph canvas')),
      png: await raster(result.png.dataUrl),
      svg: await raster(svgUrl)
    }
    globalThis.URL.revokeObjectURL(svgUrl)
    const text = new globalThis.DOMParser()
      .parseFromString(result.svg.svg, 'image/svg+xml')
      .querySelector('text')
    return {
      ...result,
      pixels,
      svgTextX: Number(text.getAttribute('x')),
      svgTextY: Number(text.querySelector('tspan').getAttribute('y')),
      paint: globalThis.window.__LAY13_PAINT__.filter((p) => p.text === 'LAY13')
    }
  })
  assert.equal(browserResult.svgTextX, browserResult.labelPoint.x)
  assert.equal(
    browserResult.svgTextY,
    browserResult.labelPoint.y + browserResult.baseline
  )
  assert.equal(
    browserResult.provenance.graphVersion,
    browserResult.sourceVersion
  )
  assert.deepEqual(
    browserResult.paint.at(-1),
    { text: 'LAY13', ...browserResult.labelPoint },
    'Final PNG paint consumes the same accepted world center'
  )
  for (const sample of Object.values(browserResult.pixels)) {
    assert.ok(
      sample.label > 0 && sample.route > 0,
      JSON.stringify(browserResult.pixels)
    )
  }
  assert.deepEqual(pageErrors, [])
  await page.screenshot({ path: path.join(output, 'browser.png') })
  await writeFile(
    path.join(output, 'browser-report.json'),
    JSON.stringify(browserResult, null, 2)
  )
  const report = {
    sourceRevision: (await run('git', ['rev-parse', 'HEAD'])).trim(),
    sourceDirty: (await run('git', ['status', '--porcelain'])).trim() !== '',
    node: process.version,
    artifacts,
    external: [...external],
    resolutions,
    runtime,
    browserVersion: browser.version(),
    browserRetries: 0,
    browserPixels: browserResult.pixels,
    pageErrors,
    consumer
  }
  await writeFile(
    path.join(output, 'report.json'),
    JSON.stringify(report, null, 2)
  )
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  await new Promise((resolve) => server.close(resolve))
}
