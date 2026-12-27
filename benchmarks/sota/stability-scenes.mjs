// Draws small changes with an older and the current build side by side. Red
// nodes moved, the darker the farther. Dashed rings mark what is new.
//
//   node benchmarks/sota/stability-scenes.mjs <older checkout> <output folder>
//
// Both checkouts need built packages. GRAPHORA_CHROMIUM can name a browser.
import console from 'node:console'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'

import { chromium } from '@playwright/test'

import { createGraph, createRandom } from './graphs.mjs'

const [older, output] = process.argv.slice(2)
if (!older || !output)
  throw new Error('Pass an older checkout and an output folder.')
const current = fileURLToPath(new URL('../..', import.meta.url))
const load = async (root) => {
  const from = (file) =>
    import(pathToFileURL(path.resolve(root, 'packages/engine/dist', file)))
  return { ...(await from('index.js')), ...(await from('internal.js')) }
}
const builds = [await load(older), await load(current)]

const PANEL = { width: 620, height: 560 }
const HEAD = 64

function createEngine({ createGraphEngine }, graph) {
  const engine = createGraphEngine({
    graph,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render() {}
    },
    resizeObserverFactory: null
  })
  engine.mount({ clientWidth: 1200, clientHeight: 800, children: [] })
  return engine
}

const read = (engine) => {
  const { nodes, edges, groups = [] } = engine.viewSnapshot()
  return {
    places: new Map(nodes.map(({ key, position }) => [key, position])),
    edges: edges.map(({ sourceKey, targetKey }) => [sourceKey, targetKey]),
    groups: groups.filter(({ collapsed }) => !collapsed)
  }
}

const withIds = ({ nodes, edges }) => ({
  nodes: nodes.map(({ id }) => ({ id })),
  edges: edges.map(({ source, target }, index) => ({
    id: `e${index}`,
    source,
    target
  }))
})

/** Removes `count` nodes and hangs as many new ones on others. */
function changeData(graph, count) {
  const random = createRandom(5)
  const pick = (list) => list[Math.floor(random() * list.length)].id
  const gone = new Set()
  while (gone.size < count) gone.add(pick(graph.nodes))
  const nodes = graph.nodes.filter(({ id }) => !gone.has(id))
  const edges = graph.edges.filter(
    ({ source, target }) => !gone.has(source) && !gone.has(target)
  )
  for (let index = 0; index < count; index++) {
    const id = `new-${index}`
    edges.push({ source: pick(nodes), target: id })
    nodes.push({ id })
  }
  return { nodes, edges }
}

/** The picture before, and the one after new data, for one build. */
async function newData(build, name, count) {
  const graph = createGraph(name)
  const engine = createEngine(build, withIds(graph))
  await build.startInitialLayout(engine)?.finished
  const before = read(engine)
  engine.loadGraph(withIds(changeData(graph, count)))
  await build.startInitialLayout(engine)?.finished
  const after = read(engine)
  engine.destroy()
  return { before, after }
}

/** The same for a group that opens while all others stay closed. */
async function openedGroup(build, teams, members) {
  const random = createRandom(7)
  const idOf = (team, member) => `${team}-${member}`
  const nodes = []
  const edges = []
  const any = (count) => Math.floor(random() * count)
  for (let team = 0; team < teams; team++)
    for (let member = 0; member < members; member++) {
      nodes.push({ id: idOf(team, member) })
      if (member > 0)
        edges.push({
          source: idOf(team, any(member)),
          target: idOf(team, member)
        })
    }
  for (let index = 0; index < 2 * teams; index++) {
    const other = any(teams)
    if (other !== index % teams)
      edges.push({
        source: idOf(index % teams, any(members)),
        target: idOf(other, any(members))
      })
  }
  const groups = Array.from({ length: teams }, (_, team) => ({
    id: `team ${team}`,
    label: `Team ${team}`,
    nodeIds: Array.from({ length: members }, (_, member) => idOf(team, member))
  }))
  const ids = groups.map(({ id }) => id)
  const view = (collapsedGroupIds) => ({
    viewGroups: { groups, collapsedGroupIds }
  })
  const engine = createEngine(build, withIds({ nodes, edges }))
  engine.setViewGroups(view(ids).viewGroups)
  await build.startInitialLayout(engine)?.finished
  const before = read(engine)
  build.updateGraphPresentation(engine, view(ids), view(ids.slice(1)))
  await build.startInitialLayout(engine, { rearrange: true })?.finished
  const after = read(engine)
  engine.destroy()
  return { before, after }
}

const boundsOf = (pictures) => {
  const points = pictures.flatMap(({ places }) => [...places.values()])
  const xs = points.map(({ x }) => x)
  const ys = points.map(({ y }) => y)
  return {
    left: Math.min(...xs) - 60,
    top: Math.min(...ys) - 60,
    width: Math.max(...xs) - Math.min(...xs) + 120,
    height: Math.max(...ys) - Math.min(...ys) + 120
  }
}

