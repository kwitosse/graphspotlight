// How many more edges cross when createOrganicLayout has to follow rules, and
// how clear shapes for stars, chains and rings change the picture.
//
//   pnpm build && node benchmarks/sota/organic-rules.mjs
import process from 'node:process'

import { createGraph } from './graphs.mjs'
import { measureQuality } from './quality.mjs'
import {
  createStore,
  layouts,
  positionsOf,
  runLayout
} from './tasks/library.mjs'

const GRAPHS = [
  'tree-150',
  'clustered-100',
  'scale-free-80',
  'dag-120',
  'grid-64',
  'grouped-96',
  'components-80',
  'real-adventureworks',
  'real-hono-imports'
]

/** Gives each node one of four types, which its neighbors mostly share. */
function typesOf({ nodes, edges }) {
  const types = new Map()
  const neighbors = new Map(nodes.map(({ id }) => [id, []]))
  for (const { source, target } of edges) {
    neighbors.get(source).push(target)
    neighbors.get(target).push(source)
  }
  const step = Math.ceil(nodes.length / 8)
  nodes.forEach(({ id }, index) => {
    if (index % step === 0) types.set(id, (index / step) % 4)
  })
  for (const [id, type] of types)
    for (const other of neighbors.get(id))
      if (!types.has(other)) types.set(other, type)
  nodes.forEach(({ id }, index) => {
    if (!types.has(id)) types.set(id, index % 4)
  })
  return types
}

/** The rules name the busiest nodes, because those are the hardest to move. */
function rulesFor(graph) {
  const links = new Map(graph.nodes.map(({ id }) => [id, 0]))
  for (const { source, target } of graph.edges) {
    links.set(source, links.get(source) + 1)
    links.set(target, links.get(target) + 1)
  }
  const busy = [...links].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  const types = typesOf(graph)
  return {
    'no rules': {},
    'no rules, without shapes': { shapes: false },
    'five nodes on a line': { rows: [busy.slice(0, 5)] },
    'a row and a column of four': {
      rows: [busy.slice(0, 4)],
      columns: [busy.slice(4, 8)]
    },
    'four from left to right, three from top to bottom': {
      leftToRight: [busy.slice(0, 4)],
      topToBottom: [busy.slice(4, 7)]
    },
    'four types together': { together: ({ id }) => types.get(id) }
  }
}

const rows = new Map()
const behind = new Map()
let overlaps = 0
for (const name of GRAPHS) {
  const graph = createGraph(name)
  const snapshot = createStore(graph).snapshot()
  // Open groups are for layouts that draw boxes around them.
  const flat = { ...graph, groupPadding: undefined }
  const measureLayout = async (layout, label) => {
    const quality = measureQuality(
      flat,
      positionsOf(await runLayout(layout, flat, snapshot))
    )
    overlaps += quality.overlaps
    behind.set(label, (behind.get(label) ?? 0) + quality.throughNodes)
    return quality.crossings
  }
  const add = (label, crossings) =>
    rows.set(label, [...(rows.get(label) ?? []), crossings])
  add(
    'automatic layout',
    await measureLayout(layouts.createInitialLayout(), 'automatic layout')
  )
  for (const [label, rules] of Object.entries(rulesFor(graph)))
    add(label, await measureLayout(layouts.createOrganicLayout(rules), label))
}

const table = [
  ['Crossings', ...GRAPHS, 'Typical change'],
  ...[...rows].map(([label, crossings]) => {
    // Five more on both sides, so that graphs with few crossings count less.
    const ratios = crossings.map((value, index) =>
      Math.log((value + 5) / (rows.get('no rules')[index] + 5))
    )
    const mean = ratios.reduce((sum, value) => sum + value, 0) / ratios.length
    const percent = Math.round((Math.exp(mean) - 1) * 100)
    return [label, ...crossings, `${percent > 0 ? '+' : ''}${percent} %`]
  })
]
table.splice(
  1,
  0,
  table[0].map(() => '---')
)
process.stdout.write(
  table.map((cells) => `| ${cells.join(' | ')} |`).join('\n') +
    `\n\nOverlapping nodes: ${overlaps}\nEdges behind nodes: ` +
    `${behind.get('no rules')}, without shapes ${behind.get('no rules, without shapes')}\n`
)
