import { createDirectedPairKey, createUndirectedPairKey } from './ids.js'
import type { GraphEdge, InternalGraphId } from './types.js'

export type EdgeListIndex =
  'outgoing' | 'incoming' | 'incident' | 'directedPair' | 'undirectedPair'

type EdgeLists = Map<string, InternalGraphId[]>

const lookupKey: Record<EdgeListIndex, (edge: GraphEdge) => string> = {
  outgoing: (edge) => edge.sourceKey,
  incoming: (edge) => edge.targetKey,
  incident: (edge) => edge.sourceKey,
  directedPair: (edge) => createDirectedPairKey(edge.sourceKey, edge.targetKey),
  undirectedPair: (edge) =>
    createUndirectedPairKey(edge.sourceKey, edge.targetKey)
}

function add(lists: EdgeLists, key: string, edgeKey: InternalGraphId): void {
  const existing = lists.get(key)
  if (existing === undefined) lists.set(key, [edgeKey])
  else existing.push(edgeKey)
}

function addEdge(
  lists: EdgeLists,
  index: EdgeListIndex,
  edge: GraphEdge
): void {
  add(lists, lookupKey[index](edge), edge.key)
  if (index === 'incident' && edge.sourceKey !== edge.targetKey)
    add(lists, edge.targetKey, edge.key)
}

/**
 * Edge lookups of one topology, in edge order. Drawing a graph needs none of
 * them, so each is built on its first read. Later single-item mutations patch
 * the indexes that exist. The store owns them and hands out no list.
 */
export class EdgeIndexes<EdgeData> {
  private readonly lists = new Map<EdgeListIndex, EdgeLists>()

  constructor(private records?: Map<InternalGraphId, GraphEdge<EdgeData>>) {}

  byKey(
    edges: readonly GraphEdge<EdgeData>[]
  ): ReadonlyMap<InternalGraphId, GraphEdge<EdgeData>> {
    if (this.records === undefined) {
      this.records = new Map()
      for (const edge of edges) this.records.set(edge.key, edge)
    }
    return this.records
  }

  keys(
    index: EdgeListIndex,
    key: string,
    edges: readonly GraphEdge<EdgeData>[]
  ): readonly InternalGraphId[] {
    let lists = this.lists.get(index)
    if (lists === undefined) {
      lists = new Map()
      for (const edge of edges) addEdge(lists, index, edge)
      this.lists.set(index, lists)
    }
    return lists.get(key) ?? []
  }

  append(edge: GraphEdge<EdgeData>): void {
    this.records?.set(edge.key, edge)
    for (const [index, lists] of this.lists) addEdge(lists, index, edge)
  }

  /** Replace the record of an edge that keeps its key and endpoints. */
  replace(edge: GraphEdge<EdgeData>): void {
    this.records?.set(edge.key, edge)
  }

  /** Replace all records of a topology that stays the same. */
  replaceAll(records: Map<InternalGraphId, GraphEdge<EdgeData>>): void {
    this.records = records
  }

  remove(
    edges: readonly GraphEdge<EdgeData>[],
    removed: ReadonlySet<InternalGraphId>
  ): void {
    for (const key of removed) this.records?.delete(key)
    for (const [index, lists] of this.lists) {
      const drop = (key: string): void => {
        const next = lists.get(key)?.filter((edge) => !removed.has(edge))
        if (next === undefined || next.length === 0) lists.delete(key)
        else lists.set(key, next)
      }
      const keys = new Set(edges.map(lookupKey[index]))
      if (index === 'incident')
        for (const edge of edges) keys.add(edge.targetKey)
      keys.forEach(drop)
    }
  }
}
