import type { GraphId, GraphSnapshot } from '@graphora/core'
import {
  weightedShortestPath,
  analyzeDependencies,
  analyzeUndirectedConnectivity,
  type WeightedPathOptions,
  type WeightedPath,
  type DependencyAnalysis,
  type UndirectedConnectivity
} from './dependencies.js'
import {
  detectCommunities,
  pageRank,
  type CommunityOptions,
  type CommunityResult,
  type PageRankOptions,
  type PageRankResult
} from './ranking.js'

export type InvestigationScope = 'source' | 'visible'
export type GraphInvestigationRequest<E = unknown> = {
  readonly scope: InvestigationScope
} & (
  | {
      readonly kind: 'weighted-path'
      readonly source: GraphId
      readonly target: GraphId
      readonly options?: WeightedPathOptions<E>
    }
  | { readonly kind: 'cycles' }
  | { readonly kind: 'critical-connections'; readonly projection: 'undirected' }
  | {
      readonly kind: 'communities'
      readonly options: CommunityOptions<E>
      readonly containingNode?: GraphId
    }
  | {
      readonly kind: 'ranking'
      readonly options?: PageRankOptions<E>
      readonly topK?: number
    }
)
export interface GraphInvestigationRow {
  readonly key: string
  /** A visible-only result is never presented as an original source identity. */
  readonly origin: 'source' | 'visible'
  readonly target:
    | { readonly type: 'node'; readonly nodeId: GraphId }
    | { readonly type: 'edge'; readonly edgeId: GraphId }
  readonly label: string
  readonly description: string
}
export interface GraphInvestigationResult {
  readonly kind: GraphInvestigationRequest['kind']
  readonly scope: InvestigationScope
  readonly sourceVersion: number
  readonly membership: string
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly rows: readonly GraphInvestigationRow[]
  readonly message: string
  readonly details:
    | WeightedPath
    | DependencyAnalysis
    | UndirectedConnectivity
    | CommunityResult
    | PageRankResult
    | null
}
export interface GraphInvestigationProjection {
  readonly staleReason: 'source' | 'view' | null
  readonly status: 'ready' | 'empty' | 'filtered' | 'stale'
  readonly message: string
  readonly highlightedNodeIds: readonly GraphId[]
  readonly highlightedEdgeIds: readonly GraphId[]
  readonly rows: readonly (GraphInvestigationRow & {
    readonly available: boolean
    readonly unavailableReason: string | null
  })[]
}
const membership = (graph: GraphSnapshot) =>
  JSON.stringify([graph.nodes.map((n) => n.key), graph.edges.map((e) => e.key)])
const frozenIds = (ids: readonly GraphId[]) => Object.freeze([...new Set(ids)])

