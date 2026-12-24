import type {
  GraphAttributes,
  GraphBatchOperation,
  GraphId,
  GraphStore,
  Point,
  RawEdge,
  RawNode
} from '@graphspotlight/core'

/**
 * Versioned, app-owned clipboard content for a copied subgraph.
 *
 * @experimental
 */
export interface SubgraphClipboard<NodeData = unknown, EdgeData = unknown> {
  readonly format: 'graphora-subgraph'
  readonly version: 1
  readonly nodes: readonly RawNode<NodeData>[]
  /** Only edges between copied nodes; edges to outside nodes are dropped. */
  readonly edges: readonly RawEdge<EdgeData>[]
  /** Edges that touched a copied node but left the selection. */
  readonly droppedEdgeCount: number
}

/** @experimental */
export interface CopySubgraphOptions {
  /** Also copy external edges' count only (default) or reject them. */
  readonly externalEdges?: 'drop' | 'reject'
}

/** @experimental */
export type CopySubgraphResult<N, E> =
  | { readonly ok: true; readonly clipboard: SubgraphClipboard<N, E> }
  | {
      readonly ok: false
      readonly reason: 'empty' | 'missing-node' | 'external-edges'
      readonly message: string
    }

const cloneAttributes = (attributes: Readonly<GraphAttributes>) =>
  structuredClone(attributes) as GraphAttributes

/**
 * Copy nodes and the edges between them. Ids, ports, labels, positions and
 * attributes are kept; data is copied by reference (app-owned, opaque).
 *
 * @experimental
 */
export function copySubgraph<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  nodeIds: readonly GraphId[],
  options: CopySubgraphOptions = {}
): CopySubgraphResult<NodeData, EdgeData> {
  const nodes = []
  const keys = new Set<string>()
  for (const id of new Set(nodeIds)) {
    const node = store.getNode(id)
    if (node === undefined)
      return {
        ok: false,
        reason: 'missing-node',
        message: `Node ${String(id)} is missing.`
      }
    if (keys.has(node.key)) continue
    keys.add(node.key)
    nodes.push(node)
  }
  if (nodes.length === 0)
    return { ok: false, reason: 'empty', message: 'Select nodes to copy.' }
  const edges = new Map<string, RawEdge<EdgeData>>()
  let dropped = 0
  const seen = new Set<string>()
  for (const node of nodes)
    for (const edge of store.getIncidentEdges(node.id)) {
      if (seen.has(edge.key)) continue
      seen.add(edge.key)
      if (keys.has(edge.sourceKey) && keys.has(edge.targetKey))
        edges.set(edge.key, {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          directed: edge.directed,
          ...(edge.label === undefined ? {} : { label: edge.label }),
          ...(edge.data === undefined ? {} : { data: edge.data }),
          attributes: cloneAttributes(edge.attributes)
        })
      else dropped += 1
    }
  if (dropped > 0 && options.externalEdges === 'reject')
    return {
      ok: false,
      reason: 'external-edges',
      message: `${String(dropped)} connections leave the selection.`
    }
  return {
    ok: true,
    clipboard: Object.freeze({
      format: 'graphora-subgraph',
      version: 1,
      nodes: Object.freeze(
        nodes.map((node): RawNode<NodeData> => ({
          id: node.id,
          ...(node.label === undefined ? {} : { label: node.label }),
          ...(node.data === undefined ? {} : { data: node.data }),
          ...(node.position === null ? {} : { position: { ...node.position } }),
          attributes: cloneAttributes(node.attributes)
        }))
      ),
      edges: Object.freeze([...edges.values()]),
      droppedEdgeCount: dropped
    })
  }
}

/** @experimental */
export interface PasteSubgraphOptions {
  /** World offset applied to copied positions. Default `{ x: 40, y: 40 }`. */
  readonly offset?: Point
  /** Choose a new id; must be unused. Default `<id>-copy`, `<id>-copy-2`, … */
  readonly createId?: (
    original: GraphId,
    kind: 'node' | 'edge',
    isUsed: (id: GraphId) => boolean
  ) => GraphId
}

/** @experimental */
export interface PastePlan<NodeData = unknown, EdgeData = unknown> {
  readonly operations: readonly GraphBatchOperation<NodeData, EdgeData>[]
  readonly nodeIds: ReadonlyMap<GraphId, GraphId>
  readonly edgeIds: ReadonlyMap<GraphId, GraphId>
}

function defaultId(
  original: GraphId,
  _kind: 'node' | 'edge',
  isUsed: (id: GraphId) => boolean
): GraphId {
  let candidate = `${String(original)}-copy`
  for (let index = 2; isUsed(candidate); index += 1)
    candidate = `${String(original)}-copy-${String(index)}`
  return candidate
}

