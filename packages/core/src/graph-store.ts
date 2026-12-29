import { isPoint, isRecord } from './plain-values.js'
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
  copyEdge,
  copyNode,
  createGraphEdge,
  createGraphNode,
  createGraphStoreState,
  edgeEndsOf,
  matchesRawGraph,
  normalizeRawGraph,
  type GraphStoreState
} from './normalize.js'
import type { EdgeListIndex } from './edge-indexes.js'
import { changedPlaces, ItemDraft } from './item-list.js'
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
import { takePreparedState } from './prepare-graph.js'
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

const loadAsBatch = Symbol.for('@graphspotlight/internal/load-as-batch')
const prepareLoad = Symbol.for('@graphspotlight/internal/prepare-load')
const edgeEnds = Symbol.for('@graphspotlight/internal/edge-ends')
const listChanges = Symbol.for('@graphspotlight/internal/changed-places')

let preparedLoad:
  | {
      readonly graph: unknown
      readonly state: GraphStoreState<unknown, unknown>
    }
  | undefined

const readGraph = <NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
): GraphStoreState<NodeData, EdgeData> =>
  takePreparedState(graph) ?? normalizeRawGraph(graph)

/**
 * Checks a graph before its owner publishes it. A store that loads the graph
 * during `load` takes over the result instead of checking the graph again.
 */
