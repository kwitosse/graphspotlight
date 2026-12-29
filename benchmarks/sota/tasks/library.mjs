// Everything the tasks need from the built packages of this repository.
import { createGraphStore } from '../../../packages/core/dist/index.js'
import * as layouts from '../../../packages/layouts/dist/index.js'
import { openGroups } from '../graphs.mjs'

export { createGraphStore, layouts }
export * as analytics from '../../../packages/analytics/dist/index.js'

/**
 * What the engine uses to route edges again. The benchmarks also run against
 * older builds, where the layouts package itself exports it.
 */
export const { rerouteEdges, resolveObstacleRouterOptions } = {
  ...layouts,
  ...(await import('../../../packages/layouts/dist/runtime.js')),
  ...(await import('../../../packages/layouts/dist/internal.js').catch(
    (error) => {
      if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    }
  ))
}

export function createStore(graph, positions) {
  return createGraphStore({
    nodes: graph.nodes.map(({ id, group }) => ({
      id,
      ...(group ? { data: { group } } : {}),
      ...(positions?.has(id) ? { position: { ...positions.get(id) } } : {})
    })),
    edges: graph.edges.map(({ source, target }, index) => ({
      id: `e${index}`,
      source,
      target
    }))
  })
}

const everySide = (value) => ({
  top: value,
  right: value,
  bottom: value,
  left: value
})
const NO_PADDING = everySide(0)

/** The sizes that the engine would measure. */
export function createGeometry(graph, snapshot) {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 0,
      metricsRevision: 0
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: graph.size,
      padding: NO_PADDING
    })),
    labels: []
  }
}

/** Runs a layout the way the engine does, with measured node sizes. */
export async function runLayout(
  layout,
  graph,
  snapshot,
  { inSlices = false, ...context } = {}
) {
  const wantsSizes = layout.capabilities?.nodeGeometry !== undefined
  const keys = new Map(snapshot.nodes.map(({ id, key }) => [id, key]))
  const groups = Array.from(openGroups(graph), ([id, ids]) => ({
    id,
    nodeKeys: ids.map((node) => keys.get(node)),
    padding: everySide(graph.groupPadding)
  }))
  const input = {
    ...(wantsSizes ? { geometry: createGeometry(graph, snapshot) } : {}),
    ...(groups.length > 0 ? { groups } : {}),
    output: { edgeRoutes: 'if-supported', labelPlacements: 'ignore' },
    ...context
  }
  return (
    (inSlices && layout.runInSlices?.(snapshot, input)) ||
    layout.run(snapshot, input)
  )
}

export const positionsOf = (result) =>
  new Map(result.positions.map(({ id, position }) => [String(id), position]))

/** Bends of routed edges by edge index. */
export function routesOf(result) {
  const routes = new Map()
  if (result.edgeRoutes?.mode !== 'replace') return routes
  for (const { id, points } of result.edgeRoutes.items)
    routes.set(Number(String(id).slice(1)), points.slice(1, -1))
  return routes
}
