import {
  analyzeWhatIf,
  getWhatIfStaleness,
  investigateGraph,
  projectGraphInvestigation,
  projectGraphQuery,
  queryGraph,
  reduceTransitiveEdges,
  type GraphInvestigationRequest,
  type GraphInvestigationRow,
  type GraphQueryBudget,
  type GraphQueryCondition,
  type GraphQueryScalar,
  type InvestigationScope
} from '@graphspotlight/analytics'
import { createGraphEngine } from '@graphspotlight/engine'

export type AnalysisCase =
  'visible' | 'source' | 'limited' | 'stale' | 'cycles' | 'cycle-budget'

function investigationRow({
  key,
  origin,
  target,
  label,
  description
}: GraphInvestigationRow) {
  const destination =
    target.type === 'edge'
      ? { type: target.type, edgeId: target.edgeId }
      : { type: target.type, nodeId: target.nodeId }
  return { key, origin, target: destination, label, description }
}

export function inspectAnalysisFreshness(mode: AnalysisCase) {
  const showCycles = mode === 'cycles' || mode === 'cycle-budget'
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'entry',
          attributes: { layer: 'client', priority: 2, service: 'http' }
        },
        {
          id: 'relay',
          attributes: { layer: 'service', priority: 5, service: 'http' }
        },
        { id: 'store', attributes: { layer: 'storage', priority: 4 } },
        { id: 'audit', attributes: { layer: 'storage' } }
      ],
      edges: [
        {
          id: 'forward',
          source: 'entry',
          target: 'relay',
          data: { latency: 1 }
        },
        {
          id: 'commit',
          source: 'relay',
          target: 'store',
          data: { latency: 1 }
        },
        {
          id: 'direct',
          source: 'entry',
          target: 'store',
          data: { latency: 5 }
        },
        {
          id: 'audit-log',
          source: 'relay',
          target: 'audit',
          data: { latency: 1 }
        },
        ...(showCycles
          ? [
              { id: 'retry', source: 'store', target: 'relay' },
              { id: 'replay', source: 'store', target: 'relay' }
            ]
          : [])
      ]
    }
  })
  try {
    const source = engine.snapshot()
    const visible = engine.viewSnapshot()
    const scope: InvestigationScope = mode === 'source' ? 'source' : 'visible'
    const investigation = investigateGraph(source, visible, {
      kind: 'weighted-path',
      source: 'entry',
      target: 'store',
      scope,
      options: { weight: (edge) => edge.data?.latency ?? 1 }
    })
    const work: readonly GraphInvestigationRequest<{ latency: number }>[] = [
      {
        kind: 'k-shortest-paths',
        scope,
        source: 'entry',
        target: 'store',
        options: { k: 2, weight: (edge) => edge.data?.latency ?? 1 }
      },
      {
        kind: 'maximum-flow',
        scope,
        source: 'entry',
        target: 'store',
        options: { capacity: () => 3, projection: 'directed' }
      },
      showCycles
        ? {
            kind: 'cycles',
            scope,
            cycleEvidence: {
              maxRoutesPerComponent: 1,
              maxEdgeVisits: mode === 'cycle-budget' ? 1 : 100
            }
          }
        : { kind: 'cycles', scope },
      { kind: 'critical-connections', scope, projection: 'undirected' },
      {
        kind: 'communities',
        scope,
        containingNode: 'relay',
        options: { projection: 'undirected', seed: 24 }
      },
      { kind: 'ranking', scope, topK: 2, options: { damping: 0.8 } }
    ]
    const comparisons = work.map((request) => {
      const { kind, message, nodeIds, cycleEvidence } = investigateGraph(
        source,
        visible,
        request
      )
      if (!cycleEvidence) return { kind, message, nodeIds }
      const { routes, edgeVisits, workLimitReached, componentLimitReached } =
        cycleEvidence
      return {
        kind,
        message,
        nodeIds,
        cycleEvidence: {
          routes: routes.map(({ componentIndex, nodeIds, edgeIds }) => ({
            componentIndex,
            nodeIds,
            edgeIds
          })),
          edgeVisits,
          workLimitReached,
          componentLimitReached
        }
      }
    })
    const token: GraphQueryScalar = 'storage'
    const where: GraphQueryCondition = {
      kind: 'attribute',
      field: 'layer',
      op: 'eq',
      value: token
    }
    const budget: GraphQueryBudget = {
      maxInputNodes: 12,
      maxInputEdges: 16,
      maxResults: mode === 'limited' ? 1 : 8,
      maxWork: 100
    }
    const query = queryGraph(
      source,
      visible,
      { version: 1, scope, where, hops: null },
      budget
    )
    const compositeWhere: GraphQueryCondition = {
      kind: 'or',
      conditions: [
        {
          kind: 'and',
          conditions: [
            {
              kind: 'attribute',
              field: 'service',
              op: 'contains',
              value: 'http'
            },
            { kind: 'attribute', field: 'priority', op: 'gte', value: 4 }
          ]
        },
        { kind: 'attribute', field: 'service', op: 'missing' }
      ]
    }
    const compositeQuery = queryGraph(source, visible, {
      version: 1,
      scope,
      where: compositeWhere,
      hops: null
    })
    const reduction = reduceTransitiveEdges(source)
    const scenario = analyzeWhatIf(
      source,
      { hypothesis: 'Relay offline', removedNodeIds: ['relay'] },
      { roots: ['entry'], direction: 'out' }
    )
    if (mode === 'stale') engine.store.removeEdge('commit')
    else
      engine.setViewFilters([
        {
          id: 'hide-relay',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'relay'
        }
      ])
    const later = engine.snapshot()
    const display = projectGraphInvestigation(
      investigation,
      later,
      engine.viewSnapshot()
    )
    const projectedQuery = projectGraphQuery(
      query,
      later,
      engine.viewSnapshot()
    )
    return {
      mode,
      comparisons,
      compositeMatches: compositeQuery.matches,
      investigation: {
        kind: investigation.kind,
        scope: investigation.scope,
        edgeIds: investigation.edgeIds,
        sourceVersion: investigation.sourceVersion,
        capturedMembership: JSON.parse(investigation.membership),
        message: investigation.message,
        details: investigation.details,
        rows: investigation.rows.map(investigationRow),
        displayMessage: display.message,
        highlightedNodes: display.highlightedNodeIds,
        highlightedEdges: display.highlightedEdgeIds,
        projectedRows: display.rows.map((row) => ({
          ...investigationRow(row),
          available: row.available,
          unavailableReason: row.unavailableReason
        })),
        status: display.status,
        staleReason: display.staleReason
      },
      query: {
        status: query.status,
        message: query.message,
        sourceVersion: query.source.version,
        capturedNodes: query.visible.nodes.length,
        currentMessage: projectedQuery.message,
        currentReason: projectedQuery.staleReason,
        matches: query.matches.map((match) => ({
          ...match,
          nodeIds: match.nodeIds
        }))
      },
      reduction: {
        work: reduction.work,
        removedEdgeIds: reduction.removedEdgeIds
      },
      hypothetical: {
        topology: JSON.parse(scenario.topology),
        freshness: getWhatIfStaleness(scenario, later),
        direction: scenario.direction,
        hypothesis: scenario.hypothesis,
        roots: scenario.roots,
        removedEdges: scenario.removedEdgeIds,
        lost: scenario.lostNodeIds,
        rerouted: scenario.reroutedNodeIds
      }
    }
  } finally {
    engine.destroy()
  }
}
