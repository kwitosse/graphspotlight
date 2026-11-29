import type { GraphStore, RawEdge, RawNode } from '@graphspotlight/core'

export interface ImportChunk {
  readonly nodes: readonly RawNode[]
  readonly edges: readonly RawEdge[]
}

// Original consumer pattern: every successful operation commits immediately.
export function importIndividually(
  store: GraphStore,
  chunk: ImportChunk
): void {
  for (const node of chunk.nodes) store.addNode(node)
  for (const edge of chunk.edges) store.addEdge(edge)
}

// Available since 9bf95d86: one validated transaction, or no graph change.
export function importAtomically(store: GraphStore, chunk: ImportChunk): void {
  store.applyBatch([
    ...chunk.nodes.map((node) => ({ type: 'add-node' as const, node })),
    ...chunk.edges.map((edge) => ({ type: 'add-edge' as const, edge }))
  ])
}
