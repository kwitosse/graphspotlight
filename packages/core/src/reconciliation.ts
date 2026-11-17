import { GraphError } from './errors.js'
import { isValidGraphId, normalizeGraphId } from './ids.js'
import { snapshotToRawGraph } from './data-interchange.js'
import type { GraphStore } from './graph-store.js'
import type {
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphId,
  RawGraph
} from './types.js'
import { validateRawGraph } from './validate.js'

export interface GraphReconciliationOptions<N = unknown, E = unknown> {
  readonly mode?: 'replace' | 'upsert'
  readonly positions?: 'preserve' | 'replace'
  readonly equalNodeData?: (
    previous: N | undefined,
    incoming: N | undefined
  ) => boolean
  readonly equalEdgeData?: (
    previous: E | undefined,
    incoming: E | undefined
  ) => boolean
}
/** Public methods needed for reconciliation, allowing an invocation-local guarded facade. */
export type GraphReconciliationTarget<N = unknown, E = unknown> = Pick<
  GraphStore<N, E>,
  'snapshot' | 'getVersion' | 'applyBatch'
>

export interface GraphReconciliationResult extends GraphBatchMutationResult {
  readonly addedNodeIds: readonly GraphId[]
  readonly updatedNodeIds: readonly GraphId[]
  readonly removedNodeIds: readonly GraphId[]
  readonly unchangedNodeIds: readonly GraphId[]
  readonly addedEdgeIds: readonly GraphId[]
  readonly updatedEdgeIds: readonly GraphId[]
  readonly removedEdgeIds: readonly GraphId[]
  readonly unchangedEdgeIds: readonly GraphId[]
}

function invalid(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}

function equalAttributes(left: unknown, right: unknown): boolean {
  const stack: [unknown, unknown][] = [[left, right]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    if (Object.is(a, b)) continue
    if (
      a === null ||
      b === null ||
      typeof a !== 'object' ||
      typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)
    )
      return false
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length) return false
    for (const key of keys) {
      if (!Object.hasOwn(b, key)) return false
      stack.push([
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      ])
    }
  }
  return true
}

