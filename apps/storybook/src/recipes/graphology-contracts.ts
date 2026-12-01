import { MultiGraph } from 'graphology'
import { createGraphStore } from '@graphspotlight/core'
import {
  captureGraphologySnapshot,
  createGraphologyPullBridge,
  graphologyToRawGraph,
  graphoraAttributesFromGraphology,
  graphSnapshotToGraphology,
  GraphologySnapshotError,
  type GraphologyAdapterOptions,
  type GraphologyAttributes,
  type GraphologyExportAttributes,
  type GraphologyExportValue,
  type GraphologyLike,
  type GraphologyPullResult,
  type GraphologySerializedSnapshot,
  type GraphologySnapshotExportOptions,
  type GraphologySnapshotLimits,
  type GraphologySnapshotReport,
  type ObservableGraphologyLike
} from '@graphspotlight/adapter-graphology'

function services() {
  const graph = new MultiGraph({
    type: 'mixed',
    multi: true,
    allowSelfLoops: true
  })
  graph.setAttribute('environment', 'staging')
  graph.addNode('gateway', {
    service: 'Gateway',
    capacity: 10,
    location: { column: 1 }
  })
  graph.addNode('orders', {
    service: 'Orders',
    capacity: 5,
    location: { column: 2 }
  })
  graph.addDirectedEdgeWithKey('request', 'gateway', 'orders', {
    protocol: 'HTTP',
    capacity: 3
  })
  graph.addUndirectedEdgeWithKey('sync', 'gateway', 'orders', {
    protocol: 'Sync',
    capacity: 2
  })
  return graph
}

function readSource(source: ObservableGraphologyLike) {
  let additions = 0
  const count = () => additions++
  return {
    topology: {
      nodes: source.order,
      edges: source.size,
      type: source.type,
      multi: source.multi,
      allowsLoops: source.allowSelfLoops
    },
    graphAttributes: source.getAttributes?.(),
    observeAddition(add: () => void) {
      source.on('nodeAdded', count)
      try {
        add()
      } finally {
        source.removeListener('nodeAdded', count)
      }
      return additions
    }
  }
}

function tally(source: GraphologyLike) {
  const nodeIds: string[] = []
  const relationships: string[] = []
  source.forEachNode((id) => nodeIds.push(String(id)))
  source.forEachEdge((key, _data, from, to, _a, _b, undirected) =>
    relationships.push(
      String(key) + ': ' + from + (undirected ? ' ↔ ' : ' → ') + to
    )
  )
  return { nodeIds, relationships }
}

function capacity(attributes: GraphologyAttributes) {
  return typeof attributes.capacity === 'number' ? attributes.capacity : 0
}

export function inspectGraphologyMapping() {
  const source = services()
  const input: GraphologyLike = source
  const options: GraphologyAdapterOptions = {
    getNodeLabel: (_id, attrs) => String(attrs.service),
    getEdgeLabel: (_id, attrs) => String(attrs.protocol),
    getNodePosition: (id) => ({ x: id === 'gateway' ? 0 : 100, y: 25 }),
    mapNodeData: (_id, attrs) => ({ remaining: capacity(attrs) }),
    mapEdgeData: (_id, attrs) => ({ requestBudget: capacity(attrs) }),
    mapNodeAttributes: (_id, attrs) =>
      graphoraAttributesFromGraphology(attrs, ['service', 'location']),
    mapEdgeAttributes: (_id, attrs) => ({
      style: attrs.protocol === 'HTTP' ? 'dashed' : 'solid'
    })
  }
  const raw = graphologyToRawGraph(input, options)
  const header = readSource(source)
  return {
    ...tally(input),
    topology: header.topology,
    graphAttributes: header.graphAttributes,
    graph: raw,
    observedAdditions: header.observeAddition(() => source.addNode('billing'))
  }
}

const budgets = {
  'Normal pull': {},
  'Node budget': { maxNodes: 1 },
  'Edge budget': { maxEdges: 1 },
  'Value depth': { maxDepth: 1 },
  'JSON entries': { maxEntries: 2 },
  'String budget': { maxStringUnits: 2 },
  'Mapper rejects source': {}
} satisfies Record<string, GraphologySnapshotLimits>

