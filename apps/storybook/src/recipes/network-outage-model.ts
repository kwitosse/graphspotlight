import {
  analyzeWhatIf,
  maximumFlow,
  weightedShortestPath
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  type GraphEdge,
  type RawGraph
} from '@graphspotlight/core'

export const depot = 'S'
export const destinations = ['T', 'D'] as const
export type Destination = (typeof destinations)[number]
export type Outage = 'sa' | 'at' | null

export const stations = [
  { id: 'S', name: 'Depot', position: { x: -124, y: 7 } },
  { id: 'A', name: 'Hub A', position: { x: -31, y: -59 } },
  { id: 'B', name: 'Hub B', position: { x: -31, y: 77 } },
  { id: 'T', name: 'Target T', position: { x: 120, y: 34 } },
  { id: 'D', name: 'Target D', position: { x: 70, y: -99 } }
] as const

export const links = [
  { id: 'sa', source: 'S', target: 'A', capacity: 6, minutes: 1 },
  { id: 'sb', source: 'S', target: 'B', capacity: 5, minutes: 2 },
  { id: 'at', source: 'A', target: 'T', capacity: 4, minutes: 1 },
  { id: 'bt', source: 'B', target: 'T', capacity: 3, minutes: 3 },
  { id: 'ab', source: 'A', target: 'B', capacity: 2, minutes: 3 },
  { id: 'ad', source: 'A', target: 'D', capacity: 1, minutes: 1 }
] as const

type LinkData = { readonly capacity: number; readonly minutes: number }

const original = {
  nodes: stations.map(({ id, position }) => ({
    id,
    position: { ...position }
  })),
  edges: links.map(({ id, source, target, capacity, minutes }) => ({
    id,
    source,
    target,
    directed: true,
    data: { capacity, minutes }
  }))
} satisfies RawGraph<unknown, LinkData>
const sourceStore = createGraphStore(original)

export function sourceSnapshot() {
  return sourceStore.snapshot()
}

function linkData(edge: GraphEdge<LinkData>): LinkData {
  if (!edge.data)
    throw new Error(`Edge ${edge.id} is missing travel time or capacity.`)
  return edge.data
}

export function analyzeNetwork(outage: Outage) {
  const snapshot = sourceSnapshot()
  const reachability = analyzeWhatIf(
    snapshot,
    {
      hypothesis: outage ? `Link outage ${outage}` : 'Baseline',
      removedEdgeIds: outage ? [outage] : []
    },
    { roots: [depot], direction: 'out' }
  )
  if (reachability.status !== 'complete') throw new Error(reachability.message)

  // Both weighted calculations read the same edge set. The canonical store
  // is never written to, and the renderer can still show the disabled link.
  const scenario = outage
    ? createGraphStore({
        nodes: original.nodes,
        edges: original.edges.filter(({ id }) => id !== outage)
      }).snapshot()
    : snapshot
  const reachable = new Set(reachability.scenario.reachableNodeIds)

  function measure(target: Destination) {
    const route = weightedShortestPath(scenario, depot, target, {
      direction: 'out',
      weight: (edge) => linkData(edge).minutes
    })
    const flow = maximumFlow(scenario, depot, target, {
      projection: 'directed',
      capacity: (edge) => linkData(edge).capacity
    })
    if (flow?.status !== 'complete')
      throw new Error(`Maximum flow for ${target} is unavailable.`)
    return { reachable: reachable.has(target), route, throughput: flow.value }
  }

  return { reachable, targets: { T: measure('T'), D: measure('D') } }
}
