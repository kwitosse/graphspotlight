// Lines of code and script time of ten typical customizations. See README.md.
//
//   node benchmarks/sota/customizations.mjs --out before.json
//   node benchmarks/sota/customizations.mjs --base ../other-checkout
//
// `--base` measures the built packages of another checkout in turns with these.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'

import * as esbuild from 'esbuild'

import { workspacePackages } from './build-pages.mjs'
import { countLines } from './count-lines.mjs'
import { summarize } from './timing.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const { chromium } = createRequire(
  new URL('../../package.json', import.meta.url)
)('@playwright/test')

const { values: options } = parseArgs({
  options: {
    base: { type: 'string' },
    nodes: { type: 'string', default: '10000' },
    frames: { type: 'string', default: '20' },
    rounds: { type: 'string', default: '2' },
    /** Names of customizations and actions, separated by commas. */
    only: { type: 'string' },
    actions: { type: 'string', default: 'pan,zoom,pan-near,hover,update' },
    /** `webgl` measures those that it can draw: 1 to 5. */
    renderer: { type: 'string', default: 'canvas' },
    out: { type: 'string' }
  }
})
const lines = countLines(
  await readFile(path.join(here, 'browser/customizations.ts'), 'utf8')
)
const names = ['plain', ...Object.keys(lines)].filter(
  (name, index) =>
    (!options.only || options.only.split(',').includes(name)) &&
    (options.renderer === 'canvas' || index <= 5)
)
const actions = options.actions.split(',')
const versions = {
  ...(options.base && { base: path.resolve(options.base, 'packages') }),
  head: path.resolve(here, '../../packages')
}

const directory = await mkdtemp(path.join(os.tmpdir(), 'customizations-'))
for (const [version, packages] of Object.entries(versions))
  await esbuild.build({
    entryPoints: [path.join(here, 'browser/customizations-page.ts')],
    outdir: path.join(directory, version),
    bundle: true,
    splitting: true,
    format: 'esm',
    minify: true,
    target: 'es2022',
    tsconfigRaw: {},
    plugins: [workspacePackages(packages)],
    logLevel: 'error'
  })
const server = createServer(async (request, response) => {
  if (request.url.endsWith('.html'))
    return response.writeHead(200, { 'content-type': 'text/html' })
      .end(`<!doctype html><meta charset="utf-8"><title>Customizations</title>
<style>body{margin:0}#graph{width:1280px;height:800px}</style>
<div id="graph"></div><script type="module" src="customizations-page.js"></script>`)
  const file = path.join(
    directory,
    request.url.startsWith('/base/') ? 'base' : 'head',
    path.basename(request.url)
  )
  const body = await readFile(file).catch(() => null)
  response
    .writeHead(body ? 200 : 404, { 'content-type': 'text/javascript' })
    .end(body)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch(
  process.env.SOTA_CHROMIUM ? { executablePath: process.env.SOTA_CHROMIUM } : {}
)
const samples = {}
try {
  for (let round = 0; round < Number(options.rounds); round++)
    for (const name of names)
      for (const version of Object.keys(versions)) {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 800 }
        })
        const errors = []
        page.on('pageerror', ({ message }) => errors.push(message))
        await page.goto(
          `http://127.0.0.1:${server.address().port}/${version}/index.html`
        )
        await page.waitForFunction(() => window.mountCustomization)
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Performance.enable')
        const busy = async () => {
          const { metrics } = await cdp.send('Performance.getMetrics')
          return metrics.find((m) => m.name === 'TaskDuration').value * 1000
        }
        await page.evaluate(
          async ([customization, count, renderer]) => {
            window.mounted = await window.mountCustomization(
              customization,
              count,
              renderer
            )
          },
          [name, Number(options.nodes), options.renderer]
        )
        const frames = Number(options.frames)
        const known = ((samples[version] ??= {})[name] ??= {})
        for (const action of actions) {
          const before = await busy()
          const times = await page.evaluate(
            ([a, n]) => window.mounted.play(a, n),
            [action, frames]
          )
          known[action] ??= { times: [], busy: [] }
          known[action].times.push(...times)
          // Each round plays five frames more to warm up.
          known[action].busy.push(((await busy()) - before) / (frames + 5))
        }
        await page.close()
        if (errors.length) throw new Error(`${name}: ${errors[0]}`)
      }
} finally {
  await browser.close()
  server.close()
  await rm(directory, { recursive: true })
}

const results = Object.entries(samples).flatMap(([version, byName]) =>
  Object.entries(byName).map(([name, byAction]) => ({
    version,
    name,
    lines: lines[name] ?? 0,
    script: Object.fromEntries(
      Object.entries(byAction).map(([action, { times, busy }]) => {
        const { median, p95 } = summarize(times)
        return [
          action,
          {
            median: round(median),
            p95: round(p95),
            busy: round(summarize(busy).median),
            times
          }
        ]
      })
    )
  }))
)
if (options.out)
  await writeFile(
    options.out,
    `${JSON.stringify(
      {
        date: new Date().toISOString(),
        node: process.version,
        cpu: os.cpus()[0]?.model,
        nodes: Number(options.nodes),
        renderer: options.renderer,
        results
      },
      (_, value) => (typeof value === 'number' ? round(value) : value)
    )}\n`
  )
process.stdout.write(
  [
    `| Version | Customization | Lines | ${actions.join(' | ')} |`,
    `| --- | --- | ---: | ${actions.map(() => '---:').join(' | ')} |`,
    ...results.map(
      ({ version, name, lines: count, script }) =>
        `| ${version} | ${name} | ${count || ''} | ${actions
          .map(
            (action) =>
              `${script[action].median} (${script[action].p95}) ${script[action].busy}`
          )
          .join(' | ')} |`
    ),
    '',
    'Script time per frame in ms, median (p95), then all work of the main thread.',
    'Without a graphics card that includes painting. A frame with very many',
    'drawing commands paints within the script.',
    ''
  ].join('\n')
)

function round(value) {
  return Number(value.toFixed(2))
}
