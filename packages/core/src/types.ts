export type GraphId = string | number
export type InternalGraphId = string

export interface Point {
  x: number
  y: number
}

export type GraphAttributeValue =
  | string
  | number
  | boolean
  | null
  | readonly GraphAttributeValue[]
  | { readonly [key: string]: GraphAttributeValue }

export type GraphAttributes = Record<string, GraphAttributeValue>

export interface RawGraph<NodeData = unknown, EdgeData = unknown> {
  nodes: RawNode<NodeData>[]
  edges?: RawEdge<EdgeData>[]
}

export interface RawNode<NodeData = unknown> {
  id: GraphId
  data?: NodeData
  label?: string
  position?: Point
  attributes?: GraphAttributes
}

export interface RawEdge<EdgeData = unknown> {
  id?: GraphId
  source: GraphId
  target: GraphId
  data?: EdgeData
  label?: string
  directed?: boolean
  attributes?: GraphAttributes
}

export interface GraphNode<NodeData = unknown> {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly data?: NodeData
  readonly label?: string
  readonly attributes: Readonly<GraphAttributes>
  readonly position: Point | null
  readonly needsLayout: boolean
  readonly index: number
}

export interface GraphEdge<EdgeData = unknown> {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly source: GraphId
  readonly target: GraphId
  readonly sourceKey: InternalGraphId
  readonly targetKey: InternalGraphId
  readonly data?: EdgeData
  readonly label?: string
  readonly directed: boolean
  readonly attributes: Readonly<GraphAttributes>
  readonly generatedId: boolean
  readonly index: number
}

export type NeighborDirection = 'out' | 'in' | 'both'

export interface EdgesBetweenOptions {
  directed?: boolean
}

export interface GraphBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export interface GraphSnapshot<NodeData = unknown, EdgeData = unknown> {
  readonly version: number
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
  readonly bounds: GraphBounds | null
}

export interface LayoutGraphSnapshot<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphSnapshot<NodeData, EdgeData> {
  readonly adjacency: LayoutAdjacency
}

export interface LayoutAdjacency {
  readonly outgoing: ReadonlyMap<InternalGraphId, readonly InternalGraphId[]>
  readonly incoming: ReadonlyMap<InternalGraphId, readonly InternalGraphId[]>
  readonly incident: ReadonlyMap<InternalGraphId, readonly InternalGraphId[]>
}

export interface GraphSelectors<NodeData = unknown, EdgeData = unknown> {
  getNode(id: GraphId): GraphNode<NodeData> | undefined
  getEdge(id: GraphId): GraphEdge<EdgeData> | undefined
  getNodes(): readonly GraphNode<NodeData>[]
  getEdges(): readonly GraphEdge<EdgeData>[]
  getOutgoingEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[]
  getIncomingEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[]
  getIncidentEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[]
  getNeighbors(
    nodeId: GraphId,
    direction?: NeighborDirection
  ): readonly GraphNode<NodeData>[]
  getEdgesBetween(
    sourceId: GraphId,
    targetId: GraphId,
    options?: EdgesBetweenOptions
  ): readonly GraphEdge<EdgeData>[]
  getBounds(): GraphBounds | null
  getVersion(): number
  snapshot(): GraphSnapshot<NodeData, EdgeData>
}

export interface GraphStoreSnapshot<NodeData = unknown, EdgeData = unknown> {
  readonly nodeByKey: ReadonlyMap<InternalGraphId, GraphNode<NodeData>>
  readonly edgeByKey: ReadonlyMap<InternalGraphId, GraphEdge<EdgeData>>
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
  readonly outgoingEdgeKeysByNodeKey: ReadonlyMap<
    InternalGraphId,
    readonly InternalGraphId[]
  >
  readonly incomingEdgeKeysByNodeKey: ReadonlyMap<
    InternalGraphId,
    readonly InternalGraphId[]
  >
  readonly incidentEdgeKeysByNodeKey: ReadonlyMap<
    InternalGraphId,
    readonly InternalGraphId[]
  >
  readonly directedEdgeKeysByPairKey: ReadonlyMap<
    string,
    readonly InternalGraphId[]
  >
  readonly undirectedEdgeKeysByPairKey: ReadonlyMap<
    string,
    readonly InternalGraphId[]
  >
  readonly bounds: GraphBounds | null
}

export type AttributeUpdateMode = 'merge' | 'replace'

export interface GraphMutationResult {
  ok: true
  version: number
}