/** Dispatch existing algorithms and retain their exact identities. Errors propagate unchanged. */
export function investigateGraph<N, E>(
  source: GraphSnapshot<N, E>,
  visible: GraphSnapshot<N, E>,
  request: GraphInvestigationRequest<E>
): GraphInvestigationResult {
  if (!['source', 'visible'].includes(request.scope))
    throw new TypeError('Investigation scope must be source or visible.')
  const graph = request.scope === 'source' ? source : visible
  let nodeIds: readonly GraphId[] = [],
    edgeIds: readonly GraphId[] = []
  let details: GraphInvestigationResult['details'] = null
  let message = ''
  const descriptions = new Map<string, string>()
  switch (request.kind) {
    case 'weighted-path': {
      const path = weightedShortestPath(
        graph,
        request.source,
        request.target,
        request.options
      )
      details = path
      nodeIds = path?.nodeIds ?? []
      edgeIds = path?.edgeIds ?? []
      message = path
        ? `Weighted path: ${edgeIds.length} edges; total cost ${path.totalWeight}.`
        : 'No path connects these endpoints in the chosen scope.'
      if (!path) {
        const endpoints = [request.source, request.target].map(String)
        const has = (snapshot: GraphSnapshot, key: string) =>
          snapshot.nodes.some((node) => node.key === key)
        if (endpoints.some((key) => !has(source, key)))
          message =
            'One or both path endpoints do not exist in the source graph.'
        else if (endpoints.some((key) => !has(graph, key)))
          message =
            'One or both endpoints are hidden in the visible graph. Show them or choose source scope.'
      }
      break
    }
    case 'cycles': {
      const analysis = analyzeDependencies(graph)
      details = analysis
      nodeIds = analysis.cyclicComponents.flat()
      edgeIds = analysis.cyclicEdgeIds
      message = analysis.acyclic
        ? 'No dependency cycles in the chosen scope.'
        : `${analysis.cyclicComponents.length} cyclic components; ${edgeIds.length} exact cycle edges.`
      break
    }
    case 'critical-connections': {
      const analysis = analyzeUndirectedConnectivity(graph, {
        projection: request.projection
      })
      details = analysis
      nodeIds = analysis.articulationNodeIds
      edgeIds = analysis.bridgeEdgeIds
      message = `Undirected projection: ${edgeIds.length} bridges; ${nodeIds.length} articulation nodes.`
      break
    }
    case 'communities': {
      const analysis = detectCommunities(graph, request.options)
      details = analysis
      const communities =
        request.containingNode === undefined
          ? analysis.communities
          : analysis.communities.filter((c) =>
              c.nodeIds.some(
                (id) => String(id) === String(request.containingNode)
              )
            )
      nodeIds = communities.flatMap((c) => c.nodeIds)
      for (const community of communities)
        for (const id of community.nodeIds)
          descriptions.set(`node:${id}`, `Community ${community.id}`)
      message = `${communities.length} communities; ${analysis.status}, ${analysis.iterations} iterations, ${analysis.edgeVisits} edge visits.`
      break
    }
    case 'ranking': {
      const topK = request.topK ?? 10
      if (!Number.isSafeInteger(topK) || topK < 1)
        throw new RangeError('Ranking topK must be a positive safe integer.')
      const analysis = pageRank(graph, request.options)
      details = analysis
      const ranked = analysis.scores
        .map((score, index) => ({ ...score, index }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, topK)
      nodeIds = ranked.map((row) => row.nodeId)
      ranked.forEach((row, index) =>
        descriptions.set(
          `node:${row.nodeId}`,
          `Rank ${index + 1}; PageRank ${row.score.toPrecision(6)}`
        )
      )
      message = `Top ${ranked.length} PageRank nodes; ${analysis.status}, ${analysis.iterations} iterations, ${analysis.edgeVisits} edge visits.`
      break
    }
    default:
      throw new TypeError('Unknown graph investigation kind.')
  }
  nodeIds = frozenIds(nodeIds)
  edgeIds = frozenIds(edgeIds)
  const nodes = new Map(graph.nodes.map((node) => [node.key, node]))
  const edges = new Map(graph.edges.map((edge) => [edge.key, edge]))
  const rawRows = [
    ...nodeIds.map((id) => ({
      key: `node:${id}`,
      target: Object.freeze({ type: 'node' as const, nodeId: id }),
      label: nodes.get(String(id))?.label ?? String(id),
      description: descriptions.get(`node:${id}`) ?? `Node ${id}`
    })),
    ...edgeIds.map((id) => {
      const edge = edges.get(String(id))!
      return {
        key: `edge:${id}`,
        target: Object.freeze({ type: 'edge' as const, edgeId: id }),
        label: edge.label ?? String(id),
        description: `${edge.source} ${edge.directed ? '→' : '—'} ${edge.target}; exact edge ${id}`
      }
    })
  ]
  const sourceKeys = new Set([
    ...source.nodes.map((node) => `node:${node.key}`),
    ...source.edges.map((edge) => `edge:${edge.key}`)
  ])
  const rows: GraphInvestigationRow[] = rawRows.map((row) => ({
    ...row,
    origin: sourceKeys.has(row.key) ? 'source' : 'visible',
    description: sourceKeys.has(row.key)
      ? row.description
      : `Visible-only identity; ${row.description}`
  }))
  return Object.freeze({
    kind: request.kind,
    scope: request.scope,
    sourceVersion: source.version,
    membership: membership(graph),
    nodeIds,
    edgeIds,
    rows: Object.freeze(rows.map((row) => Object.freeze(row))),
    message,
    details: freezeDetails(details)
  })
}

/** Project an existing computation without rerunning it or widening exact source identities. */
export function projectGraphInvestigation<N, E>(
  result: GraphInvestigationResult,
  source: GraphSnapshot<N, E>,
  visible: GraphSnapshot<N, E>
): GraphInvestigationProjection {
  const staleReason =
    result.sourceVersion !== source.version
      ? 'source'
      : result.scope === 'visible' && result.membership !== membership(visible)
        ? 'view'
        : null
  const sourceKeys = new Set([
    ...source.nodes.map((n) => `node:${n.key}`),
    ...source.edges.map((e) => `edge:${e.key}`)
  ])
  const visibleKeys = new Set([
    ...visible.nodes.map((n) => `node:${n.key}`),
    ...visible.edges.map((e) => `edge:${e.key}`)
  ])
  const rows = Object.freeze(
    result.rows.map((row) =>
      Object.freeze({
        ...row,
        available:
          (row.origin === 'visible' || sourceKeys.has(row.key)) &&
          visibleKeys.has(row.key),
        unavailableReason:
          row.origin === 'source' && !sourceKeys.has(row.key)
            ? 'This result item no longer exists in the source graph.'
            : !visibleKeys.has(row.key)
              ? 'Hidden by the current filter or grouping; original identity retained.'
              : null
      })
    )
  )
  const filtered = rows.filter((row) => !row.available).length
  const status = staleReason
    ? 'stale'
    : rows.length === 0
      ? 'empty'
      : filtered
        ? 'filtered'
        : 'ready'
  return Object.freeze({
    staleReason,
    status,
    message: `${result.message} ${staleReason ? `Computation is stale (${staleReason} changed); recompute to apply highlights.` : filtered ? `${filtered} result items are hidden or missing.` : result.scope === 'source' ? 'Computed over the source graph.' : 'Computed over the visible graph.'}`,
    rows,
    highlightedNodeIds: frozenIds(
      staleReason
        ? []
        : rows
            .filter((row) => row.available && row.target.type === 'node')
            .map((row) => (row.target as { nodeId: GraphId }).nodeId)
    ),
    highlightedEdgeIds: frozenIds(
      staleReason
        ? []
        : rows
            .filter((row) => row.available && row.target.type === 'edge')
            .map((row) => (row.target as { edgeId: GraphId }).edgeId)
    )
  })
}

function freezeDetails<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDetails(child)
    if (!Object.isFrozen(value)) Object.freeze(value)
  }
  return value
}
