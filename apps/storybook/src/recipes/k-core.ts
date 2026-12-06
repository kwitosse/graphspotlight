import {
  analyzeKCore,
  type KCoreNode,
  type KCoreOptions,
  type KCoreResult
} from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'

const fixture = {
  nodes: [
    { id: 'Gateway', position: { x: -112, y: -44 } },
    { id: 'Orders', position: { x: -134, y: 40 } },
    { id: 'Stock', position: { x: -43, y: 40 } },
    { id: 'Relay', position: { x: 50, y: 40 } },
    { id: 'Archive', position: { x: 134, y: 40 } },
    { id: 'Spare', position: { x: 91, y: -44 } }
  ],
  edges: [
    { id: 'request', source: 'Gateway', target: 'Orders', directed: true },
    { id: 'reserve', source: 'Orders', target: 'Stock', directed: true },
    { id: 'status', source: 'Stock', target: 'Gateway', directed: true },
    { id: 'forward', source: 'Stock', target: 'Relay', directed: true },
    { id: 'record', source: 'Relay', target: 'Archive', directed: true }
  ]
} satisfies RawGraph

export function inspectServiceCores() {
  const snapshot = createGraphStore(fixture).snapshot()
  const options: KCoreOptions = { projection: 'undirected' }
  const analysis: KCoreResult = analyzeKCore(snapshot, options)
  const selectCore = (k: number) => {
    const members: readonly KCoreNode[] = analysis.nodes.filter(
      (node) => node.core >= k
    )
    const ids = new Set(members.map(({ nodeId }) => nodeId))
    return {
      members,
      graph: {
        nodes: fixture.nodes.filter(({ id }) => ids.has(id)),
        edges: fixture.edges
          .filter(({ source, target }) => ids.has(source) && ids.has(target))
          .map((edge) => ({ ...edge, directed: false }))
      }
    }
  }
  return { analysis, selectCore }
}