function prepareGraphLoad<NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
) {
  const state = readGraph(graph)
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
  return Object.freeze({
    version,
    nodes: nodes.read(),
    edges: edges.read(),
    bounds: bounds.read()
  })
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

function throwGraphError(issue: GraphIssue): never {
  throw new GraphError([issue])
}

const INVALID_CODES = {
  node: 'INVALID_NODE',
  edge: 'INVALID_EDGE',
  graph: 'INVALID_GRAPH'
} as const

function throwInvalid(
  itemType: keyof typeof INVALID_CODES,
  message: string,
  field?: string,
  itemId?: GraphId
): never {
  throwGraphError({
    code: INVALID_CODES[itemType],
    message,
    itemType,
    itemId,
    field
  })
}

function validatePoint(position: unknown, itemId: GraphId): void {
  if (!isPoint(position)) {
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
    throwInvalid(
      itemType,
      `${itemType === 'node' ? 'Node' : 'Edge'} label must be a string or undefined.`,
      'label',
      itemId
    )
}

function validateDirected(
  directed: unknown,
  itemId: GraphId | undefined
): void {
  if (directed !== undefined && typeof directed !== 'boolean')
    throwInvalid(
      'edge',
      'Edge directed flag must be a boolean.',
      'directed',
      itemId
    )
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
    throwInvalid(
      itemType,
      `${itemType === 'node' ? 'Node' : 'Edge'} attributes must be an object.`,
      'attributes'
    )
  }
}

function mergeAttributes(
  current: Readonly<GraphAttributes>,
  itemType: 'node' | 'edge',
  attributes: GraphAttributes,
  mode: AttributeUpdateMode
): Readonly<GraphAttributes> {
  validateAttributes(attributes, itemType)
  validateAttributeUpdateMode(mode, itemType)
  return Object.freeze(
    mode === 'merge' ? { ...current, ...attributes } : { ...attributes }
  )
}

function withNodeAttributes<NodeData>(
  node: GraphNode<NodeData>,
  attributes: GraphAttributes,
  mode: AttributeUpdateMode = 'merge'
): GraphNode<NodeData> {
  const next = copyNode(node)
  next.attributes = mergeAttributes(node.attributes, 'node', attributes, mode)
  return Object.freeze(next)
}

function withEdgeAttributes<EdgeData>(
  edge: GraphEdge<EdgeData>,
  attributes: GraphAttributes,
  mode: AttributeUpdateMode = 'merge'
): GraphEdge<EdgeData> {
  const next = copyEdge(edge)
  next.attributes = mergeAttributes(edge.attributes, 'edge', attributes, mode)
  return Object.freeze(next)
}

function withNodeData<NodeData>(
  node: GraphNode<NodeData>,
  data: NodeData
): GraphNode<NodeData> {
  const next = copyNode(node)
  next.data = data
  return Object.freeze(next)
}

function withEdgeData<EdgeData>(
  edge: GraphEdge<EdgeData>,
  data: EdgeData
): GraphEdge<EdgeData> {
  const next = copyEdge(edge)
  next.data = data
  return Object.freeze(next)
}

function withPosition<NodeData>(
  node: GraphNode<NodeData>,
  position: Point | null
): GraphNode<NodeData> {
  if (position !== null) validatePoint(position, node.id)
  const next = copyNode(node)
  next.position = position && Object.freeze({ x: position.x, y: position.y })
  next.needsLayout = position === null
  return Object.freeze(next)
}

type KeyTest = (key: InternalGraphId) => boolean

/** Checks a node before it is added and returns its key. */
function validateNewNode(
  node: RawNode<unknown>,
  isTaken: KeyTest
): InternalGraphId {
  if (!isRecord(node)) {
    throwInvalid('node', 'Node must be an object.')
  }

  if (!isValidGraphId(node.id)) {
    throwInvalid('node', 'Node must have a string or finite number id.', 'id')
  }

  if (node.position !== undefined) {
    validatePoint(node.position, node.id)
  }
  validateNodeValues(node)

  const key = normalizeGraphId(node.id)

  if (isTaken(key)) {
    throwGraphError({
      code: 'DUPLICATE_NODE_ID',
      message: `Node id ${JSON.stringify(node.id)} already exists after normalization.`,
      itemType: 'node',
      itemId: node.id,
      field: 'id'
    })
  }
  return key
}

/** Checks an edge before it is added, apart from an id that is taken. */
function validateNewEdge(edge: RawEdge<unknown>, hasNode: KeyTest) {
  if (!isRecord(edge)) {
    throwInvalid('edge', 'Edge must be an object.')
  }

  const itemId = isValidGraphId(edge.id) ? edge.id : undefined

  if (edge.id !== undefined && !isValidGraphId(edge.id)) {
    throwInvalid(
      'edge',
      'Edge id must be a string or finite number when provided.',
      'id'
    )
  }

  if (!isValidGraphId(edge.source)) {
    throwInvalid(
      'edge',
      'Edge source must be a string or finite number node id.',
      'source',
      itemId
    )
  }

  if (!isValidGraphId(edge.target)) {
    throwInvalid(
      'edge',
      'Edge target must be a string or finite number node id.',
      'target',
      itemId
    )
  }
  validateEdgeValues(edge)

  const sourceKey = normalizeGraphId(edge.source)
  const targetKey = normalizeGraphId(edge.target)

  for (const end of ['source', 'target'] as const)
    if (!hasNode(end === 'source' ? sourceKey : targetKey))
      throwGraphError({
        code: end === 'source' ? 'MISSING_EDGE_SOURCE' : 'MISSING_EDGE_TARGET',
        message: missingEdgeEndMessage(end, edge),
        itemType: 'edge',
        itemId,
        field: end
      })
  return { itemId, sourceKey, targetKey }
}

function validateNewEdgeId(
  edgeId: GraphId,
  isGenerated: boolean,
  isTaken: KeyTest
): void {
  if (isTaken(normalizeGraphId(edgeId))) {
    throwGraphError({
      code: isGenerated ? 'GENERATED_EDGE_ID_COLLISION' : 'DUPLICATE_EDGE_ID',
      message: isGenerated
        ? `Generated edge id ${JSON.stringify(edgeId)} collides with an existing edge id.`
        : `Edge id ${JSON.stringify(edgeId)} already exists after normalization.`,
      itemType: 'edge',
      itemId: edgeId,
      field: 'id'
    })
  }
}

function requireItem<Item>(
  id: GraphId,
  itemType: 'node' | 'edge',
  find: (key: InternalGraphId) => Item | undefined
): Item {
  const isValid = isValidGraphId(id)
  const item = isValid ? find(normalizeGraphId(id)) : undefined
  if (item === undefined)
    throwGraphError({
      code: itemType === 'node' ? 'UNKNOWN_NODE_ID' : 'UNKNOWN_EDGE_ID',
      message: `${itemType === 'node' ? 'Node' : 'Edge'} id ${JSON.stringify(id)} does not exist.`,
      itemType,
      itemId: isValid ? id : undefined
    })
  return item
}

function validateAttributeUpdateMode(
  mode: AttributeUpdateMode,
  itemType: 'node' | 'edge'
): void {
  if (mode !== 'merge' && mode !== 'replace') {
    throwInvalid(
      itemType,
      'Attribute update mode must be "merge" or "replace".',
      'mode'
    )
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
    Object.defineProperty(this.prototype, edgeEnds, { value: edgeEndsOf })
    Object.defineProperty(this, listChanges, { value: changedPlaces })
  }

  constructor(graph?: RawGraphInput<NodeData, EdgeData>) {
    this.state = createGraphStoreState()

    if (graph !== undefined) {
      this.loadGraph(graph)
    }
  }

  loadGraph(graph: RawGraphInput<NodeData, EdgeData>): GraphMutationResult {
    const nextState = takePreparedLoad(graph) ?? readGraph(graph)
    let nextGeneratedEdgeSequence = Math.max(
      this.nextGeneratedEdgeSequence,
      graph.edges?.length ?? 0
    )
    for (const edge of nextState.edges.read())
      nextGeneratedEdgeSequence = sequenceAfterEdgeId(
        nextGeneratedEdgeSequence,
        edge.id
      )

    this.state = nextState
    this.nextGeneratedEdgeSequence = nextGeneratedEdgeSequence

    return this.commit([this.loaded], 'load')
  }

  private readonly loaded: GraphEventFactory<NodeData, EdgeData> = (
    version
  ) => ({
    type: 'graph:loaded',
    version,
    nodeCount: this.state.nodes.size,
    edgeCount: this.state.edges.size
  })

  clear(): GraphMutationResult {
    this.state = createGraphStoreState()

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
    validateNewNode(node, (key) => this.state.nodes.has(key))
    this.state.nodes.closeHoles()
    const nextNode = createGraphNode(node, this.state.nodes.nextIndex)
    this.state.nodes.append(nextNode)
    this.state.bounds.move(null, nextNode.position)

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
    const { sourceKey, targetKey } = validateNewEdge(edge, (key) =>
      this.state.nodes.has(key)
    )
    const generatedId = edge.id === undefined
    const edgeId =
      edge.id ??
      createGeneratedEdgeId(
        sourceKey,
        targetKey,
        this.nextGeneratedEdgeSequence
      )
    validateNewEdgeId(edgeId, generatedId, (key) => this.state.edges.has(key))
    this.state.edges.closeHoles()
    const nextEdge = createGraphEdge(edge, this.state.edges.nextIndex, {
      id: edgeId,
      generatedId,
      generatedSequence: this.nextGeneratedEdgeSequence
    })

    this.state.edges.append(nextEdge)
    this.state.edgeIndexes.append(nextEdge)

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
    const node = this.findRequiredNode(id)
    const { nodes, edges, edgeIndexes, bounds } = this.state
    const removedEdges = edgeIndexes
      .keys('incident', node.key)
      .map((key) => edges.find(key)!)
    const removedEdgeIds = Object.freeze(
      removedEdges.map((edge) => edge.id)
    ) as readonly GraphId[]
    nodes.remove(node)
    bounds.move(node.position, null)
    this.removeEdges(removedEdges)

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
    const edge = this.findRequiredEdge(id)

    this.removeEdges([edge])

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
    const nextNode = withNodeData(node, data)

    return this.replaceNode(nextNode, 'data')
  }

  updateEdgeData(id: GraphId, data: EdgeData): GraphMutationResult {
    const edge = this.getRequiredEdge(id)
    const nextEdge = withEdgeData(edge, data)

    return this.replaceEdge(nextEdge, 'data')
  }

  updateNodeAttributes(
    id: GraphId,
    attributes: GraphAttributes,
    mode: AttributeUpdateMode = 'merge'
  ): GraphMutationResult {
    const node = this.getRequiredNode(id)
    return this.replaceNode(
      withNodeAttributes(node, attributes, mode),
      'attributes'
    )
  }

  updateEdgeAttributes(
    id: GraphId,
    attributes: GraphAttributes,
    mode: AttributeUpdateMode = 'merge'
  ): GraphMutationResult {
    const edge = this.getRequiredEdge(id)
    return this.replaceEdge(
      withEdgeAttributes(edge, attributes, mode),
      'attributes'
    )
  }

  updateNodePosition(id: GraphId, position: Point | null): GraphMutationResult {
    const node = this.findRequiredNode(id)
    const nextNode = withPosition(node, position)

    this.replaceNodes([nextNode])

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

  /**
   * Moves several nodes at once. Name a layout as `source`, so that an edit
   * history can still undo what people did before it.
   */
  updateNodePositions(
    updates: readonly NodePositionUpdate[],
    { source }: { readonly source?: 'layout' } = {}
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

      const node = this.findRequiredNode(update.id)
      const nextNode = withPosition(node, update.position)

      if (nextNodes.has(node.key)) {
        throwGraphError({
          code: 'DUPLICATE_NODE_ID',
          message: `Node id ${JSON.stringify(update.id)} occurs more than once in a position update.`,
          itemType: 'node',
          itemId: update.id,
          field: 'id'
        })
      }

      nextNodes.set(node.key, nextNode)
      nodeIds.push(node.id)
      nodeKeys.push(node.key)
    }

    this.replaceNodes(nextNodes.values())

    const frozenNodeIds = Object.freeze(nodeIds)
    const frozenNodeKeys = Object.freeze(nodeKeys)

    return this.commit(
      [
        (version) => ({
          type: 'node:positions-updated',
          version,
          updateCount: updates.length,
          ...(source === undefined ? {} : { source }),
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
      throwInvalid('graph', 'Batch operations must be an array.', 'operations')
    }
    if (!isRecord(options)) {
      throwInvalid('graph', 'Batch options must be an object.', 'options')
    }
    if (
      options.id !== undefined &&
      (typeof options.id !== 'string' || options.id.length === 0)
    ) {
      throwInvalid(
        'graph',
        'Batch id must be a nonempty string when provided.',
        'id'
      )
    }

    const onCommit = (
      options as GraphBatchOptions & {
        [captureBatchCommit]?: (result: GraphBatchMutationResult) => void
      }
    )[captureBatchCommit]
    /** The operations turn the graph into a new one that was loaded. */
    const isLoad = loadAsBatch in operations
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
    const draftNodes = new ItemDraft(original.nodes)
    const draftEdges = new ItemDraft(original.edges)
    const draftIncidentEdgeKeys = new Map<
      InternalGraphId,
      Set<InternalGraphId>
    >()
    let generatedEdgeSequence = this.nextGeneratedEdgeSequence
    const affectedNodes = new Map<InternalGraphId, GraphId>()
    const affectedEdges = new Map<InternalGraphId, GraphId>()
    const reasons = new Set<GraphBatchReason>()

    const affectNode = ({ key, id }: GraphNode<NodeData>): void => {
      if (!affectedNodes.has(key)) affectedNodes.set(key, id)
    }
    const affectEdge = ({ key, id }: GraphEdge<EdgeData>): void => {
      if (!affectedEdges.has(key)) affectedEdges.set(key, id)
    }
    const originalIncident = (key: InternalGraphId) =>
      original.edgeIndexes.keys('incident', key)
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
      incidentDraft(edge.sourceKey).add(edge.key)
      if (edge.sourceKey !== edge.targetKey)
        incidentDraft(edge.targetKey).add(edge.key)
    }
    const detachDraftEdge = (edge: GraphEdge<EdgeData>): void => {
      if (draftNodes.has(edge.sourceKey))
        incidentDraft(edge.sourceKey).delete(edge.key)
      if (edge.sourceKey !== edge.targetKey && draftNodes.has(edge.targetKey))
        incidentDraft(edge.targetKey).delete(edge.key)
    }
    const removeDraftEdge = (edge: GraphEdge<EdgeData>): void => {
      draftEdges.remove(edge.key)
      detachDraftEdge(edge)
    }
    const requiredNode = (id: GraphId) =>
      requireItem(id, 'node', (key) => draftNodes.get(key))
    const requiredEdge = (id: GraphId) =>
      requireItem(id, 'edge', (key) => draftEdges.get(key))

    for (const [operationIndex, operation] of queuedOperations.entries()) {
      const candidate: unknown = operation
      if (!isRecord(candidate) || typeof candidate.type !== 'string') {
        throwInvalid(
          'graph',
          `Batch operation at index ${operationIndex} must have a type.`,
          'type'
        )
      }

      switch (operation.type) {
        case 'add-node': {
          const rawNode = operation.node
          const key = validateNewNode(rawNode, (key) => draftNodes.has(key))
          const node = createGraphNode<NodeData>(
            rawNode,
            original.nodes.nextIndex
          )
          draftNodes.add(node)
          draftIncidentEdgeKeys.set(key, new Set())
          affectNode(node)
          reasons.add('node:add')
          break
        }
        case 'add-edge': {
          const rawEdge = operation.edge
          const { itemId, sourceKey, targetKey } = validateNewEdge(
            rawEdge,
            (key) => draftNodes.has(key)
          )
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
            throwInvalid(
              'edge',
              'Restoring a generated edge ID requires a supplied generated ID.',
              'id',
              itemId
            )
          }
          const generatingId = rawEdge.id === undefined
          const edgeId =
            rawEdge.id ??
            createGeneratedEdgeId(sourceKey, targetKey, generatedEdgeSequence)
          validateNewEdgeId(edgeId, generatingId, (key) => draftEdges.has(key))
          const edge = createGraphEdge<EdgeData>(
            rawEdge,
            original.edges.nextIndex,
            {
              id: edgeId,
              generatedId: generatingId || restoreGeneratedId === true,
              generatedSequence: generatedEdgeSequence
            }
          )
          draftEdges.add(edge)
          attachDraftEdge(edge)
          generatedEdgeSequence = sequenceAfterEdgeId(
            generatedEdgeSequence,
            edgeId
          )
          affectEdge(edge)
          reasons.add('edge:add')
          break
        }
        case 'remove-node': {
          const node = requiredNode(operation.id)
          draftNodes.remove(node.key)
          affectNode(node)
          reasons.add('node:remove')
          const incidentEdgeKeys =
            draftIncidentEdgeKeys.get(node.key) ?? originalIncident(node.key)
          draftIncidentEdgeKeys.delete(node.key)
          for (const edgeKey of incidentEdgeKeys) {
            const edge = draftEdges.get(edgeKey)
            if (edge === undefined) continue
            removeDraftEdge(edge)
            affectEdge(edge)
            reasons.add('edge:remove')
          }
          break
        }
        case 'remove-edge': {
          const edge = requiredEdge(operation.id)
          removeDraftEdge(edge)
          affectEdge(edge)
          reasons.add('edge:remove')
          break
        }
        case 'update-node-label': {
          const node = requiredNode(operation.id)
          validateLabel(operation.label, 'node', node.id)
          draftNodes.replace(Object.freeze({ ...node, label: operation.label }))
          affectNode(node)
          reasons.add('node:update')
          break
        }
        case 'update-edge-label': {
          const edge = requiredEdge(operation.id)
          validateLabel(operation.label, 'edge', edge.id)
          draftEdges.replace(Object.freeze({ ...edge, label: operation.label }))
          affectEdge(edge)
          reasons.add('edge:update')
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
          draftEdges.replace(next)
          attachDraftEdge(next)
          affectEdge(edge)
          reasons.add('edge:update')
          break
        }
        case 'update-node-data': {
          const node = requiredNode(operation.id)
          draftNodes.replace(withNodeData(node, operation.data))
          affectNode(node)
          reasons.add('node:update')
          break
        }
        case 'update-edge-data': {
          const edge = requiredEdge(operation.id)
          draftEdges.replace(withEdgeData(edge, operation.data))
          affectEdge(edge)
          reasons.add('edge:update')
          break
        }
        case 'update-node-attributes': {
          const node = requiredNode(operation.id)
          draftNodes.replace(
            withNodeAttributes(node, operation.attributes, operation.mode)
          )
          affectNode(node)
          reasons.add('node:update')
          break
        }
        case 'update-edge-attributes': {
          const edge = requiredEdge(operation.id)
          draftEdges.replace(
            withEdgeAttributes(edge, operation.attributes, operation.mode)
          )
          affectEdge(edge)
          reasons.add('edge:update')
          break
        }
        case 'update-node-position': {
          const node = requiredNode(operation.id)
          draftNodes.replace(withPosition(node, operation.position))
          affectNode(node)
          reasons.add('position:update')
          break
        }
        default:
          throwInvalid(
            'graph',
            `Unknown batch operation type ${JSON.stringify(candidate.type)} at index ${operationIndex}.`,
            'type'
          )
      }
    }

    const frozenReasons = Object.freeze([...reasons])
    const { bounds, edgeIndexes } = original
    draftNodes.apply({
      removed: (nodes) => {
        for (const node of nodes) bounds.move(node.position, null)
      },
      replaced: (before, after) => bounds.move(before.position, after.position),
      added: (node) => bounds.move(null, node.position)
    })
    draftEdges.apply({
      removed: (edges) => edgeIndexes.remove(edges),
      replaced: (before, after) => {
        if (
          before.sourceKey !== after.sourceKey ||
          before.targetKey !== after.targetKey
        )
          edgeIndexes.rewire(before, after)
      },
      added: (edge) => edgeIndexes.append(edge)
    })
    this.nextGeneratedEdgeSequence = isLoad
      ? Math.max(generatedEdgeSequence, original.edges.size)
      : generatedEdgeSequence
    const batch = {
      batchId,
      operationCount,
      affectedNodeIds: Object.freeze([...affectedNodes.values()]),
      affectedEdgeIds: Object.freeze([...affectedEdges.values()])
    }
    const result = this.commit(
      [
        isLoad
          ? this.loaded
          : (version) => ({
              type: 'graph:batch-applied',
              version,
              ...batch,
              reasons: frozenReasons
            })
      ],
      isLoad ? 'load' : 'batch',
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

    return this.state.nodes.get(normalizeGraphId(id))
  }

  getEdge(id: GraphId): GraphEdge<EdgeData> | undefined {
    if (!isValidGraphId(id)) {
      return undefined
    }

    return this.state.edges.get(normalizeGraphId(id))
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
    return this.state.nodes.read()
  }

  getEdges(): readonly GraphEdge<EdgeData>[] {
    return this.state.edges.read()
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
    const { nodes, edgeIndexes } = this.state
    const neighbors: GraphNode<NodeData>[] = []
    // Most nodes have few neighbors, and then a list is faster than a set.
    let known: Set<GraphNode<NodeData>> | undefined
    const add = (key: InternalGraphId): void => {
      const node = nodes.get(key)!
      if (known ? known.has(node) : neighbors.includes(node)) return
      if (node.key === nodeKey) return
      neighbors.push(node)
      if (known) known.add(node)
      else if (neighbors.length > 16) known = new Set(neighbors)
    }
    if (direction !== 'in') edgeIndexes.forEachOther('outgoing', nodeKey, add)
    if (direction !== 'out') edgeIndexes.forEachOther('incoming', nodeKey, add)
    return Object.freeze(neighbors)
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
    return this.state.bounds.read()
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

  private edgeKeys(
    index: EdgeListIndex,
    key: string
  ): readonly InternalGraphId[] {
    return this.state.edgeIndexes.keys(index, key)
  }

  private getEdgesForNode(
    index: 'outgoing' | 'incoming' | 'incident',
    nodeId: GraphId
  ): readonly GraphEdge<EdgeData>[] {
    if (!isValidGraphId(nodeId)) {
      return []
    }

    return this.resolveEdges(this.edgeKeys(index, normalizeGraphId(nodeId)))
  }

  private resolveEdges(
    edgeKeys: readonly InternalGraphId[]
  ): readonly GraphEdge<EdgeData>[] {
    const { edges } = this.state
    return Object.freeze(edgeKeys.map((key) => edges.get(key)!))
  }

  private replaceNodes(replacements: Iterable<GraphNode<NodeData>>): void {
    const { nodes, bounds } = this.state
    for (const node of replacements) {
      const before = nodes.find(node.key)!.position
      nodes.replace(node)
      bounds.move(before, node.position)
    }
  }

  private removeEdges(removed: readonly GraphEdge<EdgeData>[]): void {
    for (const edge of removed) this.state.edges.remove(edge)
    this.state.edgeIndexes.remove(removed)
  }

  /** A node that leaves the store, so its `index` has to be right. */
  private getRequiredNode(id: GraphId): GraphNode<NodeData> {
    this.state.nodes.closeHoles()
    return this.findRequiredNode(id)
  }

  private getRequiredEdge(id: GraphId): GraphEdge<EdgeData> {
    this.state.edges.closeHoles()
    return this.findRequiredEdge(id)
  }

  /** After removals, the `index` may be too high until the next read. */
  private findRequiredNode(id: GraphId): GraphNode<NodeData> {
    return requireItem(id, 'node', (key) => this.state.nodes.find(key))
  }

  private findRequiredEdge(id: GraphId): GraphEdge<EdgeData> {
    return requireItem(id, 'edge', (key) => this.state.edges.find(key))
  }

  private replaceNode(
    node: GraphNode<NodeData>,
    change: 'data' | 'attributes'
  ): GraphMutationResult {
    this.replaceNodes([node])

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
    this.state.edges.replace(edge)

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
    if (
      failure === undefined &&
      this.listenersByType.size === 0 &&
      this.anyListeners.size === 0
    )
      return { ok: true, version }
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

    for (const listener of typeListeners ? [...typeListeners.keys()] : []) {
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