export type GraphologyPreset = keyof typeof budgets
export const graphologyPresets = Object.keys(budgets) as GraphologyPreset[]

function summarizeCapture({
  nodes,
  edges,
  graphAttributeKeysExcluded
}: GraphologySnapshotReport) {
  return { nodes, edges, graphAttributeKeysExcluded }
}

function viewPull(result: GraphologyPullResult) {
  const {
    attempt,
    status,
    phase,
    cause,
    report,
    reconciliation,
    targetCommitted,
    targetVersion
  } = result
  return {
    attempt,
    status,
    phase,
    report,
    reconciliation,
    targetCommitted,
    targetVersion,
    error:
      cause instanceof GraphologySnapshotError
        ? { code: cause.code, path: cause.path, message: cause.message }
        : cause instanceof Error
          ? { message: cause.message }
          : undefined
  }
}

export function inspectGraphologyPull(preset: GraphologyPreset) {
  const source = services()
  const store = createGraphStore()
  const captured = captureGraphologySnapshot(source)
  const bridge = createGraphologyPullBridge({
    source,
    store,
    limits: budgets[preset],
    mapping:
      preset === 'Mapper rejects source'
        ? {
            getNodeLabel(id) {
              throw new GraphologySnapshotError(
                'required-label',
                'A display label is required.',
                ['nodes', String(id), 'label']
              )
            }
          }
        : undefined
  })
  try {
    const first = viewPull(bridge.pull())
    if (!first.targetCommitted)
      return { first, retained: store.snapshot().nodes.length }
    const unchanged = viewPull(bridge.pull())
    source.setNodeAttribute('gateway', 'capacity', 12)
    const updated = viewPull(bridge.pull())
    return {
      first,
      unchanged,
      updated,
      captured: summarizeCapture(captured.report),
      retained: store.snapshot().nodes.length
    }
  } finally {
    bridge.dispose()
  }
}

export function inspectGraphologyExport(projectAttributes: boolean) {
  const source = services()
  const captured = captureGraphologySnapshot(source)
  const store = createGraphStore(captured.graph)
  const limits: GraphologySnapshotLimits = { maxDiagnosticIds: 1 }
  const exportedMetadata: GraphologyExportValue = {
    inventory: { revision: 2, owners: ['operations'] }
  }
  const options: GraphologySnapshotExportOptions = {
    limits,
    ...(projectAttributes
      ? {
          mapNodeAttributes: (node) => ({
            ...node.attributes,
            copiedLabel: node.id === 'gateway' ? 'Gateway' : 'Orders',
            metadata: exportedMetadata
          }),
          mapEdgeAttributes: (edge) => ({ ...edge.attributes, kind: 'request' })
        }
      : {})
  }
  const result = graphSnapshotToGraphology(store.snapshot(), options)
  const output: GraphologySerializedSnapshot = result.graph
  const firstNodeAttributes: GraphologyExportAttributes =
    output.nodes[0].attributes
  const firstCapacity: GraphologyExportValue = firstNodeAttributes.capacity
  const consumer = new MultiGraph({
    type: output.options.type,
    multi: output.options.multi,
    allowSelfLoops: output.options.allowSelfLoops
  })
  consumer.import(output)
  return {
    serialized: {
      attributes: output.attributes,
      nodes: output.nodes.map(({ key, attributes }) => ({ key, attributes })),
      edges: output.edges.map(
        ({ key, source, target, attributes, undirected }) => ({
          key,
          source,
          target,
          attributes,
          undirected
        })
      )
    },
    firstCapacity,
    downstream: {
      nodes: consumer.order,
      edges: consumer.size,
      directed: !consumer.isUndirected('request')
    },
    report: {
      ...result.report,
      edges: result.report.edges,
      nodes: result.report.nodes,
      numericEdgeKeys: result.report.numericEdgeKeys
    }
  }
}
