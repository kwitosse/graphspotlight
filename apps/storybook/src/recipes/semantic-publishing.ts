import { compareGraphSourceContents } from '@graphspotlight/core'
import {
  createGraphEngine,
  GraphViewAggregationError,
  GraphViewProjectionError,
  projectionViewEdgeId,
  type EdgeAggregationKeyPart,
  type GraphEngineOptions,
  type GraphViewEdgeAggregation,
  type GraphViewFilter,
  type GraphViewGrouping,
  type GraphViewProjection,
  type GraphViewSnapshot
} from '@graphspotlight/engine'

interface ServiceLink {
  readonly protocol: 'http' | 'events'
  readonly requests: number
}

const links = [
  {
    id: 'http-1',
    source: 'gateway',
    target: 'billing',
    data: { protocol: 'http', requests: 11 }
  },
  {
    id: 'http-2',
    source: 'gateway',
    target: 'billing',
    data: { protocol: 'http', requests: 29 }
  },
  {
    id: 'to-queue',
    source: 'gateway',
    target: 'queue',
    data: { protocol: 'events', requests: 4 }
  },
  {
    id: 'from-queue',
    source: 'queue',
    target: 'billing',
    data: { protocol: 'events', requests: 4 }
  }
] as const

const hideQueue: GraphViewFilter<undefined, ServiceLink> = {
  id: 'hide-queue',
  kind: 'node-filter',
  predicate: (node, context) =>
    context.nodes.some((candidate) => candidate.key === node.key) &&
    node.key !== 'queue'
}

function inspectView(snapshot: GraphViewSnapshot<undefined, ServiceLink>) {
  const {
    projectionReport,
    edgeAggregationReport,
    provenance,
    viewAdjacency,
    view,
    sourceVersion
  } = snapshot
  return {
    sourceVersion,
    view: view && { id: view.id, version: view.version },
    edgeIds: snapshot.edges.map(({ id, source, target, label }) => ({
      id,
      source,
      target,
      label
    })),
    provenance: provenance.edges.map((entry) => {
      const common = {
        kind: entry.kind,
        visibleKey: entry.visibleKey,
        sourceNodeKeys: entry.sourceNodeKeys,
        sourceEdgeKeys: entry.sourceEdgeKeys
      }
      if (entry.kind === 'projection')
        return {
          ...common,
          projectionId: entry.projectionId,
          policy: entry.policy,
          witness: {
            nodeKeys: entry.witness.nodeKeys,
            edgeKeys: entry.witness.edgeKeys
          }
        }
      if (entry.kind === 'aggregate' && entry.aggregation) {
        const { id, count, sum, key, contributions } = entry.aggregation
        return {
          ...common,
          summary: {
            id,
            count,
            sum,
            key,
            contributions: contributions.map(({ edgeKey, weight }) => ({
              edgeKey,
              weight
            }))
          }
        }
      }
      return common
    }),
    nodes: provenance.nodes.map(
      ({ kind, visibleKey, sourceNodeKeys, sourceEdgeKeys }) => ({
        kind,
        visibleKey,
        sourceNodeKeys,
        sourceEdgeKeys
      })
    ),
    outgoing: viewAdjacency.outgoing.map(({ nodeKey, edgeKeys }) => ({
      nodeKey,
      edgeKeys
    })),
    incoming: viewAdjacency.incoming,
    incident: viewAdjacency.incident,
    projection: projectionReport && {
      projectionId: projectionReport.projectionId,
      policy: projectionReport.policy,
      complete: projectionReport.complete,
      limitedBy: projectionReport.limitedBy,
      visits: projectionReport.visits,
      outputEdges: projectionReport.outputEdges,
      witnessItems: projectionReport.witnessItems,
      maxHops: projectionReport.maxHops,
      inactiveTerminalKeys: projectionReport.inactiveTerminalKeys,
      visibleViaKeys: projectionReport.visibleViaKeys
    },
    aggregation: edgeAggregationReport && {
      id: edgeAggregationReport.id,
      inputEdges: edgeAggregationReport.inputEdges,
      aggregateEdges: edgeAggregationReport.aggregateEdges,
      singletonEdges: edgeAggregationReport.singletonEdges,
      buckets: edgeAggregationReport.buckets,
      identityCharacters: edgeAggregationReport.identityCharacters
    }
  }
}

export const publicationModes = [
  'projection',
  'aggregation',
  'grouped'
] as const

