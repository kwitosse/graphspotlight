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

/** An ordered mutation that can be committed as part of an atomic batch. */
export type GraphBatchOperation<NodeData = unknown, EdgeData = unknown> =
  | { readonly type: 'add-node'; readonly node: RawNode<NodeData> }
  | {
      readonly type: 'add-edge'
      readonly edge: RawEdge<EdgeData>
      /** Preserve the provenance of a supplied, previously generated ID. */
      readonly restoreGeneratedId?: true
    }
  | { readonly type: 'remove-node'; readonly id: GraphId }
  | { readonly type: 'remove-edge'; readonly id: GraphId }
  | {
      readonly type: 'update-node-label'
      readonly id: GraphId
      readonly label: string | undefined
    }
  | {
      readonly type: 'update-edge-label'
      readonly id: GraphId
      readonly label: string | undefined
    }
  | {
      readonly type: 'update-edge-endpoints'
      readonly id: GraphId
      readonly source: GraphId
      readonly target: GraphId
      readonly directed?: boolean
    }
  | {
      readonly type: 'update-node-data'
      readonly id: GraphId
      readonly data: NodeData
    }
  | {
      readonly type: 'update-edge-data'
      readonly id: GraphId
      readonly data: EdgeData
    }
  | {
      readonly type: 'update-node-attributes'
      readonly id: GraphId
      readonly attributes: GraphAttributes
      readonly mode?: AttributeUpdateMode
    }
  | {
      readonly type: 'update-edge-attributes'
      readonly id: GraphId
      readonly attributes: GraphAttributes
      readonly mode?: AttributeUpdateMode
    }
  | {
      readonly type: 'update-node-position'
      readonly id: GraphId
      readonly position: Point | null
    }

/** Options for correlating a batch with application work. */
export interface GraphBatchOptions {
  /**
   * A nonempty correlation label. Labels are not required to be globally
   * unique. The store derives one from the committed version when omitted.
   */
  readonly id?: string
  /**
   * Observe the committed result before graph events are dispatched. Empty and
   * rejected batches do not call this hook. The graph is already committed.
   */
  readonly onCommit?: (result: GraphBatchMutationResult) => void
}

/** The aggregate result of a successful batch or empty no-op. */
export interface GraphBatchMutationResult extends GraphMutationResult {
  readonly batchId: string
  readonly operationCount: number
  readonly affectedNodeIds: readonly GraphId[]
  readonly affectedEdgeIds: readonly GraphId[]
}

export interface NodePositionUpdate {
  readonly id: GraphId
  readonly position: Point | null
}

export type GraphEvent<NodeData = unknown, EdgeData = unknown> =
  | GraphLoadedEvent
  | GraphClearedEvent
  | NodeAddedEvent<NodeData>
  | NodeRemovedEvent
  | NodeUpdatedEvent<NodeData>
  | EdgeAddedEvent<EdgeData>
  | EdgeRemovedEvent
  | EdgeUpdatedEvent<EdgeData>
  | NodePositionUpdatedEvent
  | NodePositionsUpdatedEvent
  | GraphBatchAppliedEvent
  | GraphChangedEvent

export interface GraphEventBase {
  readonly type: string
  readonly version: number
}

export interface GraphLoadedEvent extends GraphEventBase {
  readonly type: 'graph:loaded'
  readonly nodeCount: number
  readonly edgeCount: number
}

export interface GraphClearedEvent extends GraphEventBase {
  readonly type: 'graph:cleared'
}

export interface NodeAddedEvent<NodeData = unknown> extends GraphEventBase {
  readonly type: 'node:added'
  readonly nodeId: GraphId
  readonly nodeKey: InternalGraphId
  readonly node: GraphNode<NodeData>
}

export interface NodeRemovedEvent extends GraphEventBase {
  readonly type: 'node:removed'
  readonly nodeId: GraphId
  readonly nodeKey: InternalGraphId
  readonly removedEdgeIds: readonly GraphId[]
}

export interface NodeUpdatedEvent<NodeData = unknown> extends GraphEventBase {
  readonly type: 'node:updated'
  readonly nodeId: GraphId
  readonly nodeKey: InternalGraphId
  readonly node: GraphNode<NodeData>
  readonly change: 'data' | 'attributes'
}

export interface EdgeAddedEvent<EdgeData = unknown> extends GraphEventBase {
  readonly type: 'edge:added'
  readonly edgeId: GraphId
  readonly edgeKey: InternalGraphId
  readonly edge: GraphEdge<EdgeData>
}

export interface EdgeRemovedEvent extends GraphEventBase {
  readonly type: 'edge:removed'
  readonly edgeId: GraphId
  readonly edgeKey: InternalGraphId
  readonly sourceId: GraphId
  readonly targetId: GraphId
}

export interface EdgeUpdatedEvent<EdgeData = unknown> extends GraphEventBase {
  readonly type: 'edge:updated'
  readonly edgeId: GraphId
  readonly edgeKey: InternalGraphId
  readonly edge: GraphEdge<EdgeData>
  readonly change: 'data' | 'attributes'
}

export interface NodePositionUpdatedEvent extends GraphEventBase {
  readonly type: 'node:position-updated'
  readonly nodeId: GraphId
  readonly nodeKey: InternalGraphId
  readonly position: Point | null
}

export interface NodePositionsUpdatedEvent extends GraphEventBase {
  readonly type: 'node:positions-updated'
  readonly updateCount: number
  readonly nodeIds: readonly GraphId[]
  readonly nodeKeys: readonly InternalGraphId[]
}

/** Mutation categories represented by a batch summary. */
export type GraphBatchReason =
  | 'node:add'
  | 'node:remove'
  | 'node:update'
  | 'edge:add'
  | 'edge:remove'
  | 'edge:update'
  | 'position:update'

/** Aggregate event published after a nonempty batch commits. */
export interface GraphBatchAppliedEvent extends GraphEventBase {
  readonly type: 'graph:batch-applied'
  readonly batchId: string
  readonly operationCount: number
  readonly affectedNodeIds: readonly GraphId[]
  readonly affectedEdgeIds: readonly GraphId[]
  readonly reasons: readonly GraphBatchReason[]
}

export type GraphChangedReason =
  | 'load'
  | 'clear'
  | 'node:add'
  | 'node:remove'
  | 'node:update'
  | 'edge:add'
  | 'edge:remove'
  | 'edge:update'
  | 'position:update'
  | 'batch'

export interface GraphChangedEvent extends GraphEventBase {
  readonly type: 'graph:changed'
  readonly reason: GraphChangedReason
}

export type GraphEventType = GraphEvent['type']

export type Unsubscribe = () => void

export interface GraphEventTarget<NodeData = unknown, EdgeData = unknown> {
  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe
  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe
}
