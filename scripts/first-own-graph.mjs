/* global document */
/**
 * Follows a quickstart page word for word in a new project and measures it.
 *
 *   pnpm build && node scripts/first-own-graph.mjs
 *   node scripts/first-own-graph.mjs vue angular --runs 3 --out result.json
 *   node scripts/first-own-graph.mjs --starters   # examples/starters, no templates
 *   node scripts/first-own-graph.mjs --created    # npm create graphspotlight
 *
 * The page decides what happens: its commands create the app and install the
 * packages, and its files are copied. Then our records are replaced by other
 * ones. Our packages come from this checkout through a local registry, all
 * others from npm with an empty cache. The time to read, think and type is not
 * part of the result: only people can show that.
 */
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile
} from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { performance } from 'node:perf_hooks'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { promisify } from 'node:util'

const root = fileURLToPath(new URL('..', import.meta.url))
const execute = promisify(execFile)

/** What the official template of a framework calls its scripts. */
export const frameworks = {
  react: { page: 'react.md', start: ['run', 'dev'], port: '--port' },
  vue: { page: 'vue.md', start: ['run', 'dev'], port: '--port' },
  svelte: {
    page: 'svelte.md',
    start: ['run', 'dev'],
    port: '--port',
    check: ['run', 'check']
  },
  angular: { page: 'angular.md', start: ['start'], port: '--port' },
  vanilla: { page: 'vanilla.md', start: ['run', 'dev'], port: '--port' }
}

/** Records that share nothing with ours and have no positions. */
export const ownGraph = {
  nodes: [
    'Berlin',
    'Hamburg',
    'Leipzig',
    'Munich',
    'Cologne',
    'Dresden',
    'Bremen',
    'Hanover',
    'Stuttgart',
    'Nuremberg'
  ].map((label) => ({ id: label.toLowerCase(), label })),
  edges: [
    ['berlin', 'hamburg'],
    ['berlin', 'leipzig'],
    ['berlin', 'hanover'],
    ['leipzig', 'dresden'],
    ['leipzig', 'nuremberg'],
    ['nuremberg', 'munich'],
    ['nuremberg', 'stuttgart'],
    ['hanover', 'bremen'],
    ['hanover', 'cologne']
  ].map(([source, target]) => ({ id: `${source}-${target}`, source, target }))
}

/** The commands and files of a quickstart page, in the order of the page. */
export async function readPage(file) {
  const text = await readFile(file, 'utf8')
  const inline = [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1])
  const blocks = [...text.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map((match) =>
    match[1].replaceAll(/\\\n\s*/g, '').trim()
  )
  const commands = [...inline, ...blocks.flatMap((block) => block.split('\n'))]
  const create = commands.find((command) =>
    /^(npm create |npx .*\bnew\b)/.test(command)
  )
  const install = commands.find((command) =>
    /^npm install @graphspotlight/.test(command)
  )
  assert.ok(create, `${file} names no command for a new app`)
  assert.ok(install, `${file} names no install command`)
  const beforeBuild = commands.find((command) =>
    /^npx ng config /.test(command)
  )
  const files = []
  const pattern = /^`([\w./-]+)`:\n\n(?:<<< (\S+)|```\w+\n([\s\S]*?)^```$)/gm
  for (const [, target, source, code] of text.matchAll(pattern))
    files.push({
      target,
      text: source
        ? await readFile(path.resolve(path.dirname(file), source), 'utf8')
        : code
    })
  assert.ok(files.length > 0, `${file} shows no files`)
  return { create, install, files, beforeBuild }
}