export function inspectSemanticPublication(
  mode: (typeof publicationModes)[number],
  testFailure: boolean,
  showGroupLabel: boolean
) {
  let keySourceVersion: number | undefined
  let eligibleLinks: number | undefined
  const projection: GraphViewProjection = {
    id: 'billing-through-queue',
    terminalNodeIds: ['gateway', 'billing'],
    viaNodeIds: ['queue'],
    edgeIds: ['to-queue', 'from-queue'],
    maxHops: 2,
    maxFanout: 4,
    maxVisits: 32,
    maxOutputEdges: 2,
    maxWitnessItems: 16
  }
  const aggregation: GraphViewEdgeAggregation<undefined, ServiceLink> = {
    id: 'billing-traffic',
    key(edge, context): readonly EdgeAggregationKeyPart[] {
      keySourceVersion = context.sourceVersion
      eligibleLinks = context.edges.length
      return [
        String(edge.source),
        String(edge.target),
        edge.data?.protocol ?? null,
        context.nodes.length
      ]
    },
    weight: (edge) => edge.data?.requests ?? 0,
    maxEdges: 12,
    maxBuckets: 8,
    maxOutputEdges: 4,
    maxKeyCharacters: 128,
    maxIdentityCharacters: 1024
  }
  const grouping: GraphViewGrouping = {
    groups: [
      { id: 'entry', nodeIds: ['gateway'] },
      { id: 'backoffice', nodeIds: ['billing'] }
    ],
    collapsedGroupIds: ['entry', 'backoffice']
  }
  const configuredAggregation: GraphViewEdgeAggregation<
    undefined,
    ServiceLink
  > = {
    ...aggregation,
    ...(mode === 'grouped'
      ? { label: showGroupLabel ? ({ sum }) => `Requests: ${sum}` : false }
      : {})
  }
  const input: GraphEngineOptions<undefined, ServiceLink> = {
    graph: {
      nodes: ['gateway', 'queue', 'billing'].map((id) => ({
        id,
        position: { x: 0, y: 0 }
      })),
      edges: [...links]
    },
    viewFilters: [hideQueue],
    viewGroups: mode === 'grouped' ? grouping : undefined,
    viewProjection: mode === 'projection' ? projection : undefined,
    viewEdgeAggregation:
      mode !== 'projection' ? configuredAggregation : undefined
  }
  const engine = createGraphEngine(input)
  const original = engine.snapshot()
  try {
    const result = engine.refreshView()
    if (!result.ok) throw result.error
    const published = inspectView(result.snapshot)
    const projectedId =
      mode === 'projection'
        ? projectionViewEdgeId(projection.id, 'gateway', 'billing')
        : undefined
    const rejected = testFailure
      ? mode === 'projection'
        ? engine.setViewProjection({
            ...projection,
            viaNodeIds: ['unregistered']
          })
        : engine.setViewEdgeAggregation({
            ...configuredAggregation,
            weight: (edge) => {
              if (edge.id === 'http-2')
                throw new Error('Missing audited request count')
              return edge.data?.requests ?? 0
            }
          })
      : undefined
    const problem = rejected && !rejected.ok ? rejected.error : undefined
    const error =
      problem instanceof GraphViewProjectionError
        ? new GraphViewProjectionError(problem.kind, problem.message)
        : problem instanceof GraphViewAggregationError
          ? new GraphViewAggregationError(
              problem.kind,
              problem.message,
              problem.edgeKey,
              problem.field
            )
          : problem
    return {
      published,
      projectedId,
      exactProjectedEdgeFound:
        projectedId &&
        result.snapshot.edges.some((edge) => edge.id === projectedId),
      sourceUnaffected:
        original.version === engine.snapshot().version &&
        !compareGraphSourceContents(original, engine.snapshot()).changed,
      keySourceVersion,
      eligibleLinks,
      rejection:
        rejected && !rejected.ok
          ? {
              attemptedSourceVersion: rejected.attemptedSourceVersion,
              retainedPublishedView:
                rejected.lastCommittedSnapshot === result.snapshot,
              diagnostic:
                error instanceof GraphViewProjectionError
                  ? {
                      name: error.name,
                      kind: error.kind,
                      message: error.message
                    }
                  : error instanceof GraphViewAggregationError
                    ? {
                        name: error.name,
                        kind: error.kind,
                        edgeKey: error.edgeKey,
                        field: error.field,
                        message: error.message
                      }
                    : String(error)
            }
          : undefined
    }
  } finally {
    engine.destroy()
  }
}