/** Mean movement of the nodes in both pictures, in mean edge lengths. */
function movement(before, after) {
  let length = 0
  for (const [a, b] of after.edges) {
    const from = after.places.get(a)
    const to = after.places.get(b)
    length += Math.hypot(from.x - to.x, from.y - to.y) / after.edges.length
  }
  const moves = new Map()
  for (const [key, { x, y }] of before.places) {
    const now = after.places.get(key)
    if (now) moves.set(key, Math.hypot(now.x - x, now.y - y) / length)
  }
  const all = [...moves.values()]
  return {
    moves,
    mean: all.reduce((sum, move) => sum + move, 0) / all.length,
    resting: all.filter((move) => move < 1e-9).length / all.length
  }
}

function drawPanel(picture, { title, text, moves, bounds, index }) {
  const scale = Math.min(
    PANEL.width / bounds.width,
    PANEL.height / bounds.height
  )
  const at = ({ x, y }) => [
    (x - bounds.left - bounds.width / 2) * scale + PANEL.width / 2,
    (y - bounds.top - bounds.height / 2) * scale + PANEL.height / 2 + HEAD
  ]
  const radius = Math.max(2.2, Math.min(9, 14 * scale))
  const lines = picture.edges.map(([a, b]) => {
    const [x1, y1] = at(picture.places.get(a))
    const [x2, y2] = at(picture.places.get(b))
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
  })
  const boxes = picture.groups.map(({ visibleNodeKeys }) => {
    const points = visibleNodeKeys.map((key) => at(picture.places.get(key)))
    const xs = points.map(([x]) => x)
    const ys = points.map(([, y]) => y)
    const room = 2.4 * radius
    const [x, y] = [Math.min(...xs) - room, Math.min(...ys) - room]
    return `<rect x="${x}" y="${y}" width="${Math.max(...xs) + room - x}" height="${Math.max(...ys) + room - y}" rx="8" fill="#eef2ff" stroke="#6366f1"/>`
  })
  const dots = [...picture.places].map(([key, place]) => {
    const [x, y] = at(place)
    const move = moves?.get(key)
    if (moves && move === undefined)
      return `<circle cx="${x}" cy="${y}" r="${radius}" fill="#2563eb"/><circle cx="${x}" cy="${y}" r="${radius + 4}" fill="none" stroke="#2563eb" stroke-dasharray="3 2"/>`
    const heat = Math.min(1, (move ?? 0) / 2)
    const fill =
      heat < 0.005 ? '#94a3b8' : `hsl(4 80% ${Math.round(78 - 38 * heat)}%)`
    return `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}"/>`
  })
  return `<g transform="translate(${index * (PANEL.width + 20) + 20} 12)">
    <text x="0" y="20" font-size="19" font-weight="600">${title}</text>
    <text x="0" y="44" font-size="15" fill="#475569">${text}</text>
    <rect y="${HEAD}" width="${PANEL.width}" height="${PANEL.height}" fill="#fff" stroke="#cbd5e1"/>
    ${boxes.join('')}
    <g stroke="#cbd5e1" stroke-width="1">${lines.join('')}</g>
    ${dots.join('')}
  </g>`
}

const format = (value, digits) => value.toFixed(digits).replace('.', ',')

const scenes = [
  ['daten-gruppen', (build) => newData(build, 'clustered-1000', 5)],
  ['daten-ablauf', (build) => newData(build, 'dag-500', 3)],
  ['gruppe-oeffnen', (build) => openedGroup(build, 20, 15)]
]

mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.GRAPHORA_CHROMIUM
})
for (const [name, run] of scenes) {
  const [old, now] = [await run(builds[0]), await run(builds[1])]
  const [first, second] = [old, now].map(({ before, after }) => ({
    ...movement(before, after),
    after
  }))
  const bounds = boundsOf([now.before, old.before, old.after, now.after])
  const describe = ({ mean, resting }) =>
    `Bewegung im Mittel ${format(mean, 2)} Kantenlängen, ${format(100 * resting, 0)} % ruhen`
  const width = 3 * (PANEL.width + 20) + 20
  const height = PANEL.height + HEAD + 24
  const panels = [
    drawPanel(now.before, {
      title: 'Bild vor der Änderung',
      text: 'Ausgangsbild',
      bounds,
      index: 0
    }),
    drawPanel(old.after, {
      title: 'Danach, vor S6',
      text: describe(first),
      moves: first.moves,
      bounds,
      index: 1
    }),
    drawPanel(now.after, {
      title: 'Danach, mit S6',
      text: describe(second),
      moves: second.moves,
      bounds,
      index: 2
    })
  ]
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="sans-serif" style="background:#f8fafc;display:block">${panels.join('')}</svg>`
  )
  await page.screenshot({ path: path.join(output, `${name}.png`) })
  await page.close()
  const same = [...now.before.places].every(([key, { x, y }]) => {
    const other = old.before.places.get(key)
    return Math.hypot(other.x - x, other.y - y) < 1e-6
  })
  console.log(
    name,
    'same start:',
    same,
    'before',
    describe(first),
    '| after',
    describe(second)
  )
}
await browser.close()