/**
 * Plan pasting a clipboard with fresh ids. Internal edges are rewritten to
 * the new nodes and keep their ports. Apply the operations as one batch, for
 * example through `history.apply('Paste', plan.operations)`.
 *
 * @experimental
 */
export function planPasteSubgraph<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  clipboard: SubgraphClipboard<NodeData, EdgeData>,
  options: PasteSubgraphOptions = {}
): PastePlan<NodeData, EdgeData> {
  if (clipboard?.format !== 'graphora-subgraph' || clipboard.version !== 1)
    throw new TypeError('Unsupported clipboard content.')
  const offset = options.offset ?? { x: 40, y: 40 }
  const createId = options.createId ?? defaultId
  const reserved = new Set<string>()
  const used = (kind: 'node' | 'edge') => (id: GraphId) =>
    reserved.has(`${kind}:${String(id)}`) ||
    (kind === 'node' ? store.getNode(id) : store.getEdge(id)) !== undefined
  const fresh = (original: GraphId, kind: 'node' | 'edge') => {
    const id = createId(original, kind, used(kind))
    if (used(kind)(id))
      throw new Error(`Pasted ${kind} id ${String(id)} is already used.`)
    reserved.add(`${kind}:${String(id)}`)
    return id
  }
  const nodeIds = new Map<GraphId, GraphId>()
  // An edge can name the numeric id of its node as text.
  const nodeIdsByKey = new Map<string, GraphId>()
  const edgeIds = new Map<GraphId, GraphId>()
  const operations: GraphBatchOperation<NodeData, EdgeData>[] = []
  for (const node of clipboard.nodes) {
    const id = fresh(node.id, 'node')
    nodeIds.set(node.id, id)
    nodeIdsByKey.set(String(node.id), id)
    operations.push({
      type: 'add-node',
      node: {
        ...node,
        id,
        ...(node.position
          ? {
              position: {
                x: node.position.x + offset.x,
                y: node.position.y + offset.y
              }
            }
          : {}),
        attributes: cloneAttributes(node.attributes ?? {})
      }
    })
  }
  for (const edge of clipboard.edges) {
    const source = nodeIdsByKey.get(String(edge.source))
    const target = nodeIdsByKey.get(String(edge.target))
    if (source === undefined || target === undefined)
      throw new TypeError('Clipboard edge references a node outside it.')
    const id = fresh(
      edge.id ?? `${String(edge.source)}-${String(edge.target)}`,
      'edge'
    )
    edgeIds.set(edge.id ?? id, id)
    operations.push({
      type: 'add-edge',
      edge: {
        ...edge,
        id,
        source,
        target,
        attributes: cloneAttributes(edge.attributes ?? {})
      }
    })
  }
  return Object.freeze({
    operations: Object.freeze(operations),
    nodeIds,
    edgeIds
  })
}

/**
 * JSON text for the system clipboard. Node and edge data must be JSON-safe;
 * apps with opaque data keep the in-memory clipboard instead.
 *
 * @experimental
 */
export function serializeSubgraphClipboard(
  clipboard: SubgraphClipboard
): string {
  return JSON.stringify(clipboard)
}

/**
 * Parse and validate clipboard JSON; returns null for foreign content.
 *
 * @experimental
 */
export function parseSubgraphClipboard(text: string): SubgraphClipboard | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const candidate = value as Partial<SubgraphClipboard>
  if (
    candidate.format !== 'graphora-subgraph' ||
    candidate.version !== 1 ||
    !Array.isArray(candidate.nodes) ||
    !Array.isArray(candidate.edges)
  )
    return null
  if (
    !candidate.nodes.every((node) =>
      ['string', 'number'].includes(typeof node?.id)
    )
  )
    return null
  const ids = new Set(candidate.nodes.map((node) => String(node.id)))
  for (const edge of candidate.edges)
    if (!ids.has(String(edge?.source)) || !ids.has(String(edge?.target)))
      return null
  return candidate as SubgraphClipboard
}

/**
 * Round a world position to the nearest grid point (zoom independent).
 *
 * @experimental
 */
export function snapToGrid(point: Point, grid: number | Point): Point {
  const size = typeof grid === 'number' ? { x: grid, y: grid } : grid
  if (!(size.x > 0) || !(size.y > 0) || !Number.isFinite(size.x + size.y))
    throw new TypeError('Grid size must be positive and finite.')
  return {
    x: Math.round(point.x / size.x) * size.x,
    y: Math.round(point.y / size.y) * size.y
  }
}
