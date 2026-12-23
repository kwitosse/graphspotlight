import { pageRank, shortestPath } from '@graphspotlight/analytics'
import {
  createGraphStore,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import type { EntityData, KnowledgeGraph, RelationData } from './neo4j/toGraph'

export interface ViewNodeData extends EntityData {
  /** Relationships that are in the database but not loaded yet. */
  missing: number
}

export interface VisibleGraph extends RawGraph<ViewNodeData, RelationData> {
  nodes: (RawNode<ViewNodeData> & { data: ViewNodeData })[]
  edges: (RawEdge<RelationData> & { data: RelationData })[]
}

export interface Filters {
  kinds: ReadonlySet<string>
  types: ReadonlySet<string>
  nodes: ReadonlySet<string>
  /** Show only this node and its direct neighbors. */
  focus: string | null
}

export interface FoundPath {
  nodes: string[]
  edges: string[]
}

/** Replaces utilization values with the ones set by the sliders. */
export function withUtilization(
  graph: KnowledgeGraph,
  changes: ReadonlyMap<string, number>
): KnowledgeGraph {
  if (changes.size === 0) return graph
  return {
    nodes: graph.nodes,
    edges: (graph.edges ?? []).map((edge) => {
      const utilization = changes.get(String(edge.id))
      if (utilization === undefined || !edge.data) return edge
      return { ...edge, data: { ...edge.data, utilization } }
    })
  }
}

/** Leaves out what the user has hidden. The loaded graph stays complete. */
export function toVisibleGraph(
  graph: KnowledgeGraph,
  hidden: Filters
): VisibleGraph {
  const { focus } = hidden
  const allEdges = graph.edges ?? []
  const loaded = new Map<string, number>()
  const nearFocus = new Set([focus])
  for (const edge of allEdges) {
    const ends = new Set([String(edge.source), String(edge.target)])
    for (const id of ends) loaded.set(id, (loaded.get(id) ?? 0) + 1)
    if (focus !== null && ends.has(focus))
      for (const id of ends) nearFocus.add(id)
  }
  const nodes = graph.nodes.flatMap((node) => {
    const id = String(node.id)
    const { data } = node
    if (!data || hidden.kinds.has(data.kind) || hidden.nodes.has(id)) return []
    if (focus !== null && !nearFocus.has(id)) return []
    return {
      ...node,
      data: { ...data, missing: data.degree - (loaded.get(id) ?? 0) }
    }
  })
  const shown = new Set(nodes.map(({ id }) => id))
  const edges = allEdges.flatMap((edge) => {
    const { source, target, data } = edge
    if (!data || hidden.types.has(data.type)) return []
    return shown.has(source) && shown.has(target) ? { ...edge, data } : []
  })
  return { nodes, edges }
}

/** The shortest connection in the visible graph, in any direction. */
export function findPath(
  graph: VisibleGraph,
  from: string,
  to: string
): FoundPath | null {
  const snapshot = createGraphStore(graph).snapshot()
  const nodes = shortestPath(snapshot, from, to, { direction: 'both' })?.map(
    String
  )
  if (!nodes) return null
  const edges = nodes.slice(1).map((id, index) => {
    const previous = nodes[index]
    const edge = graph.edges.find(
      ({ source, target }) =>
        (source === previous && target === id) ||
        (source === id && target === previous)
    )
    return String(edge!.id)
  })
  return { nodes, edges }
}

/** PageRank from 0 to 1, relative to the most important visible node. */
export function importance(graph: VisibleGraph): ReadonlyMap<string, number> {
  if (graph.nodes.length === 0) return new Map()
  const { scores } = pageRank(createGraphStore(graph).snapshot())
  const highest = Math.max(...scores.map(({ score }) => score))
  return new Map(
    scores.map(({ nodeId, score }) => [String(nodeId), score / highest])
  )
}
