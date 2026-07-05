import {
  createDirectedPairKey,
  createUndirectedPairKey,
  isValidGraphId,
  normalizeGraphId
} from './ids.js'
import { normalizeRawGraph } from './normalize.js'
import type {
  EdgesBetweenOptions,
  GraphBounds,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSelectors,
  GraphSnapshot,
  GraphStoreSnapshot,
  InternalGraphId,
  NeighborDirection,
  RawGraph
} from './types.js'
import { validateRawGraph } from './validate.js'

function createEmptySnapshot<
  NodeData = unknown,
  EdgeData = unknown
>(): GraphStoreSnapshot<NodeData, EdgeData> {
  return {
    nodeByKey: new Map(),
    edgeByKey: new Map(),
    nodes: Object.freeze([]),
    edges: Object.freeze([]),
    outgoingEdgeKeysByNodeKey: new Map(),
    incomingEdgeKeysByNodeKey: new Map(),
    incidentEdgeKeysByNodeKey: new Map(),
    directedEdgeKeysByPairKey: new Map(),
    undirectedEdgeKeysByPairKey: new Map(),
    bounds: null
  }
}

export class GraphStore<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphSelectors<NodeData, EdgeData> {
  private state: GraphStoreSnapshot<NodeData, EdgeData>
  private version = 0

  constructor(graph?: RawGraph<NodeData, EdgeData>) {
    this.state = createEmptySnapshot()

    if (graph !== undefined) {
      this.loadGraph(graph)
    }
  }

  loadGraph(graph: RawGraph<NodeData, EdgeData>): {
    ok: true
    version: number
  } {
    validateRawGraph<NodeData, EdgeData>(graph)
    this.state = normalizeRawGraph(graph)
    this.version += 1

    return { ok: true, version: this.version }
  }

  getNode(id: GraphId): GraphNode<NodeData> | undefined {
    if (!isValidGraphId(id)) {
      return undefined
    }

    return this.state.nodeByKey.get(normalizeGraphId(id))
  }

  getEdge(id: GraphId): GraphEdge<EdgeData> | undefined {
    if (!isValidGraphId(id)) {
      return undefined
    }

    return this.state.edgeByKey.get(normalizeGraphId(id))
  }

  getNodes(): readonly GraphNode<NodeData>[] {
    return this.state.nodes
  }

  getEdges(): readonly GraphEdge<EdgeData>[] {
    return this.state.edges
  }

  getOutgoingEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[] {
    return this.getEdgesForNodeIndex(
      this.state.outgoingEdgeKeysByNodeKey,
      nodeId
    )
  }

  getIncomingEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[] {
    return this.getEdgesForNodeIndex(
      this.state.incomingEdgeKeysByNodeKey,
      nodeId
    )
  }

  getIncidentEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[] {
    return this.getEdgesForNodeIndex(
      this.state.incidentEdgeKeysByNodeKey,
      nodeId
    )
  }

  getNeighbors(
    nodeId: GraphId,
    direction: NeighborDirection = 'both'
  ): readonly GraphNode<NodeData>[] {
    if (!isValidGraphId(nodeId)) {
      return []
    }

    const nodeKey = normalizeGraphId(nodeId)

    if (!this.state.nodeByKey.has(nodeKey)) {
      return []
    }

    const neighborKeys: InternalGraphId[] = []
    const seen = new Set<InternalGraphId>()

    const addNeighbor = (key: InternalGraphId): void => {
      if (key === nodeKey || seen.has(key)) {
        return
      }

      seen.add(key)
      neighborKeys.push(key)
    }

    if (direction === 'out' || direction === 'both') {
      for (const edge of this.getOutgoingEdges(nodeId)) {
        addNeighbor(edge.targetKey)
      }
    }

    if (direction === 'in' || direction === 'both') {
      for (const edge of this.getIncomingEdges(nodeId)) {
        addNeighbor(edge.sourceKey)
      }
    }

    return Object.freeze(
      neighborKeys
        .map((key) => this.state.nodeByKey.get(key))
        .filter((node): node is GraphNode<NodeData> => node !== undefined)
    )
  }

  getEdgesBetween(
    sourceId: GraphId,
    targetId: GraphId,
    options: EdgesBetweenOptions = {}
  ): readonly GraphEdge<EdgeData>[] {
    if (!isValidGraphId(sourceId) || !isValidGraphId(targetId)) {
      return []
    }

    const sourceKey = normalizeGraphId(sourceId)
    const targetKey = normalizeGraphId(targetId)

    if (
      !this.state.nodeByKey.has(sourceKey) ||
      !this.state.nodeByKey.has(targetKey)
    ) {
      return []
    }

    const pairKey =
      options.directed === false
        ? createUndirectedPairKey(sourceKey, targetKey)
        : createDirectedPairKey(sourceKey, targetKey)
    const index =
      options.directed === false
        ? this.state.undirectedEdgeKeysByPairKey
        : this.state.directedEdgeKeysByPairKey

    return this.resolveEdges(index.get(pairKey) ?? [])
  }

  getBounds(): GraphBounds | null {
    return this.state.bounds
  }

  getVersion(): number {
    return this.version
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return Object.freeze({
      version: this.version,
      nodes: this.state.nodes,
      edges: this.state.edges,
      bounds: this.state.bounds
    })
  }

  private getEdgesForNodeIndex(
    index: ReadonlyMap<InternalGraphId, readonly InternalGraphId[]>,
    nodeId: GraphId
  ): readonly GraphEdge<EdgeData>[] {
    if (!isValidGraphId(nodeId)) {
      return []
    }

    const nodeKey = normalizeGraphId(nodeId)

    if (!this.state.nodeByKey.has(nodeKey)) {
      return []
    }

    return this.resolveEdges(index.get(nodeKey) ?? [])
  }

  private resolveEdges(
    edgeKeys: readonly InternalGraphId[]
  ): readonly GraphEdge<EdgeData>[] {
    return Object.freeze(
      edgeKeys
        .map((key) => this.state.edgeByKey.get(key))
        .filter((edge): edge is GraphEdge<EdgeData> => edge !== undefined)
    )
  }
}

export function createGraphStore<NodeData = unknown, EdgeData = unknown>(
  graph?: RawGraph<NodeData, EdgeData>
): GraphStore<NodeData, EdgeData> {
  return new GraphStore(graph)
}
