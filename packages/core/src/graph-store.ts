import {
  createNodeCollection,
  createEdgeCollection,
  type GraphNodeCollection,
  type GraphEdgeCollection
} from './collections.js'
import {
  createDirectedPairKey,
  createGeneratedEdgeId,
  GENERATED_EDGE_ID_PREFIX,
  createUndirectedPairKey,
  isValidGraphId,
  normalizeGraphId,
  sequenceAfterEdgeId
} from './ids.js'
import {
  calculateBounds,
  createGraphEdge,
  createGraphNode,
  createGraphStoreState,
  matchesRawGraph,
  normalizeRawGraph,
  type GraphStoreState
} from './normalize.js'
import type { EdgeListIndex } from './edge-indexes.js'
import { GraphError, type GraphIssue } from './errors.js'
import type {
  AttributeUpdateMode,
  EdgesBetweenOptions,
  GraphChangedReason,
  GraphEvent,
  GraphEventTarget,
  GraphEventType,
  GraphAttributes,
  GraphBounds,
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphBatchOptions,
  GraphBatchReason,
  GraphEdge,
  GraphId,
  GraphMutationResult,
  GraphNode,
  GraphSelectors,
  GraphSnapshot,
  InternalGraphId,
  NeighborDirection,
  NodePositionUpdate,
  Point,
  RawEdge,
  RawGraphInput,
  RawNode,
  Unsubscribe
} from './types.js'
import { missingEdgeEndMessage } from './validate.js'

// Shared only by the Core batch implementation and the SDK's edit history.
const captureBatchCommit = Symbol.for(
  '@graphspotlight/internal/capture-history-batch'
)
const restoreGeneratedEdgeId = Symbol.for(
  '@graphspotlight/internal/restore-generated-edge-id'
)
const subscribeStoreCommit = Symbol.for(
  '@graphspotlight/internal/subscribe-store-commit'
)

const prepareLoad = Symbol.for('@graphspotlight/internal/prepare-load')

let preparedLoad:
  | {
      readonly graph: unknown
      readonly state: GraphStoreState<unknown, unknown>
    }
  | undefined

/**
 * Checks a graph before its owner publishes it. A store that loads the graph
 * during `load` takes over the result instead of checking the graph again.
 */
function prepareGraphLoad<NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
) {
  const state = normalizeRawGraph(graph)
  return {
    snapshot: createSnapshot(0, state),
    load(publish: () => void): void {
      const outer = preparedLoad
      preparedLoad = { graph, state }
      try {
        publish()
      } finally {
        preparedLoad = outer
      }
    }
  }
}

function takePreparedLoad<NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
): GraphStoreState<NodeData, EdgeData> | undefined {
  if (preparedLoad === undefined || preparedLoad.graph !== graph)
    return undefined
  const state = preparedLoad.state as GraphStoreState<NodeData, EdgeData>
  // Only one store may own the state and patch its indexes.
  preparedLoad = undefined
  // An observer may have edited the graph since the check.
  return matchesRawGraph(state, graph) ? state : undefined
}

function createSnapshot<NodeData, EdgeData>(
  version: number,
  { nodes, edges, bounds }: GraphStoreState<NodeData, EdgeData>
): GraphSnapshot<NodeData, EdgeData> {
  return Object.freeze({ version, nodes, edges, bounds })
}

type GraphEventListener<NodeData, EdgeData> = (
  event: GraphEvent<NodeData, EdgeData>
) => void

interface ObserverFailure {
  readonly error: unknown
}

type GraphEventFactory<NodeData, EdgeData> = (
  version: number
) => GraphEvent<NodeData, EdgeData>

function createEmptySnapshot<
  NodeData = unknown,
  EdgeData = unknown
>(): GraphStoreState<NodeData, EdgeData> {
  return createGraphStoreState<NodeData, EdgeData>([], [])
}

// Node updates keep topology. Same ownership rule as appends: patch the private
// key index in place instead of rebuilding it for a few records.
function withUpdatedNodes<NodeData, EdgeData>(
  state: GraphStoreState<NodeData, EdgeData>,
  replacements: readonly GraphNode<NodeData>[]
): GraphStoreState<NodeData, EdgeData> {
  const nodes = [...state.nodes]
  const nodeByKey = state.nodeByKey as Map<InternalGraphId, GraphNode<NodeData>>
  let bounds = state.bounds
  // Extending the bounds per node only pays off for a few nodes.
  let recalculate = replacements.length * 8 > nodes.length
  for (const node of replacements) {
    const before = state.nodes[node.index].position
    nodes[node.index] = node
    nodeByKey.set(node.key, node)
    if (before === node.position || recalculate) continue
    recalculate = before !== null && isOnBounds(before, bounds)
    bounds = extendBounds(bounds, node.position)
  }
  return {
    ...state,
    nodes: Object.freeze(nodes),
    bounds: recalculate ? calculateBounds(nodes) : bounds
  }
}

// Only a node on the edge of the bounds can shrink them by moving.
function isOnBounds(position: Point, bounds: GraphBounds | null): boolean {
  return (
    bounds === null ||
    position.x <= bounds.minX ||
    position.x >= bounds.maxX ||
    position.y <= bounds.minY ||
    position.y >= bounds.maxY
  )
}

