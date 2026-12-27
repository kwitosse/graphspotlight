// Everything the tasks need from the built packages of this repository.
import { createGraphStore } from '../../../packages/core/dist/index.js'
import * as layouts from '../../../packages/layouts/dist/index.js'

export { createGraphStore, layouts }
export * as analytics from '../../../packages/analytics/dist/index.js'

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

const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 }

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
export async function runLayout(layout, graph, snapshot, context = {}) {
  const wantsSizes = layout.capabilities?.nodeGeometry !== undefined
  const result = await layout.run(snapshot, {
    ...(wantsSizes ? { geometry: createGeometry(graph, snapshot) } : {}),
    output: { edgeRoutes: 'if-supported', labelPlacements: 'ignore' },
    ...context
  })
  return result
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
