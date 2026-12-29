import { createDirectedPairKey, createUndirectedPairKey } from './ids.js'
import type { ItemList } from './item-list.js'
import type { GraphEdge, InternalGraphId } from './types.js'

export type EdgeListIndex =
  'outgoing' | 'incoming' | 'incident' | 'directedPair' | 'undirectedPair'

/**
 * Edges with the node at their other end, by key: one after the other in a list
 * while there are few, and in a map once an edge leaves a long list.
 */
type Links = InternalGraphId[] | Map<InternalGraphId, InternalGraphId>
type EdgeLists = Map<string, Links>

const MAX_SEARCHED = 64

const lookupKey: Record<EdgeListIndex, (edge: GraphEdge) => string> = {
  outgoing: (edge) => edge.sourceKey,
  incoming: (edge) => edge.targetKey,
  incident: (edge) => edge.sourceKey,
  directedPair: (edge) => createDirectedPairKey(edge.sourceKey, edge.targetKey),
  undirectedPair: (edge) =>
    createUndirectedPairKey(edge.sourceKey, edge.targetKey)
}

function add(lists: EdgeLists, key: string, edge: GraphEdge): void {
  const other = edge.sourceKey === key ? edge.targetKey : edge.sourceKey
  const links = lists.get(key)
  if (links === undefined) lists.set(key, [edge.key, other])
  else if (Array.isArray(links)) links.push(edge.key, other)
  else links.set(edge.key, other)
}

/** Takes the same time for a node with few and with many edges. */
function drop(lists: EdgeLists, key: string, edge: GraphEdge): void {
  let links = lists.get(key)
  if (Array.isArray(links)) {
    if (links.length <= MAX_SEARCHED) {
      for (let at = 0; at < links.length; at += 2)
        if (links[at] === edge.key) {
          links.splice(at, 2)
          break
        }
      if (links.length === 0) lists.delete(key)
      return
    }
    links = asMap(links)
    lists.set(key, links)
  }
  links?.delete(edge.key)
  if (links?.size === 0) lists.delete(key)
}

function asMap(
  links: readonly InternalGraphId[]
): Map<InternalGraphId, InternalGraphId> {
  const map = new Map<InternalGraphId, InternalGraphId>()
  for (let at = 0; at < links.length; at += 2) map.set(links[at], links[at + 1])
  return map
}

/** Runs once for each list of an index that contains the edge. */
function forEachList(
  index: EdgeListIndex,
  edge: GraphEdge,
  visit: (key: string) => void
): void {
  visit(lookupKey[index](edge))
  if (index === 'incident' && edge.sourceKey !== edge.targetKey)
    visit(edge.targetKey)
}

const NO_KEYS: readonly InternalGraphId[] = Object.freeze([])

/**
 * Edge lookups of one graph, in edge order. Drawing a graph needs none of them,
 * so each is built on its first read. Later changes patch the ones that exist.
 * The store owns them and hands out no list.
 */
export class EdgeIndexes<EdgeData> {
  private readonly lists = new Map<EdgeListIndex, EdgeLists>()

  constructor(private readonly edges: ItemList<GraphEdge<EdgeData>>) {}

  /** The keys of the edges in a list. */
  keys(index: EdgeListIndex, key: string): readonly InternalGraphId[] {
    const links = this.read(index).get(key)
    if (links === undefined) return NO_KEYS
    return Array.isArray(links)
      ? links.filter((_, at) => at % 2 === 0)
      : [...links.keys()]
  }

  /** The key of the node at the other end of each edge in a list. */
  forEachOther(
    index: EdgeListIndex,
    key: string,
    visit: (key: InternalGraphId) => void
  ): void {
    const links = this.read(index).get(key)
    if (Array.isArray(links))
      for (let at = 1; at < links.length; at += 2) visit(links[at])
    else links?.forEach(visit)
  }

  private read(index: EdgeListIndex): EdgeLists {
    let lists = this.lists.get(index)
    if (lists === undefined) {
      const next: EdgeLists = new Map()
      for (const edge of this.edges.read())
        forEachList(index, edge, (key) => add(next, key, edge))
      this.lists.set(index, next)
      lists = next
      // Whoever asks for edges by node goes on to look each of them up.
      this.edges.prepareLookups()
    }
    return lists
  }

  append(edge: GraphEdge<EdgeData>): void {
    for (const [index, lists] of this.lists)
      forEachList(index, edge, (key) => add(lists, key, edge))
  }

  remove(edges: readonly GraphEdge<EdgeData>[]): void {
    for (const [index, lists] of this.lists)
      for (const edge of edges)
        forEachList(index, edge, (key) => drop(lists, key, edge))
  }

  /** Moves an edge between lists. It keeps its place in edge order. */
  rewire(before: GraphEdge<EdgeData>, after: GraphEdge<EdgeData>): void {
    this.remove([before])
    for (const [index, lists] of this.lists)
      forEachList(index, after, (key) => {
        const links = lists.get(key) ?? []
        const edges = (
          Array.isArray(links) ? [...asMap(links).keys()] : [...links.keys()]
        ).map((other) => this.edges.find(other)!)
        const next = edges.findIndex((other) => other.index > after.index)
        edges.splice(next === -1 ? edges.length : next, 0, after)
        lists.delete(key)
        for (const edge of edges) add(lists, key, edge)
      })
  }
}
