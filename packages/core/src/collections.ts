import { GraphError } from './errors.js'
import type { GraphStore } from './graph-store.js'
import { isValidGraphId, normalizeGraphId } from './ids.js'
import type {
  AttributeUpdateMode,
  GraphAttributes,
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphEdge,
  GraphId,
  GraphNode,
  InternalGraphId,
  NeighborDirection
} from './types.js'

/** Fixed normalized membership, resolved against current store records on each read. */
interface CollectionReads<Item> {
  /** Number of members that currently exist in the source store. */
  readonly size: number
  /** Current stored ID representations, in current store order. */
  ids(): readonly GraphId[]
  keys(): readonly InternalGraphId[]
  /** Frozen record array; application data retains its original reference semantics. */
  toArray(): readonly Item[]
  has(id: GraphId): boolean
  map<T>(mapper: (item: Item, index: number) => T): readonly T[]
  forEach(visitor: (item: Item, index: number) => void): void
}

/** Store-backed node membership with one-hop traversal and atomic batch helpers. */
export interface GraphNodeCollection<
  NodeData = unknown,
  EdgeData = unknown
> extends CollectionReads<GraphNode<NodeData>> {
  filter(
    predicate: (node: GraphNode<NodeData>, index: number) => boolean
  ): GraphNodeCollection<NodeData, EdgeData>
  /** Union of source/target neighbors; ignores own self-loops, even for undirected edges. */
  neighbors(
    direction?: NeighborDirection
  ): GraphNodeCollection<NodeData, EdgeData>
  incidentEdges(): GraphEdgeCollection<NodeData, EdgeData>
  outgoingEdges(): GraphEdgeCollection<NodeData, EdgeData>
  incomingEdges(): GraphEdgeCollection<NodeData, EdgeData>
  updateAttributes(
    attributes: GraphAttributes,
    mode?: AttributeUpdateMode
  ): GraphBatchMutationResult
  /** Synchronously compute data, then commit one batch. Updaters must not mutate the store. */
  updateData(
    updater: (node: GraphNode<NodeData>, index: number) => NodeData
  ): GraphBatchMutationResult
}

/** Store-backed edge membership with atomic batch helpers. */
export interface GraphEdgeCollection<
  NodeData = unknown,
  EdgeData = unknown
> extends CollectionReads<GraphEdge<EdgeData>> {
  filter(
    predicate: (edge: GraphEdge<EdgeData>, index: number) => boolean
  ): GraphEdgeCollection<NodeData, EdgeData>
  updateAttributes(
    attributes: GraphAttributes,
    mode?: AttributeUpdateMode
  ): GraphBatchMutationResult
  /** Synchronously compute data, then commit one batch. Updaters must not mutate the store. */
  updateData(
    updater: (edge: GraphEdge<EdgeData>, index: number) => EdgeData
  ): GraphBatchMutationResult
}

type KeyedItem = { readonly id: GraphId; readonly key: InternalGraphId }

class Collection<Item extends KeyedItem> implements CollectionReads<Item> {
  readonly #members: ReadonlySet<InternalGraphId>
  readonly #read: () => readonly Item[]

  constructor(read: () => readonly Item[], keys: readonly InternalGraphId[]) {
    this.#read = read
    this.#members = new Set(keys)
  }