// Appends reuse the replaced state's private indices instead of rebuilding
// every map. The store owns `state` exclusively and never reads a replaced
// state again, so only callers that validated the whole mutation may use these.
function extendBounds(
  bounds: GraphBounds | null,
  position: Point | null | undefined
): GraphBounds | null {
  if (!position) return bounds
  const minX = bounds === null ? position.x : Math.min(bounds.minX, position.x)
  const minY = bounds === null ? position.y : Math.min(bounds.minY, position.y)
  const maxX = bounds === null ? position.x : Math.max(bounds.maxX, position.x)
  const maxY = bounds === null ? position.y : Math.max(bounds.maxY, position.y)
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

function withAppendedNode<NodeData, EdgeData>(
  state: GraphStoreState<NodeData, EdgeData>,
  node: GraphNode<NodeData>
): GraphStoreState<NodeData, EdgeData> {
  ;(state.nodeByKey as Map<InternalGraphId, GraphNode<NodeData>>).set(
    node.key,
    node
  )
  return {
    ...state,
    nodes: Object.freeze([...state.nodes, node]),
    bounds: extendBounds(state.bounds, node.position)
  }
}

function withAppendedEdge<NodeData, EdgeData>(
  state: GraphStoreState<NodeData, EdgeData>,
  edge: GraphEdge<EdgeData>
): GraphStoreState<NodeData, EdgeData> {
  state.edgeIndexes.append(edge)
  return { ...state, edges: Object.freeze([...state.edges, edge]) }
}

function reindexed<
  Item extends { readonly key: InternalGraphId; readonly index: number }
>(
  items: readonly Item[],
  removed: ReadonlySet<InternalGraphId>,
  replace: (item: Item) => void
): readonly Item[] {
  const next: Item[] = []
  for (const item of items) {
    if (removed.has(item.key)) continue
    const index = next.length
    const record =
      item.index === index ? item : Object.freeze({ ...item, index })
    if (record !== item) replace(record)
    next.push(record)
  }
  return Object.freeze(next)
}

// Removals edit the indices of the replaced state in place, with the same
// ownership rule as appends. Records after a removed item get a new index.
function withRemovedItems<NodeData, EdgeData>(
  state: GraphStoreState<NodeData, EdgeData>,
  removedNodeKeys: ReadonlySet<InternalGraphId>,
  removedEdges: readonly GraphEdge<EdgeData>[]
): GraphStoreState<NodeData, EdgeData> {
  const removedEdgeKeys = new Set(removedEdges.map((edge) => edge.key))
  state.edgeIndexes.remove(removedEdges, removedEdgeKeys)
  const nodeByKey = state.nodeByKey as Map<InternalGraphId, GraphNode<NodeData>>
  for (const key of removedNodeKeys) nodeByKey.delete(key)
  const nodes =
    removedNodeKeys.size === 0
      ? state.nodes
      : reindexed(state.nodes, removedNodeKeys, (node) =>
          nodeByKey.set(node.key, node)
        )
  const edges = reindexed(state.edges, removedEdgeKeys, (edge) =>
    state.edgeIndexes.replace(edge)
  )
  return {
    ...state,
    nodes,
    edges,
    bounds: removedNodeKeys.size === 0 ? state.bounds : calculateBounds(nodes)
  }
}

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function throwGraphError(issue: GraphIssue): never {
  throw new GraphError([issue])
}

function validatePoint(
  position: unknown,
  itemId: GraphId,
  options: { allowNull?: boolean } = {}
): void {
  if (position === null && options.allowNull === true) {
    return
  }

  if (
    !isRecord(position) ||
    typeof position.x !== 'number' ||
    !Number.isFinite(position.x) ||
    typeof position.y !== 'number' ||
    !Number.isFinite(position.y)
  ) {
    throwGraphError({
      code: 'INVALID_POSITION',
      message: 'Node position x and y must be finite numbers.',
      itemType: 'node',
      itemId,
      field: 'position'
    })
  }
}

function validateLabel(
  label: unknown,
  itemType: 'node' | 'edge',
  itemId: GraphId | undefined
): void {
  if (label !== undefined && typeof label !== 'string')
    throwGraphError({
      code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
      message: `${itemType === 'node' ? 'Node' : 'Edge'} label must be a string or undefined.`,
      itemType,
      itemId,
      field: 'label'
    })
}

function validateDirected(
  directed: unknown,
  itemId: GraphId | undefined
): void {
  if (directed !== undefined && typeof directed !== 'boolean')
    throwGraphError({
      code: 'INVALID_EDGE',
      message: 'Edge directed flag must be a boolean.',
      itemType: 'edge',
      itemId,
      field: 'directed'
    })
}

/** The values of an added item that `createGraphNode` and `createGraphEdge` copy. */
function validateNodeValues(node: RawNode<unknown>): void {
  validateLabel(node.label, 'node', node.id)
  if (node.attributes !== undefined) validateAttributes(node.attributes, 'node')
}

function validateEdgeValues(edge: RawEdge<unknown>): void {
  validateLabel(edge.label, 'edge', edge.id)
  validateDirected(edge.directed, edge.id)
  if (edge.attributes !== undefined) validateAttributes(edge.attributes, 'edge')
}

function validateAttributes(
  attributes: GraphAttributes,
  itemType: 'node' | 'edge'
): void {
  if (!isRecord(attributes)) {
    throwGraphError({
      code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
      message: `${itemType === 'node' ? 'Node' : 'Edge'} attributes must be an object.`,
      itemType,
      field: 'attributes'
    })
  }
}

function validateAttributeUpdateMode(
  mode: AttributeUpdateMode,
  itemType: 'node' | 'edge'
): void {
  if (mode !== 'merge' && mode !== 'replace') {
    throwGraphError({
      code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
      message: 'Attribute update mode must be "merge" or "replace".',
      itemType,
      field: 'mode'
    })
  }
}

function subscribe<Listener>(
  listeners: Map<Listener, Unsubscribe>,
  listener: Listener,
  prune?: () => void
): Unsubscribe {
  const existing = listeners.get(listener)
  if (existing !== undefined) return existing
  const unsubscribe = unsubscribeOnce(() => {
    listeners.delete(listener)
    prune?.()
  })
  listeners.set(listener, unsubscribe)
  return unsubscribe
}

function unsubscribeOnce(cleanup: Unsubscribe | undefined): Unsubscribe {
  return () => {
    const pending = cleanup
    cleanup = undefined
    pending?.()
  }
}

/**
 * Holds the nodes and edges of one graph. Every change is validated, produces a
 * new immutable snapshot and notifies listeners. Has no DOM or drawing code.
 */
export class GraphStore<NodeData = unknown, EdgeData = unknown>
  implements
    GraphSelectors<NodeData, EdgeData>,
    GraphEventTarget<NodeData, EdgeData>
{
  private state: GraphStoreState<NodeData, EdgeData>
  private version = 0
  private graphReplacementVersion = 0
  private nextGeneratedEdgeSequence = 0
  private readonly listenersByType = new Map<
    GraphEventType,
    Map<GraphEventListener<NodeData, EdgeData>, Unsubscribe>
  >()
  private readonly anyListeners = new Map<
    GraphEventListener<NodeData, EdgeData>,
    Unsubscribe
  >()
  private readonly commitListeners = new WeakSet<
    GraphEventListener<NodeData, EdgeData>
  >()

  // Keep the SDK-only hook off the installed class declaration.
  static {
    Object.defineProperty(this.prototype, subscribeStoreCommit, {
      value<N, E, T extends 'graph:batch-applied' | 'graph:changed'>(
        this: GraphStore<N, E>,
        type: T,
        handler: (event: Extract<GraphEvent<N, E>, { type: T }>) => void
      ): Unsubscribe {
        const listener: typeof handler = (event) => handler(event)
        this.commitListeners.add(listener as GraphEventListener<N, E>)
        return this.on(type, listener)
      }
    })
    Object.defineProperty(this, prepareLoad, { value: prepareGraphLoad })
  }

  constructor(graph?: RawGraphInput<NodeData, EdgeData>) {
    this.state = createEmptySnapshot()

    if (graph !== undefined) {
      this.loadGraph(graph)
    }
  }

  loadGraph(graph: RawGraphInput<NodeData, EdgeData>): GraphMutationResult {
    const nextState = takePreparedLoad(graph) ?? normalizeRawGraph(graph)
    let nextGeneratedEdgeSequence = Math.max(
      this.nextGeneratedEdgeSequence,
      graph.edges?.length ?? 0
    )
    for (const edge of nextState.edges)
      nextGeneratedEdgeSequence = sequenceAfterEdgeId(
        nextGeneratedEdgeSequence,
        edge.id
      )

    this.state = nextState
    this.nextGeneratedEdgeSequence = nextGeneratedEdgeSequence

    return this.commit(
      [
        (version) => ({
          type: 'graph:loaded',
          version,
          nodeCount: this.state.nodes.length,
          edgeCount: this.state.edges.length
        })
      ],
      'load'
    )
  }

  clear(): GraphMutationResult {
    this.state = createEmptySnapshot()

    return this.commit(
      [
        (version) => ({
          type: 'graph:cleared',
          version
        })
      ],
      'clear'
    )
  }

  addNode(node: RawNode<NodeData>): GraphMutationResult {
    if (!isRecord(node)) {
      throwGraphError({
        code: 'INVALID_NODE',
        message: 'Node must be an object.',
        itemType: 'node'
      })
    }

    if (!isValidGraphId(node.id)) {
      throwGraphError({
        code: 'INVALID_NODE',
        message: 'Node must have a string or finite number id.',
        itemType: 'node',
        field: 'id'
      })
    }

    if (node.position !== undefined) {
      validatePoint(node.position, node.id)
    }
    validateNodeValues(node)

    const key = normalizeGraphId(node.id)

    if (this.state.nodeByKey.has(key)) {
      throwGraphError({
        code: 'DUPLICATE_NODE_ID',
        message: `Node id ${JSON.stringify(node.id)} already exists after normalization.`,
        itemType: 'node',
        itemId: node.id,
        field: 'id'
      })
    }

    const nextNode = createGraphNode(node, this.state.nodes.length)

    this.state = withAppendedNode(this.state, nextNode)

    return this.commit(
      [
        (version) => ({
          type: 'node:added',
          version,
          nodeId: nextNode.id,
          nodeKey: nextNode.key,
          node: nextNode
        })
      ],
      'node:add'
    )
  }

  addEdge(edge: RawEdge<EdgeData>): GraphMutationResult {
    if (!isRecord(edge)) {
      throwGraphError({
        code: 'INVALID_EDGE',
        message: 'Edge must be an object.',
        itemType: 'edge'
      })
    }

    const itemId = isValidGraphId(edge.id) ? edge.id : undefined

    if (edge.id !== undefined && !isValidGraphId(edge.id)) {
      throwGraphError({
        code: 'INVALID_EDGE',
        message: 'Edge id must be a string or finite number when provided.',
        itemType: 'edge',
        field: 'id'
      })
    }

    if (!isValidGraphId(edge.source)) {
      throwGraphError({
        code: 'INVALID_EDGE',
        message: 'Edge source must be a string or finite number node id.',
        itemType: 'edge',
        itemId,
        field: 'source'
      })
    }

    if (!isValidGraphId(edge.target)) {
      throwGraphError({
        code: 'INVALID_EDGE',
        message: 'Edge target must be a string or finite number node id.',
        itemType: 'edge',
        itemId,
        field: 'target'
      })
    }
    validateEdgeValues(edge)

    const sourceKey = normalizeGraphId(edge.source)
    const targetKey = normalizeGraphId(edge.target)

    if (!this.state.nodeByKey.has(sourceKey)) {
      throwGraphError({
        code: 'MISSING_EDGE_SOURCE',
        message: missingEdgeEndMessage('source', edge),
        itemType: 'edge',
        itemId,
        field: 'source'
      })
    }

    if (!this.state.nodeByKey.has(targetKey)) {
      throwGraphError({
        code: 'MISSING_EDGE_TARGET',
        message: missingEdgeEndMessage('target', edge),
        itemType: 'edge',
        itemId,
        field: 'target'
      })
    }

    const generatedId = edge.id === undefined
    const edgeId =
      edge.id ??
      createGeneratedEdgeId(
        sourceKey,
        targetKey,
        this.nextGeneratedEdgeSequence
      )
    const edgeKey = normalizeGraphId(edgeId)

    if (this.edgeByKey().has(edgeKey)) {
      throwGraphError({
        code: generatedId ? 'GENERATED_EDGE_ID_COLLISION' : 'DUPLICATE_EDGE_ID',
        message: generatedId
          ? `Generated edge id ${JSON.stringify(edgeId)} collides with an existing edge id.`
          : `Edge id ${JSON.stringify(edgeId)} already exists after normalization.`,
        itemType: 'edge',
        itemId: edgeId,
        field: 'id'
      })
    }

    const nextEdge = createGraphEdge(edge, this.state.edges.length, {
      id: edgeId,
      generatedId,
      generatedSequence: this.nextGeneratedEdgeSequence
    })

    this.state = withAppendedEdge(this.state, nextEdge)

    this.nextGeneratedEdgeSequence = sequenceAfterEdgeId(
      this.nextGeneratedEdgeSequence,
      nextEdge.id
    )

    return this.commit(
      [
        (version) => ({
          type: 'edge:added',
          version,
          edgeId: nextEdge.id,
          edgeKey: nextEdge.key,
          edge: nextEdge
        })
      ],
      'edge:add'
    )
  }

  removeNode(id: GraphId): GraphMutationResult {
    const node = this.getRequiredNode(id)
    const removedEdges = this.state.edges.filter(
      (edge) => edge.sourceKey === node.key || edge.targetKey === node.key
    )
    const removedEdgeIds = Object.freeze(
      removedEdges.map((edge) => edge.id)
    ) as readonly GraphId[]
    this.state = withRemovedItems(this.state, new Set([node.key]), removedEdges)

    return this.commit(
      [
        ...removedEdges.map(
          (edge): GraphEventFactory<NodeData, EdgeData> =>
            (version) => ({
              type: 'edge:removed',
              version,
              edgeId: edge.id,
              edgeKey: edge.key,
              sourceId: edge.source,
              targetId: edge.target
            })
        ),
        (version) => ({
          type: 'node:removed',
          version,
          nodeId: node.id,
          nodeKey: node.key,
          removedEdgeIds
        })
      ],
      'node:remove'
    )
  }

  removeEdge(id: GraphId): GraphMutationResult {
    const edge = this.getRequiredEdge(id)

    this.state = withRemovedItems(this.state, new Set(), [edge])

    return this.commit(
      [
        (version) => ({
          type: 'edge:removed',
          version,
          edgeId: edge.id,
          edgeKey: edge.key,
          sourceId: edge.source,
          targetId: edge.target
        })
      ],
      'edge:remove'
    )
  }

  updateNodeData(id: GraphId, data: NodeData): GraphMutationResult {
    const node = this.getRequiredNode(id)
    const nextNode: GraphNode<NodeData> = Object.freeze({ ...node, data })

    return this.replaceNode(nextNode, 'data')
  }

  updateEdgeData(id: GraphId, data: EdgeData): GraphMutationResult {
    const edge = this.getRequiredEdge(id)
    const nextEdge: GraphEdge<EdgeData> = Object.freeze({ ...edge, data })

    return this.replaceEdge(nextEdge, 'data')
  }

  updateNodeAttributes(
    id: GraphId,
    attributes: GraphAttributes,
    mode: AttributeUpdateMode = 'merge'
  ): GraphMutationResult {
    const node = this.getRequiredNode(id)
    validateAttributes(attributes, 'node')
    validateAttributeUpdateMode(mode, 'node')

    const nextAttributes =
      mode === 'merge' ? { ...node.attributes, ...attributes } : attributes
    const nextNode: GraphNode<NodeData> = Object.freeze({
      ...node,
      attributes: Object.freeze({ ...nextAttributes })
    })

    return this.replaceNode(nextNode, 'attributes')
  }

  updateEdgeAttributes(
    id: GraphId,
    attributes: GraphAttributes,
    mode: AttributeUpdateMode = 'merge'
  ): GraphMutationResult {
    const edge = this.getRequiredEdge(id)
    validateAttributes(attributes, 'edge')
    validateAttributeUpdateMode(mode, 'edge')

    const nextAttributes =
      mode === 'merge' ? { ...edge.attributes, ...attributes } : attributes
    const nextEdge: GraphEdge<EdgeData> = Object.freeze({
      ...edge,
      attributes: Object.freeze({ ...nextAttributes })
    })

    return this.replaceEdge(nextEdge, 'attributes')
  }

  updateNodePosition(id: GraphId, position: Point | null): GraphMutationResult {
    const node = this.getRequiredNode(id)
    validatePoint(position, node.id, { allowNull: true })

    const nextPosition =
      position === null ? null : Object.freeze({ x: position.x, y: position.y })
    const nextNode: GraphNode<NodeData> = Object.freeze({
      ...node,
      position: nextPosition,
      needsLayout: nextPosition === null
    })

    this.state = withUpdatedNodes(this.state, [nextNode])

    return this.commit(
      [
        (version) => ({
          type: 'node:position-updated',
          version,
          nodeId: nextNode.id,
          nodeKey: nextNode.key,
          position: nextNode.position
        })
      ],
      'position:update'
    )
  }

  updateNodePositions(
    updates: readonly NodePositionUpdate[]
  ): GraphMutationResult {
    if (updates.length === 0) {
      return { ok: true, version: this.version }
    }

    const nextNodes = new Map<InternalGraphId, GraphNode<NodeData>>()
    const nodeIds: GraphId[] = []
    const nodeKeys: InternalGraphId[] = []

    for (const update of updates) {
      if (!isRecord(update)) {
        throwGraphError({
          code: 'INVALID_POSITION',
          message: 'Node position update must be an object.',
          itemType: 'node',
          field: 'position'
        })
      }

      const node = this.getRequiredNode(update.id)
      validatePoint(update.position, node.id, { allowNull: true })

      if (nextNodes.has(node.key)) {
        throwGraphError({
          code: 'DUPLICATE_NODE_ID',
          message: `Node id ${JSON.stringify(update.id)} occurs more than once in a position update.`,
          itemType: 'node',
          itemId: update.id,
          field: 'id'
        })
      }

      const position =
        update.position === null
          ? null
          : Object.freeze({ x: update.position.x, y: update.position.y })
      nextNodes.set(
        node.key,
        Object.freeze({ ...node, position, needsLayout: position === null })
      )
      nodeIds.push(node.id)
      nodeKeys.push(node.key)
    }

    this.state = withUpdatedNodes(this.state, [...nextNodes.values()])

    const frozenNodeIds = Object.freeze(nodeIds)
    const frozenNodeKeys = Object.freeze(nodeKeys)

    return this.commit(
      [
        (version) => ({
          type: 'node:positions-updated',
          version,
          updateCount: updates.length,
          nodeIds: frozenNodeIds,
          nodeKeys: frozenNodeKeys
        })
      ],
      'position:update'
    )
  }

  /**
   * Apply ordered graph operations atomically with one snapshot rebuild and
   * two bounded events. Empty input is a no-op.
   */
  applyBatch(
    operations: readonly GraphBatchOperation<NodeData, EdgeData>[],
    options: GraphBatchOptions = {}
  ): GraphBatchMutationResult {
    if (!Array.isArray(operations)) {
      throwGraphError({
        code: 'INVALID_GRAPH',
        message: 'Batch operations must be an array.',
        itemType: 'graph',
        field: 'operations'
      })
    }
    if (!isRecord(options)) {
      throwGraphError({
        code: 'INVALID_GRAPH',
        message: 'Batch options must be an object.',
        itemType: 'graph',
        field: 'options'
      })
    }
    if (
      options.id !== undefined &&
      (typeof options.id !== 'string' || options.id.length === 0)
    ) {
      throwGraphError({
        code: 'INVALID_GRAPH',
        message: 'Batch id must be a nonempty string when provided.',
        itemType: 'graph',
        field: 'id'
      })
    }

    const onCommit = (
      options as GraphBatchOptions & {
        [captureBatchCommit]?: (result: GraphBatchMutationResult) => void
      }
    )[captureBatchCommit]
    if (onCommit !== undefined && typeof onCommit !== 'function') {
      throwGraphError({
        code: 'INVALID_GRAPH',
        message: 'Batch onCommit must be a function when provided.',
        itemType: 'graph',
        field: 'onCommit'
      })
    }

    const queuedOperations = [...operations]
    const operationCount = queuedOperations.length
    const batchId =
      options.id ?? `batch:${this.version + (operationCount > 0 ? 1 : 0)}`
    if (operationCount === 0) {
      return {
        ok: true,
        version: this.version,
        batchId,
        operationCount: 0,
        affectedNodeIds: Object.freeze([]),
        affectedEdgeIds: Object.freeze([])
      }
    }

    const original = this.state
    const draftNodes = new Map(original.nodeByKey)
    const draftEdges = new Map(original.edgeIndexes.byKey(original.edges))
    const draftIncidentEdgeKeys = new Map<
      InternalGraphId,
      Set<InternalGraphId>
    >()
    let topologyChanged = false
    let generatedEdgeSequence = this.nextGeneratedEdgeSequence
    const affectedNodeIds: GraphId[] = []
    const affectedEdgeIds: GraphId[] = []
    const affectedNodeKeys = new Set<InternalGraphId>()
    const affectedEdgeKeys = new Set<InternalGraphId>()
    const reasons: GraphBatchReason[] = []
    const reasonSet = new Set<GraphBatchReason>()

    const affectNode = (node: GraphNode<NodeData>): void => {
      if (!affectedNodeKeys.has(node.key)) {
        affectedNodeKeys.add(node.key)
        affectedNodeIds.push(node.id)
      }
    }
    const affectEdge = (edge: GraphEdge<EdgeData>): void => {
      if (!affectedEdgeKeys.has(edge.key)) {
        affectedEdgeKeys.add(edge.key)
        affectedEdgeIds.push(edge.id)
      }
    }
    const addReason = (reason: GraphBatchReason): void => {
      if (!reasonSet.has(reason)) {
        reasonSet.add(reason)
        reasons.push(reason)
      }
    }
    const originalIncident = (key: InternalGraphId) =>
      original.edgeIndexes.keys('incident', key, original.edges)
    // Clone incident membership only for endpoints written by this batch.
    const incidentDraft = (key: InternalGraphId): Set<InternalGraphId> => {
      let draft = draftIncidentEdgeKeys.get(key)
      if (draft === undefined) {
        draft = new Set(originalIncident(key))
        draftIncidentEdgeKeys.set(key, draft)
      }
      return draft
    }
    const attachDraftEdge = (edge: GraphEdge<EdgeData>): void => {
      topologyChanged = true
      incidentDraft(edge.sourceKey).add(edge.key)
      if (edge.sourceKey !== edge.targetKey)
        incidentDraft(edge.targetKey).add(edge.key)
    }
    const detachDraftEdge = (edge: GraphEdge<EdgeData>): void => {
      topologyChanged = true
      if (draftNodes.has(edge.sourceKey))
        incidentDraft(edge.sourceKey).delete(edge.key)
      if (edge.sourceKey !== edge.targetKey && draftNodes.has(edge.targetKey))
        incidentDraft(edge.targetKey).delete(edge.key)
    }
    const removeDraftEdge = (edge: GraphEdge<EdgeData>): void => {
      draftEdges.delete(edge.key)
      detachDraftEdge(edge)
    }
    const requiredNode = (id: GraphId): GraphNode<NodeData> => {
      if (!isValidGraphId(id)) {
        throwGraphError({
          code: 'UNKNOWN_NODE_ID',
          message: `Node id ${JSON.stringify(id)} does not exist.`,
          itemType: 'node'
        })
      }
      const node = draftNodes.get(normalizeGraphId(id))
      if (node === undefined) {
        throwGraphError({
          code: 'UNKNOWN_NODE_ID',
          message: `Node id ${JSON.stringify(id)} does not exist.`,
          itemType: 'node',
          itemId: id
        })
      }
      return node
    }
    const requiredEdge = (id: GraphId): GraphEdge<EdgeData> => {
      if (!isValidGraphId(id)) {
        throwGraphError({
          code: 'UNKNOWN_EDGE_ID',
          message: `Edge id ${JSON.stringify(id)} does not exist.`,
          itemType: 'edge'
        })
      }
      const edge = draftEdges.get(normalizeGraphId(id))
      if (edge === undefined) {
        throwGraphError({
          code: 'UNKNOWN_EDGE_ID',
          message: `Edge id ${JSON.stringify(id)} does not exist.`,
          itemType: 'edge',
          itemId: id
        })
      }
      return edge
    }

    for (const [operationIndex, operation] of queuedOperations.entries()) {
      const candidate: unknown = operation
      if (!isRecord(candidate) || typeof candidate.type !== 'string') {
        throwGraphError({
          code: 'INVALID_GRAPH',
          message: `Batch operation at index ${operationIndex} must have a type.`,
          itemType: 'graph',
          field: 'type'
        })
      }

      switch (operation.type) {
        case 'add-node': {
          const rawNode = operation.node
          const rawNodeCandidate: unknown = rawNode
          if (!isRecord(rawNodeCandidate)) {
            throwGraphError({
              code: 'INVALID_NODE',
              message: 'Node must be an object.',
              itemType: 'node'
            })
          }
          if (!isValidGraphId(rawNode.id)) {
            throwGraphError({
              code: 'INVALID_NODE',
              message: 'Node must have a string or finite number id.',
              itemType: 'node',
              field: 'id'
            })
          }
          if (rawNode.position !== undefined)
            validatePoint(rawNode.position, rawNode.id)
          validateNodeValues(rawNode)
          const key = normalizeGraphId(rawNode.id)
          if (draftNodes.has(key)) {
            throwGraphError({
              code: 'DUPLICATE_NODE_ID',
              message: `Node id ${JSON.stringify(rawNode.id)} already exists after normalization.`,
              itemType: 'node',
              itemId: rawNode.id,
              field: 'id'
            })
          }
          const node = createGraphNode<NodeData>(rawNode, draftNodes.size)
          draftNodes.set(key, node)
          draftIncidentEdgeKeys.set(key, new Set())
          topologyChanged = true
          affectNode(node)
          addReason('node:add')
          break
        }
        case 'add-edge': {
          const rawEdge = operation.edge
          const rawEdgeCandidate: unknown = rawEdge
          if (!isRecord(rawEdgeCandidate)) {
            throwGraphError({
              code: 'INVALID_EDGE',
              message: 'Edge must be an object.',
              itemType: 'edge'
            })
          }
          const itemId = isValidGraphId(rawEdge.id) ? rawEdge.id : undefined
          if (rawEdge.id !== undefined && !isValidGraphId(rawEdge.id)) {
            throwGraphError({
              code: 'INVALID_EDGE',
              message:
                'Edge id must be a string or finite number when provided.',
              itemType: 'edge',
              field: 'id'
            })
          }
          if (!isValidGraphId(rawEdge.source)) {
            throwGraphError({
              code: 'INVALID_EDGE',
              message: 'Edge source must be a string or finite number node id.',
              itemType: 'edge',
              itemId,
              field: 'source'
            })
          }
          if (!isValidGraphId(rawEdge.target)) {
            throwGraphError({
              code: 'INVALID_EDGE',
              message: 'Edge target must be a string or finite number node id.',
              itemType: 'edge',
              itemId,
              field: 'target'
            })
          }
          validateEdgeValues(rawEdge)
          const sourceKey = normalizeGraphId(rawEdge.source)
          const targetKey = normalizeGraphId(rawEdge.target)
          if (!draftNodes.has(sourceKey)) {
            throwGraphError({
              code: 'MISSING_EDGE_SOURCE',
              message: missingEdgeEndMessage('source', rawEdge),
              itemType: 'edge',
              itemId,
              field: 'source'
            })
          }
          if (!draftNodes.has(targetKey)) {
            throwGraphError({
              code: 'MISSING_EDGE_TARGET',
              message: missingEdgeEndMessage('target', rawEdge),
              itemType: 'edge',
              itemId,
              field: 'target'
            })
          }
          const restoreGeneratedId = (
            operation as typeof operation & {
              [restoreGeneratedEdgeId]?: true
            }
          )[restoreGeneratedEdgeId]
          if (
            restoreGeneratedId !== undefined &&
            (restoreGeneratedId !== true ||
              typeof rawEdge.id !== 'string' ||
              !rawEdge.id.startsWith(GENERATED_EDGE_ID_PREFIX))
          ) {
            throwGraphError({
              code: 'INVALID_EDGE',
              message:
                'Restoring a generated edge ID requires a supplied generated ID.',
              itemType: 'edge',
              itemId,
              field: 'id'
            })
          }
          const generatingId = rawEdge.id === undefined
          const edgeId =
            rawEdge.id ??
            createGeneratedEdgeId(sourceKey, targetKey, generatedEdgeSequence)
          const edgeKey = normalizeGraphId(edgeId)
          if (draftEdges.has(edgeKey)) {
            throwGraphError({
              code: generatingId
                ? 'GENERATED_EDGE_ID_COLLISION'
                : 'DUPLICATE_EDGE_ID',
              message: generatingId
                ? `Generated edge id ${JSON.stringify(edgeId)} collides with an existing edge id.`
                : `Edge id ${JSON.stringify(edgeId)} already exists after normalization.`,
              itemType: 'edge',
              itemId: edgeId,
              field: 'id'
            })
          }
          const edge = createGraphEdge<EdgeData>(rawEdge, draftEdges.size, {
            id: edgeId,
            generatedId: generatingId || restoreGeneratedId === true,
            generatedSequence: generatedEdgeSequence
          })
          draftEdges.set(edgeKey, edge)
          attachDraftEdge(edge)
          generatedEdgeSequence = sequenceAfterEdgeId(
            generatedEdgeSequence,
            edgeId
          )
          affectEdge(edge)
          addReason('edge:add')
          break
        }
        case 'remove-node': {
          const node = requiredNode(operation.id)
          draftNodes.delete(node.key)
          affectNode(node)
          addReason('node:remove')
          const incidentEdgeKeys =
            draftIncidentEdgeKeys.get(node.key) ?? originalIncident(node.key)
          topologyChanged = true
          draftIncidentEdgeKeys.delete(node.key)
          for (const edgeKey of incidentEdgeKeys) {
            const edge = draftEdges.get(edgeKey)
            if (edge === undefined) continue
            removeDraftEdge(edge)
            affectEdge(edge)
            addReason('edge:remove')
          }
          break
        }
        case 'remove-edge': {
          const edge = requiredEdge(operation.id)
          removeDraftEdge(edge)
          affectEdge(edge)
          addReason('edge:remove')
          break
        }
        case 'update-node-label': {
          const node = requiredNode(operation.id)
          validateLabel(operation.label, 'node', node.id)
          draftNodes.set(
            node.key,
            Object.freeze({ ...node, label: operation.label })
          )
          affectNode(node)
          addReason('node:update')
          break
        }
        case 'update-edge-label': {
          const edge = requiredEdge(operation.id)
          validateLabel(operation.label, 'edge', edge.id)
          draftEdges.set(
            edge.key,
            Object.freeze({ ...edge, label: operation.label })
          )
          affectEdge(edge)
          addReason('edge:update')
          break
        }
        case 'update-edge-endpoints': {
          const edge = requiredEdge(operation.id)
          const source = requiredNode(operation.source),
            target = requiredNode(operation.target)
          validateDirected(operation.directed, edge.id)
          const next = Object.freeze({
            ...edge,
            source: source.id,
            target: target.id,
            sourceKey: source.key,
            targetKey: target.key,
            directed: operation.directed ?? edge.directed
          })
          // Rewire in place: the edge keeps its identity and its position in
          // edge order (draw order, indexes, undo snapshots).
          detachDraftEdge(edge)
          draftEdges.set(edge.key, next)
          attachDraftEdge(next)
          affectEdge(edge)
          addReason('edge:update')
          break
        }
        case 'update-node-data': {
          const node = requiredNode(operation.id)
          draftNodes.set(
            node.key,
            Object.freeze({ ...node, data: operation.data })
          )
          affectNode(node)
          addReason('node:update')
          break
        }
        case 'update-edge-data': {
          const edge = requiredEdge(operation.id)
          draftEdges.set(
            edge.key,
            Object.freeze({ ...edge, data: operation.data })
          )
          affectEdge(edge)
          addReason('edge:update')
          break
        }
        case 'update-node-attributes': {
          const node = requiredNode(operation.id)
          const mode = operation.mode ?? 'merge'
          validateAttributes(operation.attributes, 'node')
          validateAttributeUpdateMode(mode, 'node')
          const attributes =
            mode === 'merge'
              ? { ...node.attributes, ...operation.attributes }
              : operation.attributes
          draftNodes.set(
            node.key,
            Object.freeze({
              ...node,
              attributes: Object.freeze({ ...attributes })
            })
          )
          affectNode(node)
          addReason('node:update')
          break
        }
        case 'update-edge-attributes': {
          const edge = requiredEdge(operation.id)
          const mode = operation.mode ?? 'merge'
          validateAttributes(operation.attributes, 'edge')
          validateAttributeUpdateMode(mode, 'edge')
          const attributes =
            mode === 'merge'
              ? { ...edge.attributes, ...operation.attributes }
              : operation.attributes
          draftEdges.set(
            edge.key,
            Object.freeze({
              ...edge,
              attributes: Object.freeze({ ...attributes })
            })
          )
          affectEdge(edge)
          addReason('edge:update')
          break
        }
        case 'update-node-position': {
          const node = requiredNode(operation.id)
          validatePoint(operation.position, node.id, { allowNull: true })
          const position =
            operation.position === null
              ? null
              : Object.freeze({
                  x: operation.position.x,
                  y: operation.position.y
                })
          draftNodes.set(
            node.key,
            Object.freeze({
              ...node,
              position,
              needsLayout: position === null
            })
          )
          affectNode(node)
          addReason('position:update')
          break
        }
        default:
          throwGraphError({
            code: 'INVALID_GRAPH',
            message: `Unknown batch operation type ${JSON.stringify(candidate.type)} at index ${operationIndex}.`,
            itemType: 'graph',
            field: 'type'
          })
      }
    }

    const frozenNodeIds = Object.freeze(affectedNodeIds)
    const frozenEdgeIds = Object.freeze(affectedEdgeIds)
    const frozenReasons = Object.freeze(reasons)
    if (topologyChanged) {
      this.state = createGraphStoreState(
        [...draftNodes.values()],
        [...draftEdges.values()]
      )
    } else {
      const nodes = Object.freeze([...draftNodes.values()])
      original.edgeIndexes.replaceAll(draftEdges)
      this.state = {
        ...original,
        nodes,
        edges: Object.freeze([...draftEdges.values()]),
        nodeByKey: draftNodes,
        bounds: reasonSet.has('position:update')
          ? calculateBounds(nodes)
          : original.bounds
      }
    }
    this.nextGeneratedEdgeSequence = generatedEdgeSequence
    const batch = {
      batchId,
      operationCount,
      affectedNodeIds: frozenNodeIds,
      affectedEdgeIds: frozenEdgeIds
    }
    const result = this.commit(
      [
        (version) => ({
          type: 'graph:batch-applied',
          version,
          ...batch,
          reasons: frozenReasons
        })
      ],
      'batch',
      onCommit && ((version) => onCommit({ ok: true, version, ...batch }))
    )

    return { ...result, ...batch }
  }

  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe {
    const listeners = this.listenersByType.get(type) ?? new Map()
    const listener = handler as GraphEventListener<NodeData, EdgeData>
    this.listenersByType.set(type, listeners)
    return subscribe(listeners, listener, () => {
      if (listeners.size === 0) this.listenersByType.delete(type)
    })
  }

  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe {
    return subscribe(this.anyListeners, handler)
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

    return this.edgeByKey().get(normalizeGraphId(id))
  }

  nodes(ids?: readonly GraphId[]): GraphNodeCollection<NodeData, EdgeData> {
    return createNodeCollection(this, ids)
  }

  edges(ids?: readonly GraphId[]): GraphEdgeCollection<NodeData, EdgeData> {
    return createEdgeCollection(this, ids)
  }

  selectNodes(
    predicate: (node: GraphNode<NodeData>, index: number) => boolean
  ): GraphNodeCollection<NodeData, EdgeData> {
    return this.nodes().filter(predicate)
  }

  selectEdges(
    predicate: (edge: GraphEdge<EdgeData>, index: number) => boolean
  ): GraphEdgeCollection<NodeData, EdgeData> {
    return this.edges().filter(predicate)
  }

  getNodes(): readonly GraphNode<NodeData>[] {
    return this.state.nodes
  }

  getEdges(): readonly GraphEdge<EdgeData>[] {
    return this.state.edges
  }

  getOutgoingEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[] {
    return this.getEdgesForNode('outgoing', nodeId)
  }

  getIncomingEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[] {
    return this.getEdgesForNode('incoming', nodeId)
  }

  getIncidentEdges(nodeId: GraphId): readonly GraphEdge<EdgeData>[] {
    return this.getEdgesForNode('incident', nodeId)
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

    return this.resolveEdges(
      options.directed === false
        ? this.edgeKeys(
            'undirectedPair',
            createUndirectedPairKey(sourceKey, targetKey)
          )
        : this.edgeKeys(
            'directedPair',
            createDirectedPairKey(sourceKey, targetKey)
          )
    )
  }

  getBounds(): GraphBounds | null {
    return this.state.bounds
  }

  getVersion(): number {
    return this.version
  }

  /**
   * The revision of the last load or clear, or zero before any replacement.
   * The revision changes before replacement listeners run.
   */
  getGraphReplacementVersion(): number {
    return this.graphReplacementVersion
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return createSnapshot(this.version, this.state)
  }

  private edgeByKey(): ReadonlyMap<InternalGraphId, GraphEdge<EdgeData>> {
    return this.state.edgeIndexes.byKey(this.state.edges)
  }

  private edgeKeys(
    index: EdgeListIndex,
    key: string
  ): readonly InternalGraphId[] {
    return this.state.edgeIndexes.keys(index, key, this.state.edges)
  }

  private getEdgesForNode(
    index: 'outgoing' | 'incoming' | 'incident',
    nodeId: GraphId
  ): readonly GraphEdge<EdgeData>[] {
    if (!isValidGraphId(nodeId)) {
      return []
    }

    const nodeKey = normalizeGraphId(nodeId)

    if (!this.state.nodeByKey.has(nodeKey)) {
      return []
    }

    return this.resolveEdges(this.edgeKeys(index, nodeKey))
  }

  private resolveEdges(
    edgeKeys: readonly InternalGraphId[]
  ): readonly GraphEdge<EdgeData>[] {
    const edgeByKey = this.edgeByKey()
    return Object.freeze(
      edgeKeys
        .map((key) => edgeByKey.get(key))
        .filter((edge): edge is GraphEdge<EdgeData> => edge !== undefined)
    )
  }

  private getRequiredNode(id: GraphId): GraphNode<NodeData> {
    if (!isValidGraphId(id)) {
      throwGraphError({
        code: 'UNKNOWN_NODE_ID',
        message: `Node id ${JSON.stringify(id)} does not exist.`,
        itemType: 'node',
        itemId: isValidGraphId(id) ? id : undefined
      })
    }

    const node = this.state.nodeByKey.get(normalizeGraphId(id))

    if (!node) {
      throwGraphError({
        code: 'UNKNOWN_NODE_ID',
        message: `Node id ${JSON.stringify(id)} does not exist.`,
        itemType: 'node',
        itemId: id
      })
    }

    return node
  }

  private getRequiredEdge(id: GraphId): GraphEdge<EdgeData> {
    if (!isValidGraphId(id)) {
      throwGraphError({
        code: 'UNKNOWN_EDGE_ID',
        message: `Edge id ${JSON.stringify(id)} does not exist.`,
        itemType: 'edge',
        itemId: isValidGraphId(id) ? id : undefined
      })
    }

    const edge = this.edgeByKey().get(normalizeGraphId(id))

    if (!edge) {
      throwGraphError({
        code: 'UNKNOWN_EDGE_ID',
        message: `Edge id ${JSON.stringify(id)} does not exist.`,
        itemType: 'edge',
        itemId: id
      })
    }

    return edge
  }

  private replaceNode(
    node: GraphNode<NodeData>,
    change: 'data' | 'attributes'
  ): GraphMutationResult {
    this.state = withUpdatedNodes(this.state, [node])

    return this.commit(
      [
        (version) => ({
          type: 'node:updated',
          version,
          nodeId: node.id,
          nodeKey: node.key,
          node,
          change
        })
      ],
      'node:update'
    )
  }

  private replaceEdge(
    edge: GraphEdge<EdgeData>,
    change: 'data' | 'attributes'
  ): GraphMutationResult {
    const current = this.edgeByKey().get(edge.key)
    if (current !== undefined) {
      const edges = [...this.state.edges]
      const replacement =
        current.index === edge.index
          ? edge
          : Object.freeze({ ...edge, index: current.index })
      edges[current.index] = replacement
      this.state.edgeIndexes.replace(replacement)
      this.state = { ...this.state, edges: Object.freeze(edges) }
    }

    return this.commit(
      [
        (version) => ({
          type: 'edge:updated',
          version,
          edgeId: edge.id,
          edgeKey: edge.key,
          edge,
          change
        })
      ],
      'edge:update'
    )
  }

  private commit(
    eventFactories: readonly GraphEventFactory<NodeData, EdgeData>[],
    reason: GraphChangedReason,
    onCommit?: (version: number) => void
  ): GraphMutationResult {
    this.version += 1
    const version = this.version
    if (reason === 'load' || reason === 'clear')
      this.graphReplacementVersion = version

    let failure: ObserverFailure | undefined
    try {
      onCommit?.(version)
    } catch (error) {
      failure = { error }
    }
    for (const createEvent of eventFactories) {
      failure = this.emit(createEvent(version), failure)
    }

    failure = this.emit({ type: 'graph:changed', version, reason }, failure)
    if (failure !== undefined) throw failure.error
    return { ok: true, version }
  }

  private emit(
    event: GraphEvent<NodeData, EdgeData>,
    failure: ObserverFailure | undefined
  ): ObserverFailure | undefined {
    const typeListeners = this.listenersByType.get(event.type)

    for (const listener of [...(typeListeners?.keys() ?? [])]) {
      // A public exception still interrupts public delivery. Internal consumers
      // must hear about a graph that was already committed.
      if (failure && !this.commitListeners.has(listener)) continue
      try {
        listener(event)
      } catch (error) {
        failure ??= { error }
      }
    }
    if (failure) return failure

    try {
      for (const listener of [...this.anyListeners.keys()]) {
        listener(event)
      }
    } catch (error) {
      return { error }
    }
    return undefined
  }
}

/**
 * Creates a store that validates, holds and updates one graph. Starts empty
 * when you pass no graph, and throws a `GraphError` for invalid data.
 */
export function createGraphStore<NodeData = unknown, EdgeData = unknown>(
  graph?: RawGraphInput<NodeData, EdgeData>
): GraphStore<NodeData, EdgeData> {
  return new GraphStore(graph)
}
