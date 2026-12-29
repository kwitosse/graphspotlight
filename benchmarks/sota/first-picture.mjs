// Draws real graphs with several layouts and compares what people can read.
// node benchmarks/sota/first-picture.mjs [--layouts organic,LR] [--out file.json]
import { fork } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import console from 'node:console'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'

import { countCrossings } from './quality.mjs'

const VIEWS = {
  desktop: { width: 1200, height: 700 },
  panel: { width: 800, height: 600 },
  phone: { width: 390, height: 700 }
}
const NODE_RADIUS = 16

export function readGraphs() {
  const url = new URL('first-picture/graphs.json', import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8')).map((graph) => ({
    ...graph,
    names: graph.names.split('|'),
    links: graph.links.split(' ').map((link) => link.split('-').map(Number))
  }))
}

const numbers = (text) => text.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number)

/** Reads the finished picture, not what the layout wanted to do. */
function readPicture(svg, { names, links }) {
  const nodes = [
    ...svg.matchAll(/<path d="M(\S+) (\S+) A(\S+) [^"]*" fill="(?!none)/g)
  ].map(([, right, y, radius]) => ({ x: right - radius, y: +y, radius }))
  const lines = [
    ...svg.matchAll(/<path d="(M[^"A]+)" fill="none" stroke="[^"]+"/g)
  ].map(([, path]) => numbers(path))
  if (nodes.length !== names.length || lines.length !== links.length)
    throw new Error('The picture does not show the whole graph.')
  const segments = lines.flatMap((points, edge) =>
    Array.from({ length: points.length / 2 - 1 }, (_, index) => ({
      edge,
      a: { x: points[2 * index], y: points[2 * index + 1] },
      b: { x: points[2 * index + 2], y: points[2 * index + 3] }
    }))
  )
  return {
    names: svg.match(/<text/g)?.length ?? 0,
    zoom: Number((nodes[0].radius / NODE_RADIUS).toFixed(2)),
    crossings: countCrossings(
      links.map(([source, target]) => ({ source, target })),
      segments
    )
  }
}

async function measure(shard, shards, wanted) {
  const { renderGraphToSvg } =
    await import('../../packages/engine/dist/server.js')
  const {
    createAutoLayout,
    createCircularLayout,
    createHierarchicalLayout,
    createRadialLayout
  } = await import('../../packages/layouts/dist/index.js')
  const layouts = {
    organic: () => undefined,
    TB: () => createHierarchicalLayout(),
    LR: () => createHierarchicalLayout({ direction: 'LR' }),
    radial: () => createRadialLayout(),
    circular: () => createCircularLayout(),
    auto: () => createAutoLayout()
  }
  for (const [index, graph] of readGraphs().entries()) {
    if (index % shards !== shard) continue
    const data = {
      nodes: graph.names.map((label, id) => ({ id, label })),
      edges: graph.links.map(([source, target], id) => ({ id, source, target }))
    }
    for (const [view, size] of Object.entries(VIEWS))
      for (const name of wanted ?? Object.keys(layouts)) {
        const layout = layouts[name]()
        const { svg } = await renderGraphToSvg({ graph: data, layout, ...size })
        process.send({
          graph: graph.name,
          view,
          layout: name,
          ...readPicture(svg, graph),
          ...layout?.report
        })
      }
  }
}

/** Whether layers show every name that the organic picture shows, and so on. */
function costNothing(layers, organic, links) {
  return (
    layers.names >= organic.names &&
    layers.zoom >= Math.max(0.5, Math.min(0.75, 0.9 * organic.zoom)) &&
    layers.crossings <= organic.crossings + Math.max(2, links / 4)
  )
}

/** What the data alone says about a graph. */
function describe({ names, links }) {
  const next = names.map(() => [])
  for (const [source, target] of links) next[source].push(target)
  const inCycles = next.filter((targets, index) => {
    const reached = new Set(targets)
    for (const node of reached)
      for (const target of next[node]) reached.add(target)
    return reached.has(index)
  }).length
  const ranks = names.map(() => 0)
  for (let turn = 0; turn < names.length; turn++)
    for (const [source, target] of links)
      if (ranks[source] < names.length)
        ranks[target] = Math.max(ranks[target], ranks[source] + 1)
  const sizes = Object.values(Object.groupBy(ranks, (rank) => rank))
  return {
    nodes: names.length,
    inCycles,
    widest: Math.max(...sizes.map(({ length }) => length))
  }
}

const RULES = {
  'No cycles': ({ inCycles }) => inCycles === 0,
  'At most 25 nodes': ({ nodes }) => nodes <= 25,
  'No cycles, at most 25 nodes': ({ nodes, inCycles }) =>
    inCycles === 0 && nodes <= 25,
  'Widest layer has at most 8 nodes': ({ widest }) => widest <= 8,
  'Widest layer at most 8, less than half in cycles': ({
    nodes,
    inCycles,
    widest
  }) => widest <= 8 && inCycles < nodes / 2
}

function report(results) {
  const rows = []
  for (const view of Object.keys(VIEWS)) {
    const graphs = readGraphs().map((graph) => {
      const of = Object.fromEntries(
        results
          .filter((item) => item.graph === graph.name && item.view === view)
          .map((item) => [item.layout, item])
      )
      const facts = describe(graph)
      return {
        facts,
        auto: of.auto,
        lostNames: Math.max(0, of.organic.names - of.auto.names),
        suits:
          facts.inCycles < facts.nodes / 2 &&
          [of.TB, of.LR].some((layers) =>
            costNothing(layers, of.organic, graph.links.length)
          )
      }
    })
    const add = (rule, picks) =>
      rows.push({
        view,
        rule,
        layers: graphs.filter(picks).length,
        wrong: graphs.filter((graph) => picks(graph) && !graph.suits).length,
        missed: graphs.filter((graph) => !picks(graph) && graph.suits).length
      })
    for (const [rule, picks] of Object.entries(RULES))
      add(rule, ({ facts }) => picks(facts))
    add('createAutoLayout', ({ auto }) => auto.arrangement === 'layered')
    const lost = graphs.reduce((sum, graph) => sum + graph.lostNames, 0)
    console.log(`${view}: createAutoLayout hides ${lost} names more.`)
  }
  console.table(rows)
}

const shard = process.env.FIRST_PICTURE_SHARD?.split('/').map(Number)
const { values } = parseArgs({
  options: { layouts: { type: 'string' }, out: { type: 'string' } }
})
const wanted = values.layouts?.split(',')
if (shard) {
  await measure(...shard, wanted)
  process.disconnect()
} else {
  const shards = availableParallelism()
  const results = []
  await Promise.all(
    Array.from(
      { length: shards },
      (_, index) =>
        new Promise((resolve, reject) => {
          const child = fork(
            fileURLToPath(import.meta.url),
            process.argv.slice(2),
            {
              env: { ...process.env, FIRST_PICTURE_SHARD: `${index}/${shards}` }
            }
          )
          child.on('message', (result) => results.push(result))
          child.on('exit', (code) =>
            code === 0 ? resolve() : reject(new Error(`Exit code ${code}`))
          )
        })
    )
  )
  if (values.out)
    writeFileSync(values.out, `${JSON.stringify(results, null, 2)}\n`)
  if (wanted) console.table(results)
  else report(results)
}
