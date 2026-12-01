import {
  compareGraphSnapshots,
  createGraphStore,
  createRawGraphFromRecords,
  GraphError,
  reconcileGraph,
  type GraphEvent,
  type GraphEventTarget,
  type GraphSelectors,
  type RawEdgeRecordMapper
} from '@graphspotlight/core'

interface Connection {
  id: string
  from: string
  to: string
  requests: number
  protocol: 'http' | 'events'
}

const edge: RawEdgeRecordMapper<Connection, { requests: number }> = {
  id: (row) => row.id,
  source: (row) => row.from,
  target: (row) => row.to,
  data: (row) => ({ requests: row.requests }),
  label: (row) => row.protocol.toUpperCase(),
  directed: (row) => row.protocol === 'events',
  attributes: (row) => ({ protocol: row.protocol })
}

const baseline = createRawGraphFromRecords({
  nodes: [
    { key: 'api', label: 'Gateway', x: -100, risk: 2 },
    { key: 'ledger', label: 'Ledger', x: 80, risk: 3 },
    { key: 'archive', label: 'Archive', x: 170, risk: 1 }
  ],
  node: {
    id: (item) => item.key,
    label: (item) => item.label,
    position: (item) => ({ x: item.x, y: 0 }),
    attributes: (item) => ({ label: item.label }),
    data: (item) => ({ risk: item.risk })
  },
  edges: [
    {
      id: 'requests',
      from: 'api',
      to: 'ledger',
      requests: 32,
      protocol: 'http'
    },
    {
      id: 'event-log',
      from: 'api',
      to: 'archive',
      requests: 6,
      protocol: 'events'
    },
    {
      id: 'archive-write',
      from: 'ledger',
      to: 'archive',
      requests: 1,
      protocol: 'events'
    }
  ],
  edge
})

function mutation(event: GraphEvent<{ risk: number }, { requests: number }>) {
  const { type, version } = event
  switch (type) {
    case 'graph:changed':
      return { type, version, reason: event.reason }
    case 'node:updated':
      return {
        type,
        version,
        id: event.nodeId,
        key: event.nodeKey,
        change: event.change,
        risk: event.node.data?.risk
      }
    case 'edge:updated':
      return {
        type,
        version,
        id: event.edgeId,
        key: event.edgeKey,
        change: event.change,
        requests: event.edge.data?.requests
      }
    case 'node:position-updated':
      return {
        type,
        version,
        id: event.nodeId,
        key: event.nodeKey,
        position: event.position
      }
    case 'node:positions-updated':
      return {
        type,
        version,
        count: event.updateCount,
        ids: event.nodeIds,
        keys: event.nodeKeys
      }
    case 'node:removed':
      return {
        type,
        version,
        id: event.nodeId,
        key: event.nodeKey,
        removedEdges: event.removedEdgeIds
      }
    case 'edge:removed':
      return {
        type,
        version,
        id: event.edgeId,
        key: event.edgeKey,
        source: event.sourceId,
        target: event.targetId
      }
    case 'graph:batch-applied':
      return {
        type,
        version,
        batch: event.batchId,
        count: event.operationCount,
        nodes: event.affectedNodeIds,
        edges: event.affectedEdgeIds,
        reasons: event.reasons
      }
    default:
      return { type, version }
  }
}

function index(read: GraphSelectors<{ risk: number }, { requests: number }>) {
  const bounds = read.getBounds()
  return {
    version: read.getVersion(),
    snapshotVersion: read.snapshot().version,
    bounds: bounds && {
      minX: bounds.minX,
      minY: bounds.minY,
      maxX: bounds.maxX,
      maxY: bounds.maxY
    },
    nodes: read.getNodes().map(({ id }) => id),
    allEdges: read.getEdges().map(({ id }) => id),
    api: read.getNode('api')?.position,
    requestCount: read.getEdge('requests')?.data?.requests,
    outgoing: read.getOutgoingEdges('api').map(({ id }) => id),
    incoming: read.getIncomingEdges('ledger').map(({ id }) => id),
    incident: read.getIncidentEdges('archive').map(({ id }) => id),
    neighbors: read.getNeighbors('api', 'out').map(({ id }) => id),
    undirectedReturn: read
      .getEdgesBetween('ledger', 'api', { directed: false })
      .map(({ id }) => id)
  }
}

