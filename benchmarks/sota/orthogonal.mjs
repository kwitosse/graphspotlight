// createOrthogonalLayout against the other ways to right-angled edges, and how
// the hierarchical layout draws flows that only split and join.
//
//   pnpm build && node benchmarks/sota/orthogonal.mjs
import process from 'node:process'

import { createGraph, createRandom } from './graphs.mjs'
import { measureQuality } from './quality.mjs'
import {
  createStore,
  layouts,
  positionsOf,
  routesOf,
  runLayout
} from './tasks/library.mjs'
import { drawnRoutes } from './tasks/routing.mjs'

const GRAPHS = [
  'real-adventureworks',
  'tree-60',
  'tree-120',
  'scale-free-60',
  'dag-100',
  'grid-64',
  'clustered-60',
  'clustered-100',
  'components-80'
]

const arrange = (create) => (graph) =>
  runLayout(create(), graph, createStore(graph).snapshot())

const ways = {
  'hierarchical, right angles': arrange(() =>
    layouts.createHierarchicalLayout({ edgeRouting: 'orthogonal' })
  ),
  async 'automatic, then obstacle router'(graph) {
    const placed = await arrange(() => layouts.createInitialLayout())(graph)
    const routed = await runLayout(
      layouts.createObstacleRouter({ ends: 'separate' }),
      graph,
      createStore(graph, positionsOf(placed)).snapshot()
    )
    return { ...placed, edgeRoutes: routed.edgeRoutes }
  },
  createOrthogonalLayout: arrange(() => layouts.createOrthogonalLayout())
}

async function measure(run, graph) {
  const start = performance.now()
  const result = await run(graph)
  const ms = performance.now() - start
  const positions = positionsOf(result)
  // The way from the border to the middle of a node is not drawn.
  const routes = drawnRoutes(graph, positions, routesOf(result))
  const bends = [...routes.values()].reduce(
    (sum, points) => sum + Math.max(0, points.length - 2),
    0
  )
  return {
    ...measureQuality(graph, positions, routes),
    bends: bends / graph.edges.length,
    ms
  }
}

/** A flow from one step to another, in which branches split and join again. */
function createFlow(steps, seed) {
  const random = createRandom(seed)
  const edges = [[0, 1]]
  let count = 2
  while (count < steps) {
    const at = Math.floor(random() * edges.length)
    const [from, to] = edges[at]
    const step = count++
    // Either one more step on the way, or a second way beside it.
    if (random() < 0.5) edges.splice(at, 1, [from, step], [step, to])
    else edges.push([from, step], [step, to])
  }
  return {
    name: `flow with ${steps} steps`,
    nodes: Array.from({ length: count }, (_, index) => ({ id: String(index) })),
    edges: edges.map(([source, target]) => ({
      source: String(source),
      target: String(target)
    })),
    size: { width: 100, height: 36 }
  }
}

const print = (rows) => {
  const lines = rows.map((cells) => `| ${cells.join(' | ')} |`)
  lines.splice(1, 0, `|${' --- |'.repeat(rows[0].length)}`)
  process.stdout.write(`${lines.join('\n')}\n\n`)
}
const head = [
  'Graph',
  'Way',
  'Crossings',
  'Bends per edge',
  'Area per node',
  'Edges over nodes',
  'Time in ms'
]
const cellsOf = (quality) => [
  quality.crossings,
  quality.bends.toFixed(2),
  quality.areaPerNode.toFixed(1),
  quality.throughNodes,
  Math.round(quality.ms)
]

const rows = [head]
for (const name of GRAPHS)
  for (const [way, run] of Object.entries(ways))
    rows.push([name, way, ...cellsOf(await measure(run, createGraph(name)))])
print(rows)

const flows = [head]
for (const [steps, seed] of [
  [15, 1],
  [30, 2],
  [30, 3],
  [60, 4],
  [60, 5],
  [120, 6]
]) {
  const flow = createFlow(steps, seed)
  const { 'hierarchical, right angles': way } = ways
  flows.push([
    flow.name,
    'hierarchical, right angles',
    ...cellsOf(await measure(way, flow))
  ])
}
print(flows)
