// Routes edges around nodes of a finished layout. The same picture with straight
// edges is the reference.
import { createGraph } from '../graphs.mjs'
import { measureQuality } from '../quality.mjs'
import { measure } from '../timing.mjs'
import {
  createStore,
  layouts,
  positionsOf,
  routesOf,
  runLayout
} from './library.mjs'

export async function run({ graph: name, runs, budgetMs }) {
  const graph = createGraph(name)
  const placed = positionsOf(
    await runLayout(
      layouts.createInitialLayout(),
      graph,
      createStore(graph).snapshot()
    )
  )
  const snapshot = createStore(graph, placed).snapshot()
  const router = layouts.createObstacleRouter()
  const { result, timing } = await measure(
    () =>
      runLayout(router, graph, snapshot, {
        output: { edgeRoutes: 'required', labelPlacements: 'ignore' }
      }),
    { runs, warmup: 1, budgetMs }
  )
  const routes = routesOf(result)
  return {
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    ms: timing,
    routed: routes.size,
    straight: measureQuality(graph, placed),
    quality: measureQuality(graph, placed, routes),
    sharedLength: sharedLength(graph, placed, routes)
  }
}

/** Share of the drawn length where edges without a common node lie on top of each other. */
function sharedLength(graph, positions, routes) {
  const lines = new Map()
  let total = 0
  graph.edges.forEach((edge, index) => {
    const points = [
      positions.get(edge.source),
      ...(routes.get(index) ?? []),
      positions.get(edge.target)
    ]
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]]
      total += Math.hypot(b.x - a.x, b.y - a.y)
      for (const [along, across] of [
        ['x', 'y'],
        ['y', 'x']
      ]) {
        if (Math.abs(a[across] - b[across]) > 0.01) continue
        const key = `${across}${Math.round(a[across] * 10)}`
        if (!lines.has(key)) lines.set(key, [])
        lines.get(key).push({
          edge,
          from: Math.min(a[along], b[along]),
          to: Math.max(a[along], b[along])
        })
      }
    }
  })
  let shared = 0
  for (const list of lines.values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const { edge: e, from, to } = list[i]
        const other = list[j]
        if (
          [e.source, e.target].some(
            (id) => id === other.edge.source || id === other.edge.target
          )
        )
          continue
        shared += Math.max(
          0,
          Math.min(to, other.to) - Math.max(from, other.from)
        )
      }
  return shared / total
}
