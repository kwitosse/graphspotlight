import {
  analyzeWhatIf,
  getWhatIfStaleness,
  investigateGraph,
  projectGraphInvestigation,
  projectGraphQuery,
  queryGraph,
  reduceTransitiveEdges,
  type GraphInvestigationRow,
  type GraphQueryBudget,
  type GraphQueryCondition,
  type GraphQueryScalar,
  type InvestigationScope
} from '@graphspotlight/analytics'
import { createGraphEngine } from '@graphspotlight/engine'

export type AnalysisCase = 'visible' | 'source' | 'limited' | 'stale'

function investigationRow({
  key,
  origin,
  target,
  label,
  description
}: GraphInvestigationRow) {
  return { key, origin, target, label, description }
}

export function inspectAnalysisFreshness(mode: AnalysisCase) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'entry', attributes: { layer: 'client' } },
        { id: 'relay', attributes: { layer: 'service' } },
        { id: 'store', attributes: { layer: 'storage' } },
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
        }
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
    const reduction = reduceTransitiveEdges(source)
    const scenario = analyzeWhatIf(
      source,
      { hypothesis: 'Relay offline', removedNodeIds: ['relay'] },
      { roots: ['entry'] }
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
      investigation: {
        kind: investigation.kind,
        sourceVersion: investigation.sourceVersion,
        capturedMembership: JSON.parse(investigation.membership),
        message: investigation.message,
        details: investigation.details,
        rows: investigation.rows.map(investigationRow),
        displayMessage: display.message,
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
        matches: query.matches
      },
      reduction: {
        work: reduction.work,
        removedEdgeIds: reduction.removedEdgeIds
      },
      hypothetical: {
        topology: JSON.parse(scenario.topology),
        freshness: getWhatIfStaleness(scenario, later),
        lost: scenario.lostNodeIds,
        rerouted: scenario.reroutedNodeIds
      }
    }
  } finally {
    engine.destroy()
  }
}
