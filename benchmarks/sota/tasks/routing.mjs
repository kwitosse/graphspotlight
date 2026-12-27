// Routes edges around nodes of a finished layout. The same picture with straight
// edges is one reference. The other is ELK, whose right-angled routes belong to
// its own layout, so both route around the nodes where ELK has put them.
import { createGraph } from '../graphs.mjs'
import { measureQuality } from '../quality.mjs'
import { measure } from '../timing.mjs'
import {
  createGeometry,
  createStore,
  layouts,
  positionsOf,
  routesOf,
  runLayout
} from './library.mjs'

export async function run({ graph: name, nodesFrom, library, runs, budgetMs }) {
  const graph = createGraph(name)
  const elk = nodesFrom === 'elk' ? await routeWithElk(graph) : null
  if (library === 'elk')
    return {
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      routed: elk.routes.size,
      straight: measureQuality(graph, elk.positions),
      quality: {
        ...measureQuality(graph, elk.positions, elk.routes),
        // The way from the border to the middle of a node is not drawn.
        bendsPerEdge: elk.bends / graph.edges.length
      },
      sharedLength: sharedLength(graph, elk.positions, elk.routes)
    }
  const placed =
    elk?.positions ??
    positionsOf(
      await runLayout(
        layouts.createInitialLayout(),
        graph,
        createStore(graph).snapshot()
      )
    )
  const snapshot = createStore(graph, placed).snapshot()
  const output = { edgeRoutes: 'required', labelPlacements: 'ignore' }
  // A new router each time, because one that has run before keeps its routes.
  const { result, timing } = await measure(
    (router) => runLayout(router, graph, snapshot, { output }),
    {
      prepare: () => layouts.createObstacleRouter(),
      runs,
      warmup: 1,
      budgetMs
    }
  )
  const router = layouts.createObstacleRouter()
  const { timing: again } = await measure(
    () => runLayout(router, graph, snapshot, { output }),
    { runs, warmup: 1, budgetMs }
  )
  const routes = routesOf(result)
  return {
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    ms: timing,
    againMs: again,
    drag: await measureDrag(graph, snapshot, result, { runs, budgetMs }),
    routed: routes.size,
    straight: measureQuality(graph, placed),
    quality: measureQuality(graph, placed, routes),
    sharedLength: sharedLength(graph, placed, routes)
  }
}

async function routeWithElk(graph) {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const { children, edges } = await new ELK().layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '50',
      'elk.layered.spacing.nodeNodeBetweenLayers': '80'
    },
    children: graph.nodes.map(({ id }) => ({ id, ...graph.size })),
    edges: graph.edges.map(({ source, target }, index) => ({
      id: `e${index}`,
      sources: [source],
      targets: [target]
    }))
  })
  let bends = 0
  const routes = new Map(
    edges.map(
      ({ id, sections: [{ startPoint, endPoint, bendPoints = [] }] }) => {
        bends += bendPoints.length
        return [Number(id.slice(1)), [startPoint, ...bendPoints, endPoint]]
      }
    )
  )
  const positions = new Map(
    children.map(({ id, x, y }) => [
      id,
      { x: x + graph.size.width / 2, y: y + graph.size.height / 2 }
    ])
  )
  return { positions, routes, bends }
}

/** The node whose number of edges is closest to 20 moves by its own size. */
async function measureDrag(graph, snapshot, result, limits) {
  const degree = new Map(snapshot.nodes.map(({ key }) => [key, 0]))
  for (const { sourceKey, targetKey } of snapshot.edges)
    for (const key of [sourceKey, targetKey])
      degree.set(key, degree.get(key) + 1)
  const [moved, edges] = [...degree].reduce((best, next) =>
    Math.abs(next[1] - 20) < Math.abs(best[1] - 20) ? next : best
  )
  const nodes = createGeometry(graph, snapshot).nodes.map((node, index) => {
    const { x, y } = snapshot.nodes[index].position
    const { width, height } =
      node.key === moved ? node.size : { width: 0, height: 0 }
    return { ...node, position: { x: x + width, y: y + height } }
  })
  const { timing } = await measure(
    () =>
      layouts.rerouteEdges({
        nodes,
        edges: snapshot.edges,
        routes: result.edgeRoutes.items,
        movedKeys: new Set([moved]),
        earlier: new Map(),
        rightAngled: true,
        options: layouts.resolveObstacleRouterOptions(),
        check: () => undefined
      }),
    { ...limits, warmup: 3 }
  )
  return { edges, ms: timing }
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
