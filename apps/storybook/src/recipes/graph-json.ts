import {
  GraphError,
  createGraphStore,
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  validateRawGraph,
  type RawGraph,
  type SerializeRawGraphOptions
} from '@graphspotlight/core'

export const initialGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' }
  ],
  edges: [{ id: 'route', source: 'gateway', target: 'orders', directed: true }]
} satisfies RawGraph
export const graphJsonPresets = {
  Valid: JSON.stringify(initialGraph, null, 2),
  Empty: '{"nodes":[]}',
  'Missing edge target':
    '{"nodes":[{"id":"gateway"}],"edges":[{"source":"gateway","target":"missing"}]}',
  'Duplicate ID': '{"nodes":[{"id":"gateway"},{"id":"gateway"}]}'
}

/** Inspect normalized records, preserve errors and serialize runtime data. */
export function inspectGraphJson(
  json: string,
  space: SerializeRawGraphOptions['space'] = 2
) {
  try {
    const graph = parseRawGraphJson(json)
    validateRawGraph(graph)
    const store = createGraphStore(graph)
    const snapshot = store.snapshot()
    return {
      nodeCount: snapshot.nodes.length,
      edgeCount: snapshot.edges.length,
      json: serializeRawGraph(snapshotToRawGraph(snapshot), { space })
    }
  } catch (error) {
    if (!(error instanceof GraphError)) throw error
    return { code: error.code, issues: error.issues }
  }
}
