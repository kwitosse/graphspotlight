import {
  type GraphSnapshot,
  type GraphNode,
  type GraphEdge,
  type GraphAttributes
} from '@graphspotlight/core'
import {
  JsonWork,
  GraphologySnapshotError,
  plainOptions,
  snapshotLimits,
  snapshotKey,
  type GraphologySnapshotLimits
} from './snapshot-json.js'

/** Detached mutable JSON values handed to the external consumer. */
export type GraphologyExportValue =
  | null
  | string
  | number
  | boolean
  | GraphologyExportValue[]
  | { [key: string]: GraphologyExportValue }
export type GraphologyExportAttributes = Record<string, GraphologyExportValue>
export interface GraphologySerializedSnapshot {
  attributes: GraphologyExportAttributes
  options: { type: 'mixed'; multi: true; allowSelfLoops: true }
  nodes: { key: string; attributes: GraphologyExportAttributes }[]
  edges: {
    key: string
    source: string
    target: string
    undirected: boolean
    attributes: GraphologyExportAttributes
  }[]
}
export interface GraphologySnapshotExportOptions<N = unknown, E = unknown> {
  readonly limits?: GraphologySnapshotLimits
  readonly mapNodeAttributes?: (node: GraphNode<N>) => GraphAttributes
  readonly mapEdgeAttributes?: (edge: GraphEdge<E>) => GraphAttributes
}
export interface GraphologySnapshotExport {
  readonly graph: GraphologySerializedSnapshot
  readonly report: Readonly<{
    nodes: number
    edges: number
    nodeDataOmitted: number
    edgeDataOmitted: number
    numericNodeKeys: number
    numericEdgeKeys: number
    omittedDataSampleIds: readonly string[]
    samplesTruncated: boolean
  }>
}
/** Pure serialized projection. It never writes an external Graphology consumer. */
export function graphSnapshotToGraphology<N, E>(
  snapshot: GraphSnapshot<N, E>,
  options: GraphologySnapshotExportOptions<N, E> = {}
): GraphologySnapshotExport {
  plainOptions(options, ['limits', 'mapNodeAttributes', 'mapEdgeAttributes'])
  for (const value of [options.mapNodeAttributes, options.mapEdgeAttributes])
    if (value !== undefined && typeof value !== 'function')
      throw new GraphologySnapshotError(
        'mapping',
        'Export attribute mapper must be a function.'
      )
  const limits = snapshotLimits(options.limits),
    work = new JsonWork(limits)
  if (
    snapshot.nodes.length > limits.maxNodes ||
    snapshot.edges.length > limits.maxEdges
  )
    throw new GraphologySnapshotError(
      'graph-budget',
      'Export node/edge budget exceeded.'
    )
  const nodeKeys = new Set<string>(),
    edgeKeys = new Set<string>(),
    samples: string[] = []
  let nodeDataOmitted = 0,
    edgeDataOmitted = 0,
    numericNodeKeys = 0,
    numericEdgeKeys = 0,
    omittedTotal = 0
  const omit = (key: string) => {
    omittedTotal++
    if (samples.length < limits.maxDiagnosticIds) samples.push(key)
  }
  const key = (id: string | number, stored: string, keys: Set<string>) => {
    if (snapshotKey(id) !== stored || keys.has(stored))
      throw new GraphologySnapshotError(
        'id',
        'Invalid or duplicate normalized snapshot key.'
      )
    work.text(stored)
    keys.add(stored)
    return stored
  }
  const defaultAttributes = (
    attributes: GraphAttributes,
    label: string | undefined,
    position?: { x: number; y: number } | null
  ) => {
    for (const field of ['label', 'x', 'y'])
      if (Object.hasOwn(attributes, field))
        throw new GraphologySnapshotError(
          'attribute-collision',
          `Reserved Graphology projection attribute ${field}.`
        )
    return {
      ...attributes,
      ...(label === undefined ? {} : { label }),
      ...(position ? { x: position.x, y: position.y } : {})
    }
  }
  const attributes = (input: GraphAttributes) => {
    const output = work.copy(input, false)
    if (!output || typeof output !== 'object' || Array.isArray(output))
      throw new GraphologySnapshotError(
        'attributes',
        'Export attributes require a plain JSON object.'
      )
    return output as GraphologyExportAttributes
  }
  const nodes = snapshot.nodes.map((node) => {
    const nodeKey = key(node.id, node.key, nodeKeys)
    if (typeof node.id === 'number') numericNodeKeys++
    if (node.data !== undefined && !options.mapNodeAttributes) {
      nodeDataOmitted++
      omit(nodeKey)
    }
    return {
      key: nodeKey,
      attributes: attributes(
        options.mapNodeAttributes
          ? options.mapNodeAttributes(node)
          : defaultAttributes(node.attributes, node.label, node.position)
      )
    }
  })
  const edges = snapshot.edges.map((edge) => {
    const edgeKey = key(edge.id, edge.key, edgeKeys)
    if (
      !nodeKeys.has(edge.sourceKey) ||
      !nodeKeys.has(edge.targetKey) ||
      snapshotKey(edge.source) !== edge.sourceKey ||
      snapshotKey(edge.target) !== edge.targetKey ||
      typeof edge.directed !== 'boolean'
    )
      throw new GraphologySnapshotError(
        'endpoint',
        'Export endpoint or direction mismatch.'
      )
    if (typeof edge.id === 'number') numericEdgeKeys++
    if (edge.data !== undefined && !options.mapEdgeAttributes) {
      edgeDataOmitted++
      omit(edgeKey)
    }
    return {
      key: edgeKey,
      source: edge.sourceKey,
      target: edge.targetKey,
      undirected: !edge.directed,
      attributes: attributes(
        options.mapEdgeAttributes
          ? options.mapEdgeAttributes(edge)
          : defaultAttributes(edge.attributes, edge.label)
      )
    }
  })
  const graph: GraphologySerializedSnapshot = {
    attributes: {},
    options: { type: 'mixed', multi: true, allowSelfLoops: true },
    nodes,
    edges
  }
  return Object.freeze({
    graph,
    report: Object.freeze({
      nodes: nodes.length,
      edges: edges.length,
      nodeDataOmitted,
      edgeDataOmitted,
      numericNodeKeys,
      numericEdgeKeys,
      omittedDataSampleIds: Object.freeze(samples),
      samplesTruncated: omittedTotal > samples.length
    })
  })
}
