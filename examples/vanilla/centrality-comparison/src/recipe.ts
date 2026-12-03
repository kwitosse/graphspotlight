import {
  analyzeUnweightedCentrality,
  createDegreeMetrics,
  pageRank
} from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'

export const districtRoutes = {
  nodes: [
    { id: 'Market', position: { x: 110, y: 160 } },
    { id: 'Museum', position: { x: 195, y: 65 } },
    { id: 'Depot', position: { x: 254, y: 150 } },
    { id: 'Transfer', position: { x: 405, y: 150 } },
    { id: 'Park', position: { x: 540, y: 150 } },
    { id: 'Library', position: { x: 671, y: 63 } },
    { id: 'School', position: { x: 671, y: 237 } },
    { id: 'Terminal', position: { x: 806, y: 150 } },
    { id: 'Dispatch', position: { x: 205, y: 251 } }
  ].map((node) => ({ ...node, label: node.id })),
  edges: (
    [
      ['Market', 'Museum', false],
      ['Museum', 'Depot', false],
      ['Depot', 'Market', false],
      ['Depot', 'Transfer', false],
      ['Transfer', 'Park', false],
      ['Park', 'Library', false],
      ['Library', 'School', false],
      ['School', 'Park', false],
      ['Park', 'Terminal', true],
      ['Library', 'Terminal', true],
      ['School', 'Terminal', true],
      ['Dispatch', 'Market', false],
      ['Dispatch', 'Market', true],
      ['Dispatch', 'Transfer', true],
      ['Dispatch', 'Depot', true],
      ['Market', 'Museum', true]
    ] as const
  ).map(([source, target, directed], index) => ({
    id: `route-${index}`,
    source,
    target,
    directed
  }))
} satisfies RawGraph

const snapshot = createGraphStore(districtRoutes).snapshot()

export function compareDistrictCentrality(maxWork = 10000) {
  const degree = createDegreeMetrics(snapshot)
  const rank = pageRank(snapshot)
  const centrality = analyzeUnweightedCentrality(snapshot, {
    direction: 'out',
    maxWork
  })
  const rows = snapshot.nodes.map(({ id }, index) => ({
    name: String(id),
    degree: degree[index].degree,
    pageRank: rank.converged ? rank.scores[index].score : null,
    betweenness:
      centrality.status === 'complete'
        ? centrality.scores[index].betweenness
        : null,
    harmonicReachability:
      centrality.status === 'complete'
        ? centrality.scores[index].harmonicReachability
        : null
  }))
  return { rows, centrality, pageRankConverged: rank.converged }
}
