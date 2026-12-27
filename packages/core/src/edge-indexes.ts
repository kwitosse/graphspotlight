import { createDirectedPairKey, createUndirectedPairKey } from './ids.js'
import type { ItemList } from './item-list.js'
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

/** The lists of an index that contain an edge. */
function listKeys(index: EdgeListIndex, edge: GraphEdge): readonly string[] {
  const key = lookupKey[index](edge)
  return index === 'incident' && edge.sourceKey !== edge.targetKey
    ? [key, edge.targetKey]
    : [key]
}

function addEdge(
  lists: EdgeLists,
  index: EdgeListIndex,
  edge: GraphEdge
): void {
  for (const key of listKeys(index, edge)) add(lists, key, edge.key)
}

/**
 * Edge lookups of one graph, in edge order. Drawing a graph needs none of them,
 * so each is built on its first read. Later changes patch the ones that exist.
 * The store owns them and hands out no list.
 */
export class EdgeIndexes<EdgeData> {
  private readonly lists = new Map<EdgeListIndex, EdgeLists>()

  constructor(private readonly edges: ItemList<GraphEdge<EdgeData>>) {}

  keys(index: EdgeListIndex, key: string): readonly InternalGraphId[] {
    let lists = this.lists.get(index)
    if (lists === undefined) {
      lists = new Map()
      for (const edge of this.edges.read()) addEdge(lists, index, edge)
      this.lists.set(index, lists)
    }
    return lists.get(key) ?? []
  }

  append(edge: GraphEdge<EdgeData>): void {
    for (const [index, lists] of this.lists) addEdge(lists, index, edge)
  }

  remove(edges: readonly GraphEdge<EdgeData>[]): void {
    const removed = new Set(edges.map((edge) => edge.key))
    for (const [index, lists] of this.lists) {
      const keys = new Set(edges.flatMap((edge) => listKeys(index, edge)))
      for (const key of keys) {
        const next = lists.get(key)?.filter((edge) => !removed.has(edge))
        if (next === undefined || next.length === 0) lists.delete(key)
        else lists.set(key, next)
      }
    }
  }

  /** Moves an edge between lists. It keeps its place in edge order. */
  rewire(before: GraphEdge<EdgeData>, after: GraphEdge<EdgeData>): void {
    this.remove([before])
    for (const [index, lists] of this.lists)
      for (const key of listKeys(index, after)) {
        const list = lists.get(key) ?? []
        const next = list.findIndex(
          (other) => this.edges.find(other)!.index > after.index
        )
        list.splice(next === -1 ? list.length : next, 0, after.key)
        lists.set(key, list)
      }
  }
}
