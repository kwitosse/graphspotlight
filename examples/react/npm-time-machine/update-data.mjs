/**
 * Works out what `npm install <package>` installed in every month since the
 * first release, from the public npm registry, and saves it for the example.
 *
 *   pnpm build
 *   node examples/react/npm-time-machine/update-data.mjs [package ...]
 *
 * For the first day of each month it takes the highest stable version that was
 * published by then, and for every dependency the highest version by then that
 * satisfies the range. Optional, peer and development dependencies are left
 * out. Several versions of one package count as one package. Versions that were
 * removed from the registry are missing.
 *
 * It also arranges the packages of all months, so that the page can show the
 * graph at once on a slow device.
 */
import console from 'node:console'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath, URL } from 'node:url'
import semver from 'semver'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '../../../packages/core/dist/index.js'
import { createGraphEngine } from '../../../packages/engine/dist/index.js'
import { createInitialLayout } from '../../../packages/layouts/dist/index.js'

const DEFAULT_PACKAGES = [
  'webpack',
  'gulp',
  'karma',
  'eslint',
  'mocha',
  'express'
]
const roots = process.argv.slice(2).length
  ? process.argv.slice(2)
  : DEFAULT_PACKAGES
const cache = join(tmpdir(), 'npm-time-machine')
const output = fileURLToPath(new URL('./src/data/', import.meta.url))
await mkdir(cache, { recursive: true })
await mkdir(output, { recursive: true })

const loading = new Map()
/** Versions of a package, newest first, with their dependencies. */
function load(name) {
  if (!loading.has(name)) loading.set(name, read(name))
  return loading.get(name)
}
async function read(name) {
  const file = join(cache, `${encodeURIComponent(name)}.json`)
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    // Not loaded before.
  }
  const response = await fetchAgain(
    `https://registry.npmjs.org/${name.replace('/', '%2f')}`
  )
  const document = response.ok ? await response.json() : { versions: {} }
  const versions = Object.values(document.versions ?? {})
    .filter(({ version }) => semver.valid(version) && document.time?.[version])
    .map(({ version, dependencies = {}, optionalDependencies = {} }) => ({
      version,
      published: Date.parse(document.time[version]),
      dependencies: Object.entries(dependencies).filter(
        ([dependency]) => !(dependency in optionalDependencies)
      )
    }))
    .sort((a, b) => semver.rcompare(a.version, b.version))
  await writeFile(file, JSON.stringify(versions))
  return versions
}
/* global fetch */
async function fetchAgain(url, attempts = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url)
      if (response.ok || response.status === 404 || attempt === attempts)
        return response
    } catch (error) {
      if (attempt === attempts) throw error
    }
    await setTimeout(attempt * 1000)
  }
}

function newest(versions, date, range) {
  return versions.find(
    ({ version, published }) =>
      published <= date &&
      (range === undefined
        ? semver.prerelease(version) === null
        : semver.satisfies(version, range))
  )
}

/** The installed packages and who needs them, on one day. */
async function install(root, date) {
  const first = newest(await load(root), date)
  if (!first) return null
  const packages = new Set([root])
  const edges = new Set()
  const seen = new Set([`${root}@${first.version}`])
  let queue = [[root, first]]
  while (queue.length > 0) {
    const wanted = queue.flatMap(([from, { dependencies }]) =>
      dependencies.map(([name, range]) => ({ from, name, range }))
    )
    const found = await Promise.all(
      wanted.map(async ({ from, name, range }) => {
        const versions = await load(name)
        const valid = semver.validRange(range)
        return {
          from,
          name,
          match: newest(versions, date, valid ?? undefined)
        }
      })
    )
    queue = []
    for (const { from, name, match } of found) {
      if (!match) continue
      packages.add(name)
      if (from !== name) edges.add(`${from} ${name}`)
      const key = `${name}@${match.version}`
      if (seen.has(key)) continue
      seen.add(key)
      queue.push([name, match])
    }
  }
  return { version: first.version, packages, edges }
}

/** Adds month `index` to the spans of every item. The end is not included. */
function extend(spans, items, index) {
  for (const item of items) {
    const list = spans.get(item) ?? []
    const last = list.at(-1)
    if (last?.[1] === index) last[1] = index + 1
    else list.push([index, index + 1])
    spans.set(item, list)
  }
}

/** A place for every package, with room for its dot. */
async function arrange(names, edges) {
  const uses = new Map()
  for (const { target } of edges) uses.set(target, (uses.get(target) ?? 0) + 1)
  const engine = createGraphEngine({
    graph: {
      nodes: names.map((id, index) => {
        // The same sizes as in history-graph.tsx.
        const radius = index === 0 ? 40 : 10 + Math.sqrt(uses.get(id) ?? 0) * 5
        const size = { width: radius * 2, height: radius * 2 }
        return { id, attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size } }
      }),
      edges
    }
  })
  const { positions } = await createInitialLayout().run(engine.viewSnapshot())
  engine.destroy()
  return positions.map(({ position: { x, y } }) => [
    Math.round(x),
    Math.round(y)
  ])
}

for (const root of roots) {
  const released = Math.min(
    ...(await load(root))
      .filter(({ version }) => semver.prerelease(version) === null)
      .map(({ published }) => published)
  )
  const start = new Date(released)
  const months = []
  for (let month = start.getUTCMonth() + 1; ; month++) {
    const date = Date.UTC(start.getUTCFullYear(), month, 1)
    if (date > Date.now()) break
    months.push(date)
  }
  const packages = new Map()
  const edges = new Map()
  const versions = []
  const counts = []
  for (const [index, date] of months.entries()) {
    const installed = await install(root, date)
    versions.push(installed?.version ?? null)
    counts.push(installed?.packages.size ?? 0)
    if (!installed) continue
    extend(packages, installed.packages, index)
    extend(edges, installed.edges, index)
  }
  const names = [...packages.keys()]
  const places = await arrange(
    names,
    [...edges.keys()].map((id) => {
      const [source, target] = id.split(' ')
      return { id, source, target }
    })
  )
  const position = new Map(names.map((name, index) => [name, index]))
  // The last span stays open, because the package is still installed today.
  const compact = (spans) =>
    spans.map(([from, to]) => (to === months.length ? [from] : [from, to]))
  const history = {
    name: root,
    from: new Date(months[0]).toISOString().slice(0, 7),
    versions,
    packages: names.map((name, index) => [
      name,
      compact(packages.get(name)),
      places[index]
    ]),
    dependencies: [...edges].map(([key, spans]) => {
      const [from, to] = key.split(' ')
      return [position.get(from), position.get(to), compact(spans)]
    })
  }
  const file = join(output, `${root.replace('/', '__')}.json`)
  await writeFile(file, `${JSON.stringify(history)}\n`)
  console.log(
    root,
    `${months.length} months, ${names.length} packages ever, ${edges.size} dependencies`,
    counts.filter((_, index) => index % 12 === 0).join(' '),
    'now',
    counts.at(-1),
    'most',
    Math.max(...counts)
  )
}