  protected resolve(records: readonly Item[]): readonly Item[] {
    return Object.freeze(records.filter((item) => this.#members.has(item.key)))
  }

  toArray(): readonly Item[] {
    return this.resolve(this.#read())
  }
  get size(): number {
    return this.toArray().length
  }
  /** Current stored ID representations, in current store order. */
  ids(): readonly GraphId[] {
    return Object.freeze(this.toArray().map((item) => item.id))
  }
  keys(): readonly InternalGraphId[] {
    return Object.freeze(this.toArray().map((item) => item.key))
  }
  has(id: GraphId): boolean {
    if (!isValidGraphId(id)) return false
    const key = normalizeGraphId(id)
    return (
      this.#members.has(key) && this.#read().some((item) => item.key === key)
    )
  }
  map<T>(mapper: (item: Item, index: number) => T): readonly T[] {
    return Object.freeze(
      this.toArray().map((item, index) => mapper(item, index))
    )
  }
  forEach(visitor: (item: Item, index: number) => void): void {
    this.toArray().forEach((item, index) => visitor(item, index))
  }
}

class NodeCollection<NodeData, EdgeData>
  extends Collection<GraphNode<NodeData>>
  implements GraphNodeCollection<NodeData, EdgeData>
{
  readonly #store: GraphStore<NodeData, EdgeData>
  constructor(
    store: GraphStore<NodeData, EdgeData>,
    keys: readonly InternalGraphId[]
  ) {
    super(() => store.getNodes(), keys)
    this.#store = store
    Object.freeze(this)
  }
  filter(
    predicate: (node: GraphNode<NodeData>, index: number) => boolean
  ): GraphNodeCollection<NodeData, EdgeData> {
    const keys = this.toArray()
      .filter((node, index) => predicate(node, index))
      .map((node) => node.key)
    return new NodeCollection(this.#store, keys)
  }
  neighbors(
    direction: NeighborDirection = 'both'
  ): GraphNodeCollection<NodeData, EdgeData> {
    validateDirection(direction)
    const snapshot = this.#store.snapshot()
    const seeds = new Set(this.resolve(snapshot.nodes).map((node) => node.key))
    const neighbors = new Set<InternalGraphId>()
    for (const edge of snapshot.edges) {
      if (edge.sourceKey === edge.targetKey) continue
      if (direction !== 'in' && seeds.has(edge.sourceKey))
        neighbors.add(edge.targetKey)
      if (direction !== 'out' && seeds.has(edge.targetKey))
        neighbors.add(edge.sourceKey)
    }
    return new NodeCollection(
      this.#store,
      snapshot.nodes
        .filter((node) => neighbors.has(node.key))
        .map((node) => node.key)
    )
  }
  incidentEdges(): GraphEdgeCollection<NodeData, EdgeData> {
    return this.connectedEdges('both')
  }
  outgoingEdges(): GraphEdgeCollection<NodeData, EdgeData> {
    return this.connectedEdges('out')
  }
  incomingEdges(): GraphEdgeCollection<NodeData, EdgeData> {
    return this.connectedEdges('in')
  }
  private connectedEdges(
    direction: NeighborDirection
  ): GraphEdgeCollection<NodeData, EdgeData> {
    const snapshot = this.#store.snapshot()
    const seeds = new Set(this.resolve(snapshot.nodes).map((node) => node.key))
    return new EdgeCollection(
      this.#store,
      snapshot.edges
        .filter(
          (edge) =>
            (direction !== 'in' && seeds.has(edge.sourceKey)) ||
            (direction !== 'out' && seeds.has(edge.targetKey))
        )
        .map((edge) => edge.key)
    )
  }
  updateAttributes(
    attributes: GraphAttributes,
    mode: AttributeUpdateMode = 'merge'
  ): GraphBatchMutationResult {
    return this.#store.applyBatch(
      this.toArray().map((node) => ({
        type: 'update-node-attributes',
        id: node.id,
        attributes,
        mode
      }))
    )
  }
  updateData(
    updater: (node: GraphNode<NodeData>, index: number) => NodeData
  ): GraphBatchMutationResult {
    return updateCollectionData(this.#store, this.toArray(), (node, index) => ({
      type: 'update-node-data',
      id: node.id,
      data: updater(node, index)
    }))
  }
}

class EdgeCollection<NodeData, EdgeData>
  extends Collection<GraphEdge<EdgeData>>
  implements GraphEdgeCollection<NodeData, EdgeData>
{
  readonly #store: GraphStore<NodeData, EdgeData>
  constructor(
    store: GraphStore<NodeData, EdgeData>,
    keys: readonly InternalGraphId[]
  ) {
    super(() => store.getEdges(), keys)
    this.#store = store
    Object.freeze(this)
  }
  filter(
    predicate: (edge: GraphEdge<EdgeData>, index: number) => boolean
  ): GraphEdgeCollection<NodeData, EdgeData> {
    return new EdgeCollection(
      this.#store,
      this.toArray()
        .filter((edge, index) => predicate(edge, index))
        .map((edge) => edge.key)
    )
  }
  updateAttributes(
    attributes: GraphAttributes,
    mode: AttributeUpdateMode = 'merge'
  ): GraphBatchMutationResult {
    return this.#store.applyBatch(
      this.toArray().map((edge) => ({
        type: 'update-edge-attributes',
        id: edge.id,
        attributes,
        mode
      }))
    )
  }
  updateData(
    updater: (edge: GraphEdge<EdgeData>, index: number) => EdgeData
  ): GraphBatchMutationResult {
    return updateCollectionData(this.#store, this.toArray(), (edge, index) => ({
      type: 'update-edge-data',
      id: edge.id,
      data: updater(edge, index)
    }))
  }
}

function updateCollectionData<NodeData, EdgeData, Item>(
  store: GraphStore<NodeData, EdgeData>,
  records: readonly Item[],
  operation: (
    item: Item,
    index: number
  ) => GraphBatchOperation<NodeData, EdgeData>
): GraphBatchMutationResult {
  const version = store.getVersion()
  const operations = records.map((item, index) => {
    const result = operation(item, index)
    if (store.getVersion() !== version) {
      throw new GraphError([
        {
          code: 'INVALID_GRAPH',
          message:
            'Collection updater changed the graph; collection updates were not applied.',
          itemType: 'graph'
        }
      ])
    }
    return result
  })
  return store.applyBatch(operations)
}

function validateDirection(direction: NeighborDirection): void {
  if (direction !== 'in' && direction !== 'out' && direction !== 'both') {
    throw new GraphError([
      {
        code: 'INVALID_GRAPH',
        message: 'Collection neighbor direction must be "in", "out" or "both".',
        itemType: 'graph'
      }
    ])
  }
}

function requestedKeys(
  items: readonly KeyedItem[],
  ids?: readonly GraphId[]
): readonly InternalGraphId[] {
  const requested =
    ids === undefined
      ? undefined
      : new Set(ids.filter(isValidGraphId).map(normalizeGraphId))
  return items
    .filter((item) => requested === undefined || requested.has(item.key))
    .map((item) => item.key)
}

export function createNodeCollection<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  ids?: readonly GraphId[]
): GraphNodeCollection<NodeData, EdgeData> {
  return new NodeCollection(store, requestedKeys(store.getNodes(), ids))
}

export function createEdgeCollection<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  ids?: readonly GraphId[]
): GraphEdgeCollection<NodeData, EdgeData> {
  return new EdgeCollection(store, requestedKeys(store.getEdges(), ids))
}
