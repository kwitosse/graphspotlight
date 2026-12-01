import {
  analyticsPackageArea,
  analyticsPackageDependencies,
  createGraphAnalysisIndex,
  kShortestPaths,
  maximumFlow,
  type EdgeFlow,
  type FlowPath,
  type FlowProjection,
  type GraphAnalysisIndex,
  type KShortestPathsOptions,
  type MaximumFlowOptions,
  type MinimumCut,
  type PathSearchStatus,
  type TraversalDirection,
  type WeightedPath
} from '@graphspotlight/analytics'
import {
  compareGraphSourceContents,
  createGraphStore,
  type GraphSnapshotChanges,
  type RawGraph
} from '@graphspotlight/core'

const data = { team: 'Platform' }
export const serviceGraph = {
  nodes: [{ id: 'api', data }, { id: 'cache' }, { id: 'worker' }, { id: 'db' }],
  edges: [
    {
      id: 'fast',
      source: 'api',
      target: 'cache',
      data: { cost: 1, throughput: 3 }
    },
    {
      id: 'parallel',
      source: 'api',
      target: 'cache',
      data: { cost: 3, throughput: 1 }
    },
    {
      id: 'read',
      source: 'cache',
      target: 'db',
      data: { cost: 2, throughput: 3 }
    },
    {
      id: 'submit',
      source: 'api',
      target: 'worker',
      data: { cost: 1, throughput: 2 }
    },
    {
      id: 'write',
      source: 'worker',
      target: 'db',
      data: { cost: 4, throughput: 2 }
    },
    {
      id: 'return',
      source: 'db',
      target: 'api',
      data: { cost: 12, throughput: 7 }
    }
  ]
} satisfies RawGraph
type ServiceEdge = (typeof serviceGraph.edges)[number]['data']

const snapshot = createGraphStore(serviceGraph).snapshot()

function connectionIndex(index: GraphAnalysisIndex) {
  const { nodes, edges, nodeIds, nodeById, outgoing, incoming, incident } =
    index
  return {
    nodeIds,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    source: nodeById.get('api')?.id,
    outbound: outgoing.get('api'),
    inbound: incoming.get('api'),
    neighbors: incident.get('api')
  }
}

function path({ nodeIds, edgeIds, totalWeight }: WeightedPath) {
  return { nodeIds, edgeIds, totalWeight }
}

function carrying({ edgeId, fromId, toId, flow, capacity }: EdgeFlow) {
  return { edgeId, fromId, toId, flow, capacity }
}

function flowPath({ nodeIds, edgeIds, flow }: FlowPath) {
  return { nodeIds, edgeIds, flow }
}

function cut(value: MinimumCut | null) {
  if (!value) return null
  const { sourceSideNodeIds, sinkSideNodeIds, edgeIds, capacity } = value
  return { sourceSideNodeIds, sinkSideNodeIds, edgeIds, capacity }
}

export function inspectRoutes(reverse: boolean, limited: boolean) {
  const direction: TraversalDirection = reverse ? 'in' : 'out'
  const maxEdgeVisits = limited ? 1 : 500
  const opts: KShortestPathsOptions<ServiceEdge> = {
    k: 3,
    direction,
    maxEdgeVisits,
    weight: (edge) => edge.data?.cost ?? 1
  }
  const result = kShortestPaths(snapshot, 'api', 'db', opts)
  if (!result) throw new Error('Service endpoints are missing.')
  const status: PathSearchStatus = result.status
  return {
    status,
    budget: maxEdgeVisits,
    edgeVisits: result.edgeVisits,
    paths: result.paths.map(path),
    index: connectionIndex(createGraphAnalysisIndex(snapshot)),
    packageArea: analyticsPackageArea,
    dependencies: analyticsPackageDependencies
  }
}

export function inspectFlow(undirected: boolean, limited: boolean) {
  const projection: FlowProjection = undirected ? 'undirected' : 'directed'
  const opts: MaximumFlowOptions<ServiceEdge> = {
    projection,
    maxEdgeVisits: limited ? 1 : 5000,
    capacity: (edge) => edge.data?.throughput ?? 0
  }
  const result = maximumFlow(snapshot, 'api', 'db', opts)
  if (!result) throw new Error('Service endpoints are missing.')
  const {
    sourceId,
    sinkId,
    status,
    value,
    augmentations,
    edgeVisits,
    edgeFlows,
    paths,
    minimumCut
  } = result
  return {
    projection,
    sourceId,
    sinkId,
    status,
    value,
    augmentations,
    edgeVisits,
    carrying: edgeFlows.map(carrying),
    paths: paths.map(flowPath),
    minimumCut: cut(minimumCut)
  }
}

export function inspectSourceChanges(change: boolean) {
  const incoming = change
    ? createGraphStore({
        nodes: serviceGraph.nodes.map((node) =>
          node.id === 'api' ? { ...node, data: { ...data } } : node
        ),
        edges: serviceGraph.edges.map((edge) =>
          edge.id === 'read' ? { ...edge, target: 'worker' } : edge
        )
      }).snapshot()
    : createGraphStore(serviceGraph).snapshot()
  const { changed, nodeKeys, edgeKeys }: GraphSnapshotChanges =
    compareGraphSourceContents(snapshot, incoming)
  return { changed, changedNodes: [...nodeKeys], changedEdges: [...edgeKeys] }
}
