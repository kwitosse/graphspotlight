import type {
  GraphAttributeValue,
  GraphAttributes,
  GraphId,
  Point,
  RawEdge,
  RawGraph,
  RawNode
} from '@graphspotlight/core'
export { captureGraphologySnapshot } from './snapshot-capture.js'
export type {
  ObservableGraphologyLike,
  GraphologyCaptureOptions,
  GraphologySnapshotMapping,
  GraphologySnapshotCapture,
  GraphologySnapshotReport
} from './snapshot-capture.js'
export { createGraphologyPullBridge } from './pull-bridge.js'
export type {
  GraphologyPullBridgeOptions,
  GraphologyPullResult,
  GraphologyPullBridge
} from './pull-bridge.js'
export { graphSnapshotToGraphology } from './snapshot-export.js'
export type {
  GraphologySerializedSnapshot,
  GraphologyExportValue,
  GraphologyExportAttributes,
  GraphologySnapshotExportOptions,
  GraphologySnapshotExport
} from './snapshot-export.js'
export { GraphologySnapshotError } from './snapshot-json.js'
export type { GraphologySnapshotLimits } from './snapshot-json.js'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const graphologyAdapterPackageName = '@graphspotlight/adapter-graphology'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const graphologyAdapterPackageArea = 'adapter'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const graphologyAdapterPackageDependencies = [
  '@graphspotlight/core'
] as const

export type GraphologyAttributes = Readonly<Record<string, unknown>>

export interface GraphologyLike<
  NodeAttributes extends GraphologyAttributes = GraphologyAttributes,
  EdgeAttributes extends GraphologyAttributes = GraphologyAttributes
> {
  forEachNode(
    callback: (nodeId: GraphId, attributes: NodeAttributes) => void
  ): void
  forEachEdge(
    callback: (
      edgeId: GraphId,
      attributes: EdgeAttributes,
      sourceId: GraphId,
      targetId: GraphId,
      sourceAttributes: NodeAttributes,
      targetAttributes: NodeAttributes,
      undirected: boolean
    ) => void
  ): void
}

export interface GraphologyAdapterOptions<
  NodeAttributes extends GraphologyAttributes = GraphologyAttributes,
  EdgeAttributes extends GraphologyAttributes = GraphologyAttributes,
  NodeData = NodeAttributes,
  EdgeData = EdgeAttributes
> {
  readonly mapNodeData?: (
    nodeId: GraphId,
    attributes: NodeAttributes
  ) => NodeData | undefined
  readonly mapEdgeData?: (
    edgeId: GraphId,
    attributes: EdgeAttributes,
    sourceId: GraphId,
    targetId: GraphId
  ) => EdgeData | undefined
  readonly getNodeLabel?: (
    nodeId: GraphId,
    attributes: NodeAttributes
  ) => string | undefined
  readonly getEdgeLabel?: (
    edgeId: GraphId,
    attributes: EdgeAttributes
  ) => string | undefined
  readonly getNodePosition?: (
    nodeId: GraphId,
    attributes: NodeAttributes
  ) => Point | null | undefined
  readonly mapNodeAttributes?: (
    nodeId: GraphId,
    attributes: NodeAttributes
  ) => GraphAttributes | undefined
  readonly mapEdgeAttributes?: (
    edgeId: GraphId,
    attributes: EdgeAttributes,
    sourceId: GraphId,
    targetId: GraphId
  ) => GraphAttributes | undefined
}

export function graphologyToRawGraph<
  NodeAttributes extends GraphologyAttributes = GraphologyAttributes,
  EdgeAttributes extends GraphologyAttributes = GraphologyAttributes,
  NodeData = NodeAttributes,
  EdgeData = EdgeAttributes
>(
  graph: GraphologyLike<NodeAttributes, EdgeAttributes>,
  options: GraphologyAdapterOptions<
    NodeAttributes,
    EdgeAttributes,
    NodeData,
    EdgeData
  > = {}
): RawGraph<NodeData, EdgeData> {
  const nodes: RawNode<NodeData>[] = []
  const edges: RawEdge<EdgeData>[] = []

  graph.forEachNode((nodeId, attributes) => {
    const node: RawNode<NodeData> = {
      id: nodeId,
      attributes:
        options.mapNodeAttributes?.(nodeId, attributes) ??
        graphoraAttributesFromGraphology(attributes)
    }

    const label =
      options.getNodeLabel?.(nodeId, attributes) ?? defaultLabel(attributes)
    if (label !== undefined) {
      node.label = label
    }

    const position =
      options.getNodePosition?.(nodeId, attributes) ??
      defaultPosition(attributes)
    if (position) {
      node.position = position
    }

    const data = options.mapNodeData
      ? options.mapNodeData(nodeId, attributes)
      : (attributes as unknown as NodeData)
    if (data !== undefined) {
      node.data = data
    }

    nodes.push(node)
  })

  graph.forEachEdge(
    (
      edgeId,
      attributes,
      sourceId,
      targetId,
      _sourceAttributes,
      _targetAttributes,
      undirected
    ) => {
      const edge: RawEdge<EdgeData> = {
        id: edgeId,
        source: sourceId,
        target: targetId,
        directed: !undirected,
        attributes:
          options.mapEdgeAttributes?.(edgeId, attributes, sourceId, targetId) ??
          graphoraAttributesFromGraphology(attributes)
      }

      const label =
        options.getEdgeLabel?.(edgeId, attributes) ?? defaultLabel(attributes)
      if (label !== undefined) {
        edge.label = label
      }

      const data = options.mapEdgeData
        ? options.mapEdgeData(edgeId, attributes, sourceId, targetId)
        : (attributes as unknown as EdgeData)
      if (data !== undefined) {
        edge.data = data
      }

      edges.push(edge)
    }
  )

  return { nodes, edges }
}

export const fromGraphology = graphologyToRawGraph

export function graphoraAttributesFromGraphology(
  attributes: GraphologyAttributes,
  reservedKeys: readonly string[] = ['label', 'x', 'y']
): GraphAttributes {
  const reserved = new Set(reservedKeys)
  const result: GraphAttributes = {}

  for (const [key, value] of Object.entries(attributes)) {
    if (reserved.has(key)) {
      continue
    }
    if (isGraphAttributeValue(value)) {
      // A plain assignment to "__proto__" would replace the prototype.
      Object.defineProperty(result, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true
      })
    }
  }

  return result
}

function defaultLabel(attributes: GraphologyAttributes): string | undefined {
  return typeof attributes.label === 'string' ? attributes.label : undefined
}

function defaultPosition(attributes: GraphologyAttributes): Point | null {
  const { x, y } = attributes

  if (typeof x !== 'number' || typeof y !== 'number') {
    return null
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null
  }

  return { x, y }
}

/** Same values the core store accepts; dates, class instances and cycles are not among them. */
function isGraphAttributeValue(
  value: unknown,
  ancestors: readonly object[] = []
): value is GraphAttributeValue {
  if (value === null) {
    return true
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return Number.isFinite(value as number) || typeof value !== 'number'
  }
  if (typeof value !== 'object' || ancestors.includes(value)) {
    return false
  }

  const path = [...ancestors, value]
  if (Array.isArray(value)) {
    // Array.from turns the holes of a sparse array into undefined.
    return Array.from(value).every((item) => isGraphAttributeValue(item, path))
  }

  const prototype: unknown = Object.getPrototypeOf(value)
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.values(value).every((item) => isGraphAttributeValue(item, path))
  )
}