export function inspectServiceRecords(
  mode: 'events' | 'upsert' | 'replace' | 'reject'
) {
  const store = createGraphStore(baseline)
  const observers: GraphEventTarget<{ risk: number }, { requests: number }> =
    store
  const before = store.snapshot()
  const events: ReturnType<typeof mutation>[] = []
  const stop = observers.onAny((event) => events.push(mutation(event)))
  let changeCount = 0
  const stopChanges = observers.on('graph:changed', () => {
    changeCount++
  })
  const equalNode = (
    a: { risk: number } | undefined,
    b: { risk: number } | undefined
  ) => a?.risk === b?.risk
  const equalEdge = (
    a: { requests: number } | undefined,
    b: { requests: number } | undefined
  ) => a?.requests === b?.requests
  try {
    if (mode === 'events') {
      store.updateNodeData('api', { risk: 5 })
      store.updateEdgeData('requests', { requests: 48 })
      store.updateNodePosition('api', { x: -60, y: 30 })
      store.updateNodePositions([
        { id: 'api', position: { x: -40, y: 5 } },
        { id: 'ledger', position: { x: 100, y: 10 } }
      ])
      store.removeEdge('event-log')
      store.removeNode('archive')
      return { mode, changeCount, events, indices: index(store) }
    }
    const change = {
      nodes: [
        {
          id: 'api',
          label: 'Gateway',
          position: { x: -20, y: 24 },
          data: { risk: 2 },
          attributes: { label: 'Gateway' }
        },
        {
          id: 'ledger',
          label: 'Ledger',
          position: { x: 95, y: 0 },
          data: { risk: 4 }
        },
        {
          id: 'canary',
          label: 'Canary',
          position: { x: 150, y: 25 },
          data: { risk: 1 }
        }
      ],
      edges: [
        {
          id: 'requests',
          source: 'api',
          target: mode === 'reject' ? 'unregistered' : 'ledger',
          data: { requests: 48 }
        },
        {
          id: 'healthcheck',
          source: 'ledger',
          target: 'canary',
          data: { requests: 3 }
        }
      ]
    }
    try {
      const published = reconcileGraph(store, change, {
        mode: mode === 'upsert' ? 'upsert' : 'replace',
        positions: mode === 'upsert' ? 'preserve' : 'replace',
        equalNodeData: equalNode,
        equalEdgeData: equalEdge
      })
      const diff = compareGraphSnapshots(before, store.snapshot(), {
        equalNodeData: equalNode,
        equalEdgeData: equalEdge,
        maxItems: 64,
        maxAttributeVisits: 160
      })
      return {
        mode,
        result: {
          addedNodeIds: published.addedNodeIds,
          updatedNodeIds: published.updatedNodeIds,
          removedNodeIds: published.removedNodeIds,
          unchangedNodeIds: published.unchangedNodeIds,
          addedEdgeIds: published.addedEdgeIds,
          updatedEdgeIds: published.updatedEdgeIds,
          removedEdgeIds: published.removedEdgeIds,
          unchangedEdgeIds: published.unchangedEdgeIds
        },
        diff: {
          beforeVersion: diff.beforeVersion,
          afterVersion: diff.afterVersion,
          moved: diff.movedNodeIds
        },
        changeCount,
        events,
        indices: index(store)
      }
    } catch (error) {
      if (!(error instanceof GraphError) || mode !== 'reject') throw error
      return {
        mode,
        versionRetained: store.getVersion() === before.version,
        issues: error.issues.map(
          ({ code, message, itemType, itemId, field }) => ({
            code,
            message,
            itemType,
            itemId,
            field
          })
        ),
        changeCount,
        events
      }
    }
  } finally {
    stopChanges()
    stop()
  }
}
