import {
  GraphError,
  GraphStore,
  compareGraphSnapshots,
  createNeighborLoader,
  createRawGraphFromRecords,
  type GraphEdgeChangeField,
  type GraphEvent,
  type GraphEventBase,
  type GraphId,
  type InternalGraphId,
  type LayoutAdjacency,
  type LayoutGraphSnapshot,
  type RecordAccessor,
  type Unsubscribe
} from '@graphspotlight/core'
import {
  LayoutPipeline,
  type LayoutPipelineContext
} from '@graphspotlight/layouts'

type Service = { key: number; title: string }
type Dependency = { from: number; to: number; id: string; score: number }

function publication(event: GraphEvent<Service, Dependency>) {
  const envelope: GraphEventBase = event
  const base = { revision: envelope.version, channel: envelope.type }
  switch (event.type) {
    case 'graph:loaded':
      return {
        ...base,
        type: event.type,
        nodes: event.nodeCount,
        edges: event.edgeCount
      }
    case 'graph:cleared':
      return { ...base, type: event.type }
    case 'node:added':
      return { ...base, type: event.type, added: event.nodeId }
    case 'node:updated':
      return { ...base, type: event.type, change: event.change }
    case 'node:removed':
      return { ...base, type: event.type, removed: event.nodeId }
    case 'edge:added':
      return { ...base, type: event.type, id: event.edgeId, key: event.edgeKey }
    case 'edge:removed':
      return { ...base, type: event.type, removed: event.edgeId }
    case 'edge:updated':
      return { ...base, type: event.type, change: event.change }
    case 'node:position-updated':
      return { ...base, type: event.type, moved: event.nodeId }
    case 'node:positions-updated':
      return { ...base, type: event.type, moved: event.nodeIds }
    default:
      return base
  }
}

function serviceKey(missingKey: boolean): RecordAccessor<Service, GraphId> {
  return ({ key }, index) => {
    if (missingKey && index === 1)
      throw new GraphError([
        {
          code: 'INVALID_NODE',
          itemType: 'node',
          field: 'key',
          message: 'Every inventory record needs a service key.'
        }
      ])
    return key
  }
}

async function inspectLayout(store: GraphStore<Service, Dependency>) {
  const outgoing = new Map<InternalGraphId, readonly InternalGraphId[]>()
  const incoming = new Map<InternalGraphId, readonly InternalGraphId[]>()
  const incident = new Map<InternalGraphId, readonly InternalGraphId[]>()
  for (const { id, key } of store.getNodes()) {
    outgoing.set(
      key,
      store.getOutgoingEdges(id).map((edge) => edge.key)
    )
    incoming.set(
      key,
      store.getIncomingEdges(id).map((edge) => edge.key)
    )
    incident.set(
      key,
      store.getIncidentEdges(id).map((edge) => edge.key)
    )
  }
  const adjacency: LayoutAdjacency = { outgoing, incoming, incident }
  const graph: LayoutGraphSnapshot<Service, Dependency> = {
    ...store.snapshot(),
    adjacency
  }
  const pipeline = new LayoutPipeline<Service, Dependency>({
    constraints: { fixedNodeKeys: ['10'] },
    positions: {
      supportsConstraints: ['fixed'],
      layout: {
        name: 'inventory-columns',
        run(input, context) {
          if (
            !('adjacency' in input) ||
            !context ||
            !('constraints' in context)
          )
            throw new Error(
              'The layout needs indexed inventory and pipeline constraints.'
            )
          const phase = context as LayoutPipelineContext
          return {
            positions: input.nodes.map((node, index) => {
              const dependencies =
                input.adjacency.outgoing.get(node.key)?.length ?? 0
              const fixed = phase.constraints.fixedNodeKeys?.includes(node.key)
              return {
                id: node.id,
                key: node.key,
                position:
                  fixed && node.position
                    ? node.position
                    : { x: 45 * dependencies, y: index * 50 }
              }
            }),
            bounds: null
          }
        }
      }
    }
  })
  const result = await pipeline.run(graph)
  return {
    name: pipeline.name,
    supportsAbort: pipeline.capabilities.abortSignal,
    links: {
      outgoing: graph.adjacency.outgoing.get('10'),
      incoming: graph.adjacency.incoming.get('20'),
      incident: graph.adjacency.incident.get('20')
    },
    positions: result.positions
  }
}

export async function inspectStorePublications(mode: 'lifecycle' | 'invalid') {
  const store = new GraphStore<Service, Dependency>()
  const events: ReturnType<typeof publication>[] = []
  const stop: Unsubscribe = store.onAny((event) =>
    events.push(publication(event))
  )
  let request: { id: number; inserted: readonly GraphId[] } | undefined
  const loader = createNeighborLoader({
    store,
    maxResponseNodes: 2,
    maxResponseEdges: 2,
    transport({ requestId, nodeId, signal }) {
      if (signal.aborted) return { nodes: [] }
      if (nodeId === 10) throw new Error('Gateway inventory is unavailable.')
      request = { id: requestId, inserted: [] }
      return {
        nodes: [{ id: 30, label: 'Archive' }],
        edges: [{ id: 'archive', source: nodeId, target: 30 }]
      }
    },
    place({ requestId, result, addedNodeIds, isCurrent }) {
      if (!isCurrent() || !result.ok) return
      request = { id: requestId, inserted: result.addedNodeIds }
      store.updateNodePositions(
        addedNodeIds.map((id) => ({ id, position: { x: 40, y: 65 } }))
      )
    }
  })
  try {
    store.loadGraph(
      createRawGraphFromRecords({
        nodes: [
          { key: 10, title: 'Gateway' },
          { key: 20, title: 'Storage' }
        ],
        node: {
          id: serviceKey(mode === 'invalid'),
          label: ({ title }) => title,
          position: (_, index) => ({ x: -80 + index * 130, y: 0 })
        },
        edges: [{ from: 10, to: 20, id: 'write', score: 1 }],
        edge: {
          id: ({ id }) => id,
          source: ({ from }) => from,
          target: ({ to }) => to,
          data: (record) => ({ ...record })
        }
      })
    )
    const before = store.snapshot()
    store.updateEdgeData('write', { from: 10, to: 20, id: 'write', score: 2 })
    const comparison = compareGraphSnapshots(
      before,
      store.snapshot()
    ).edges.map((edge) => {
      const fields: readonly GraphEdgeChangeField[] = edge.fields
      return {
        id: edge.id,
        status: edge.status,
        previous: edge.before?.data?.score,
        current: edge.after?.data?.score,
        fields
      }
    })
    await loader.load(20)
    const failed = await loader.load(10)
    const failure =
      failed.error instanceof Error ? failed.error.message : undefined
    const attributeChange = store
      .nodes([20])
      .updateAttributes({ owner: 'Storage operations' })
    store.addNode({ id: 40, label: 'Temporary relay' })
    store.addEdge({ id: 'temporary', source: 10, target: 40 })
    store.updateNodeData(40, { key: 40, title: 'Relay ready' })
    store.updateNodePosition(40, { x: 10, y: 10 })
    store.removeEdge('temporary')
    store.removeNode(40)
    const layout = await inspectLayout(store)
    store.clear()
    return {
      mode,
      events,
      comparison,
      request,
      failure,
      attributeChange: attributeChange.affectedNodeIds,
      layout,
      remaining: store.snapshot().nodes.length
    }
  } catch (error) {
    if (!(error instanceof GraphError)) throw error
    return {
      mode,
      error: { code: error.code, issues: error.issues },
      events,
      remaining: store.snapshot().nodes.length
    }
  } finally {
    loader.dispose()
    stop()
  }
}