/** Puts other records in place of ours. Everything around them stays. */
export function replaceGraph(text, graph = ownGraph) {
  const start = /\bgraph\b[^=\n]*= (?=\{)/.exec(text)
  assert.ok(start, 'The files hold no graph to replace')
  const from = start.index + start[0].length
  let depth = 0
  let end = from
  do {
    if (text[end] === '{') depth++
    if (text[end] === '}') depth--
    end++
  } while (depth > 0 && end < text.length)
  assert.equal(depth, 0)
  return text.slice(0, from) + JSON.stringify(graph, null, 2) + text.slice(end)
}

async function packPackages(directory) {
  const packages = new Map()
  await Promise.all(
    [
      'analytics',
      'core',
      'engine',
      'interactions',
      'event-timeline',
      'layer-minimap',
      'layouts',
      'renderer',
      'react',
      'vue',
      'svelte',
      'angular'
    ].map(async (name) => {
      const target = path.join(directory, name)
      await mkdir(target)
      await execute('pnpm', ['pack', '--pack-destination', target], {
        cwd: path.join(root, 'packages', name)
      })
      const [file] = await readdir(target)
      const bytes = await readFile(path.join(target, file))
      const { stdout } = await execute('tar', [
        '-xOf',
        path.join(target, file),
        'package/package.json'
      ])
      const manifest = JSON.parse(stdout)
      packages.set(manifest.name, { manifest, bytes })
    })
  )
  return packages
}

/** The command as npm would install it, with the starters inside. */
async function packCreate(directory) {
  await execute('npm', ['pack', '--pack-destination', directory], {
    cwd: path.join(root, 'create')
  })
  const [file] = await readdir(directory)
  await execute('tar', ['-xf', path.join(directory, file), '-C', directory])
  return path.join(directory, 'package/index.mjs')
}

/** A registry that only knows our packages. npm asks it for our scope. */
async function serveRegistry(packages) {
  const server = createServer((request, response) => {
    const name = decodeURIComponent(request.url.slice(1))
    const tarball = packages.get(name.replace(/\.tgz$/, ''))
    if (!tarball) return response.writeHead(404).end('{}')
    if (name.endsWith('.tgz')) return response.end(tarball.bytes)
    const { manifest, bytes } = tarball
    response.setHeader('content-type', 'application/json')
    response.end(
      JSON.stringify({
        name,
        'dist-tags': { latest: manifest.version },
        versions: {
          [manifest.version]: {
            ...manifest,
            dist: {
              tarball: `http://127.0.0.1:${server.address().port}/${name}.tgz`,
              shasum: createHash('sha1').update(bytes).digest('hex'),
              integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`
            }
          }
        }
      })
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

/**
 * Waits until the Canvas shows something other than `before` and the built-in
 * list for screen readers names every node. Plain TypeScript has no such list.
 */
async function look(page, url, labels, { list, before = '' }) {
  const started = performance.now()
  for (;;) {
    let missing
    try {
      if (page.url() !== url) await page.goto(url)
      const seen = await page.evaluate(() => {
        const canvas = document.querySelector('canvas')
        let picture = ''
        if (canvas?.width && canvas.height) {
          // Reads a copy: reading the graph's own Canvas slows it down.
          const copy = document.createElement('canvas')
          copy.width = canvas.width
          copy.height = canvas.height
          const context = copy.getContext('2d', { willReadFrequently: true })
          context.drawImage(canvas, 0, 0)
          const { data } = context.getImageData(0, 0, copy.width, copy.height)
          if (data.some((value) => value > 0)) picture = copy.toDataURL()
        }
        return {
          picture,
          text: document.querySelector('[data-graphspotlight-item-list]')
            ?.textContent
        }
      })
      missing = [
        ...(seen.picture && seen.picture !== before ? [] : ['a new picture']),
        ...(list ? labels.filter((name) => !seen.text?.includes(name)) : [])
      ]
      if (missing.length === 0) return seen.picture
    } catch (error) {
      missing = [error.message]
    }
    if (performance.now() - started > 60_000)
      throw new Error(`The page lacks ${missing.join(', ')}`)
    await sleep(50)
  }
}

export async function followPage({
  name,
  journey,
  directory,
  registry,
  browser,
  starter,
  createCommand,
  screenshot
}) {
  const { start, port: portFlag, check } = frameworks[name]
  const environment = {
    ...process.env,
    npm_config_cache: path.join(directory, 'npm-cache'),
    'npm_config_@graphspotlight:registry': registry,
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_yes: 'true',
    NG_CLI_ANALYTICS: 'false',
    CI: '1'
  }
  const seconds = {}
  const timed = async (step, work) => {
    const began = performance.now()
    const result = await work()
    seconds[step] = (performance.now() - began) / 1000
    return result
  }
  const run = (command, cwd) =>
    execute('sh', ['-c', command], {
      cwd,
      env: environment,
      maxBuffer: 2 ** 26
    }).catch((error) => {
      throw new Error(`${command}\n${error.stdout}\n${error.stderr}`)
    })

  const app = path.join(directory, 'my-graph')
  if (starter) {
    if (createCommand) {
      const template = name === 'vanilla' ? 'typescript' : name
      await timed('create', () =>
        run(`node ${createCommand} my-graph --template ${template}`, directory)
      )
    } else await cp(starter, app, { recursive: true })
    await timed('install', () => run('npm install', app))
  } else {
    await timed('create', () => run(journey.create, directory))
    await timed('install', () => run(`npm install && ${journey.install}`, app))
    for (const file of journey.files) {
      const target = path.join(app, file.target)
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, file.text)
    }
  }

  const port = await freePort()
  const url = `http://localhost:${port}/`
  const server = spawn('npm', [...start, '--', portFlag, String(port)], {
    cwd: app,
    env: environment,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let log = ''
  server.stdout.on('data', (data) => (log += data))
  server.stderr.on('data', (data) => (log += data))
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }
  })
  const page = await context.newPage()
  const messages = []
  page.on('console', (message) => {
    if (
      ['error', 'warning'].includes(message.type()) &&
      !message.location().url.endsWith('/favicon.ico')
    )
      messages.push(message.text())
  })
  page.on('pageerror', (error) => messages.push(String(error)))
  try {
    const holder = journey.files.find((file) =>
      /\bgraph\b[^=\n]*= \{/.test(file.text)
    )
    const ours = [
      ...holder.text
        .slice(holder.text.search(/\bgraph\b[^=\n]*= \{/))
        .matchAll(/label: '([^']+)'/g)
    ].map((match) => match[1])
    const list = name !== 'vanilla'
    const before = await timed('firstGraph', () =>
      look(page, url, ours, { list })
    )
    if (screenshot)
      await page.screenshot({ path: `${screenshot}-${name}-page.png` })
    await writeFile(path.join(app, holder.target), replaceGraph(holder.text))
    await timed('ownGraph', async () => {
      const names = ownGraph.nodes.map((node) => node.label)
      await look(page, url, names, { list, before })
    })
    if (screenshot) {
      await sleep(500)
      await page.screenshot({ path: `${screenshot}-${name}-own.png` })
    }
  } catch (error) {
    throw new Error(
      `${name}: ${error.message}\n${messages.join('\n')}\n${log.slice(-3000)}`,
      { cause: error }
    )
  } finally {
    await context.close()
    process.kill(-server.pid)
  }
  if (journey.beforeBuild && !starter) await run(journey.beforeBuild, app)
  await timed('build', () => run('npm run build', app))
  if (check && !starter) await run(`npm ${check.join(' ')}`, app)
  assert.deepEqual(messages, [], `${name} writes to the console`)

  const lines = journey.files.reduce(
    (sum, file) =>
      sum + file.text.split('\n').filter((line) => line.trim()).length,
    0
  )
  return {
    commands: createCommand ? 3 : starter ? 2 : 4,
    packages: journey.install.split(' ').length - 2,
    files: journey.files.length,
    lines,
    seconds,
    waiting: ['create', 'install', 'firstGraph', 'ownGraph'].reduce(
      (sum, step) => sum + (seconds[step] ?? 0),
      0
    )
  }
}

/** Runs the journeys one after the other, so that they do not slow each other. */
export async function measure({
  names = Object.keys(frameworks),
  journeys = {},
  runs = 1,
  starters = false,
  created = false,
  screenshot
} = {}) {
  const { chromium } = createRequire(
    path.join(root, 'packages/export-browser/package.json')
  )('playwright')
  const workspace = await mkdtemp(path.join(tmpdir(), 'first-own-graph-'))
  const packed = path.join(workspace, 'packed')
  await mkdir(packed)
  const server = await serveRegistry(await packPackages(packed))
  const createFolder = path.join(workspace, 'create')
  await mkdir(createFolder)
  const createCommand = created ? await packCreate(createFolder) : undefined
  const browser = await chromium.launch({
    executablePath: process.env.GRAPHORA_CHROMIUM
  })
  const results = {}
  try {
    for (const name of names) {
      const journey =
        journeys[name] ??
        (await readPage(
          path.join(root, 'docs/getting-started', frameworks[name].page)
        ))
      results[name] = []
      for (let run = 0; run < runs; run++) {
        const directory = await mkdtemp(path.join(workspace, `${name}-`))
        const result = await followPage({
          name,
          journey,
          directory,
          registry: `http://127.0.0.1:${server.address().port}/`,
          browser,
          starter:
            (starters || created) && path.join(root, 'examples/starters', name),
          createCommand,
          screenshot
        })
        results[name].push(result)
        process.stdout.write(`${name} ${JSON.stringify(result)}\n`)
        await rm(directory, { recursive: true, force: true })
      }
    }
  } finally {
    await browser.close()
    server.close()
    await rm(workspace, { recursive: true, force: true })
  }
  return results
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2)
  const take = (flag) => {
    const at = args.indexOf(flag)
    return at < 0 ? undefined : args.splice(at, 2)[1]
  }
  const runs = Number(take('--runs') ?? 1)
  const out = take('--out')
  const screenshot = take('--screenshot')
  const starters = args.includes('--starters')
  const created = args.includes('--created')
  const names = args.filter(
    (arg) => arg !== '--starters' && arg !== '--created'
  )
  for (const name of names)
    assert.ok(name in frameworks, `Unknown framework ${name}`)
  const results = await measure({
    names: names.length ? names : undefined,
    runs,
    starters,
    created,
    screenshot
  })
  if (out) await writeFile(out, JSON.stringify(results, null, 2) + '\n')
}