/** Apply an ID-based complete replacement or partial upsert with one atomic batch. */
export function reconcileGraph<N = unknown, E = unknown>(
  store: GraphReconciliationTarget<N, E>,
  input: RawGraph<N, E>,
  options: GraphReconciliationOptions<N, E> = {}
): GraphReconciliationResult {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    invalid('options', 'Reconciliation options must be an object.')
  const mode = options.mode ?? 'replace',
    positions = options.positions ?? 'preserve'
  if (mode !== 'replace' && mode !== 'upsert')
    invalid('mode', 'Unknown reconciliation mode.')
  if (positions !== 'preserve' && positions !== 'replace')
    invalid('positions', 'Unknown reconciliation position policy.')
  for (const field of ['equalNodeData', 'equalEdgeData'] as const)
    if (options[field] !== undefined && typeof options[field] !== 'function')
      invalid(field, 'Data equality must be a function.')
  if (
    !input ||
    typeof input !== 'object' ||
    !Array.isArray(input.nodes) ||
    (input.edges !== undefined && !Array.isArray(input.edges))
  )
    invalid('input', 'Expected a RawGraph with node and optional edge arrays.')
  validateRawGraph({ nodes: input.nodes, edges: [] })
  const incomingEdges = input.edges ?? []
  const incomingEdgeKeys = new Set<string>()
  for (const edge of incomingEdges) {
    if (!edge || !isValidGraphId(edge.id))
      invalid('id', 'Reconciliation requires explicit stable edge IDs.')
    const key = normalizeGraphId(edge.id)
    if (incomingEdgeKeys.has(key))
      invalid('id', 'Duplicate incoming edge ID after normalization.')
    incomingEdgeKeys.add(key)
  }
  const before = store.snapshot(),
    version = before.version
  const previousRaw = snapshotToRawGraph(before)
  const incomingNodes = new Map(
    input.nodes.map((node) => [normalizeGraphId(node.id), node])
  )
  const finalNodes =
    mode === 'upsert'
      ? new Map(
          previousRaw.nodes.map((node) => [normalizeGraphId(node.id), node])
        )
      : new Map()
  const finalEdges =
    mode === 'upsert'
      ? new Map(
          previousRaw.edges!.map((edge) => [normalizeGraphId(edge.id!), edge])
        )
      : new Map()
  for (const node of input.nodes)
    finalNodes.set(normalizeGraphId(node.id), node)
  for (const edge of incomingEdges)
    finalEdges.set(normalizeGraphId(edge.id!), edge)
  validateRawGraph({
    nodes: [...finalNodes.values()],
    edges: [...finalEdges.values()]
  })
  const oldNodes = new Map(before.nodes.map((node) => [node.key, node])),
    oldEdges = new Map(before.edges.map((edge) => [edge.key, edge]))
  const operations: GraphBatchOperation<N, E>[] = []
  const addedNodeIds: GraphId[] = [],
    updatedNodeIds: GraphId[] = [],
    removedNodeIds: GraphId[] = [],
    unchangedNodeIds: GraphId[] = []
  const addedEdgeIds: GraphId[] = [],
    updatedEdgeIds: GraphId[] = [],
    removedEdgeIds: GraphId[] = [],
    unchangedEdgeIds: GraphId[] = []
  const unchangedVersion = () => {
    if (store.snapshot().version !== version)
      invalid(
        'version',
        'The source graph changed during reconciliation callbacks.'
      )
  }
  for (const edge of before.edges)
    if (!finalEdges.has(edge.key)) {
      operations.push({ type: 'remove-edge', id: edge.id })
      removedEdgeIds.push(edge.id)
    }
  for (const node of input.nodes) {
    const old = oldNodes.get(normalizeGraphId(node.id))
    if (!old) {
      operations.push({ type: 'add-node', node })
      addedNodeIds.push(node.id)
      continue
    }
    const start = operations.length
    if (old.label !== node.label)
      operations.push({
        type: 'update-node-label',
        id: old.id,
        label: node.label
      })
    const sameData = (options.equalNodeData ?? Object.is)(old.data, node.data)
    unchangedVersion()
    if (!sameData)
      operations.push({
        type: 'update-node-data',
        id: old.id,
        data: node.data as N
      })
    if (!equalAttributes(old.attributes, node.attributes ?? {}))
      operations.push({
        type: 'update-node-attributes',
        id: old.id,
        attributes: node.attributes ?? {},
        mode: 'replace'
      })
    if (positions === 'replace') {
      const next = node.position ?? null
      if (old.position?.x !== next?.x || old.position?.y !== next?.y)
        operations.push({
          type: 'update-node-position',
          id: old.id,
          position: next
        })
    }
    ;(operations.length === start ? unchangedNodeIds : updatedNodeIds).push(
      old.id
    )
  }
  for (const edge of incomingEdges) {
    const old = oldEdges.get(normalizeGraphId(edge.id!))
    if (!old) {
      operations.push({ type: 'add-edge', edge })
      addedEdgeIds.push(edge.id!)
      continue
    }
    const start = operations.length
    if (old.label !== edge.label)
      operations.push({
        type: 'update-edge-label',
        id: old.id,
        label: edge.label
      })
    if (
      old.sourceKey !== normalizeGraphId(edge.source) ||
      old.targetKey !== normalizeGraphId(edge.target) ||
      old.directed !== (edge.directed ?? true)
    )
      operations.push({
        type: 'update-edge-endpoints',
        id: old.id,
        source: edge.source,
        target: edge.target,
        directed: edge.directed ?? true
      })
    const sameData = (options.equalEdgeData ?? Object.is)(old.data, edge.data)
    unchangedVersion()
    if (!sameData)
      operations.push({
        type: 'update-edge-data',
        id: old.id,
        data: edge.data as E
      })
    if (!equalAttributes(old.attributes, edge.attributes ?? {}))
      operations.push({
        type: 'update-edge-attributes',
        id: old.id,
        attributes: edge.attributes ?? {},
        mode: 'replace'
      })
    ;(operations.length === start ? unchangedEdgeIds : updatedEdgeIds).push(
      old.id
    )
  }
  // Rewire retained edges before removal of their old endpoints.
  for (const node of before.nodes)
    if (!finalNodes.has(node.key)) {
      operations.push({ type: 'remove-node', id: node.id })
      removedNodeIds.push(node.id)
    }
  if (mode === 'upsert') {
    for (const node of before.nodes)
      if (!incomingNodes.has(node.key)) unchangedNodeIds.push(node.id)
    for (const edge of before.edges)
      if (!incomingEdgeKeys.has(edge.key)) unchangedEdgeIds.push(edge.id)
  }
  unchangedVersion()
  const result = store.applyBatch(operations)
  return Object.freeze({
    ...result,
    addedNodeIds: Object.freeze(addedNodeIds),
    updatedNodeIds: Object.freeze(updatedNodeIds),
    removedNodeIds: Object.freeze(removedNodeIds),
    unchangedNodeIds: Object.freeze(unchangedNodeIds),
    addedEdgeIds: Object.freeze(addedEdgeIds),
    updatedEdgeIds: Object.freeze(updatedEdgeIds),
    removedEdgeIds: Object.freeze(removedEdgeIds),
    unchangedEdgeIds: Object.freeze(unchangedEdgeIds)
  })
}
