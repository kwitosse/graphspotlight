import type {
  GraphAttributes,
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphStore
} from '@graphspotlight/core'
import { createPortModel, type PortModel, type ResolvedPort } from './ports.js'

/**
 * Which end of an edge a gesture moves or a request names.
 *
 * @experimental
 */
export type EdgeEnd = 'source' | 'target'

/**
 * One end of a proposed connection.
 *
 * @experimental
 */
export interface ConnectionEndpoint {
  readonly nodeId: GraphId
  /** Omit for nodes without declared ports. */
  readonly portId?: string
}

/**
 * A fully described proposed connection, as passed to app validation.
 *
 * @experimental
 */
export interface ConnectionCandidate<NodeData = unknown, EdgeData = unknown> {
  readonly kind: 'create' | 'reconnect'
  /** The existing edge for reconnects. */
  readonly edge?: GraphEdge<EdgeData>
  /** The moved end for reconnects. */
  readonly end?: EdgeEnd
  readonly directed: boolean
  readonly source: ConnectionEndpoint & {
    readonly node: GraphNode<NodeData>
    readonly port?: ResolvedPort
  }
  readonly target: ConnectionEndpoint & {
    readonly node: GraphNode<NodeData>
    readonly port?: ResolvedPort
  }
}

/** @experimental */
export type ConnectionRejectionReason =
  | 'missing-edge'
  | 'missing-node'
  | 'missing-port'
  | 'port-required'
  | 'direction'
  | 'capacity'
  | 'self-loop'
  | 'duplicate'
  | 'unchanged'
  | 'read-only'
  | 'rejected'
  | 'stale'

/** @experimental */
export type ConnectionValidation<NodeData = unknown, EdgeData = unknown> =
  | {
      readonly ok: true
      readonly candidate: ConnectionCandidate<NodeData, EdgeData>
    }
  | {
      readonly ok: false
      readonly reason: ConnectionRejectionReason
      readonly message: string
    }

/**
 * App-owned synchronous rule; return false or a message to reject.
 *
 * @experimental
 */
export type ConnectionValidator<NodeData = unknown, EdgeData = unknown> = (
  candidate: ConnectionCandidate<NodeData, EdgeData>
) => boolean | string

/**
 * Structural rules shared by validation, gestures and plans.
 *
 * @experimental
 */
export interface ConnectionRules<NodeData = unknown, EdgeData = unknown> {
  readonly ports?: PortModel<NodeData>
  /** Default false. */
  readonly allowSelfLoops?: boolean
  /** Allow a second edge with identical endpoints and ports. Default false. */
  readonly allowDuplicates?: boolean
  /**
   * Nodes that declare ports must be connected through one. Default true;
   * nodes without ports always connect to their body.
   */
  readonly requirePorts?: boolean
  /** Read-only edges cannot be reconnected or deleted. */
  readonly isEdgeEditable?: (edge: GraphEdge<EdgeData>) => boolean
  readonly validate?: ConnectionValidator<NodeData, EdgeData>
}

/** @experimental */
export interface ReconnectRequest {
  readonly edgeId: GraphId
  readonly end: EdgeEnd
  readonly to: ConnectionEndpoint
}

/** @experimental */
export interface CreateEdgeRequest<EdgeData = unknown> {
  readonly source: ConnectionEndpoint
  readonly target: ConnectionEndpoint
  /** Default true. */
  readonly directed?: boolean
  /** Omit to let the store generate one. */
  readonly id?: GraphId
  readonly label?: string
  readonly data?: EdgeData
  readonly attributes?: GraphAttributes
}

/**
 * An atomic, version-bound edit that has passed validation.
 *
 * @experimental
 */
export interface EdgeEditPlan<NodeData = unknown, EdgeData = unknown> {
  readonly kind: 'create' | 'reconnect' | 'delete'
  readonly baseVersion: number
  readonly operations: readonly GraphBatchOperation<NodeData, EdgeData>[]
  readonly candidate?: ConnectionCandidate<NodeData, EdgeData>
  /** Existing edges touched by reconnect/delete. */
  readonly edgeIds: readonly GraphId[]
}

/** @experimental */
export type EdgeEditPlanResult<NodeData = unknown, EdgeData = unknown> =
  | { readonly ok: true; readonly plan: EdgeEditPlan<NodeData, EdgeData> }
  | {
      readonly ok: false
      readonly reason: ConnectionRejectionReason
      readonly message: string
    }

function reject(
  reason: ConnectionRejectionReason,
  message: string
): { ok: false; reason: ConnectionRejectionReason; message: string } {
  return Object.freeze({ ok: false as const, reason, message })
}

export function resolveEndpoint<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  model: PortModel<NodeData>,
  endpoint: ConnectionEndpoint,
  requirePorts: boolean
):
  | { node: GraphNode<NodeData>; port?: ResolvedPort }
  | { ok: false; reason: ConnectionRejectionReason; message: string } {
  const node = store.getNode(endpoint.nodeId)
  if (node === undefined)
    return reject('missing-node', `Node ${String(endpoint.nodeId)} is missing.`)
  if (endpoint.portId === undefined) {
    if (requirePorts && model.getPorts(node).length > 0)
      return reject(
        'port-required',
        `Node ${String(endpoint.nodeId)} must be connected through a port.`
      )
    return { node }
  }
  const port = model.getPort(node, endpoint.portId)
  if (port === undefined)
    return reject(
      'missing-port',
      `Node ${String(endpoint.nodeId)} has no port ${endpoint.portId}.`
    )
  return { node, port }
}

/**
 * Count edge ends attached to a node port, optionally ignoring one edge end.
 *
 * @experimental
 */
export function countPortConnections<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  model: PortModel<NodeData>,
  nodeId: GraphId,
  portId: string,
  ignore?: { readonly edgeKey: string; readonly end: EdgeEnd }
): number {
  const nodeKey = store.getNode(nodeId)?.key
  if (nodeKey === undefined) return 0
  let count = 0
  for (const edge of store.getIncidentEdges(nodeId)) {
    const ports = model.getEdgePorts(edge)
    if (
      edge.sourceKey === nodeKey &&
      ports.source === portId &&
      !(ignore?.edgeKey === edge.key && ignore.end === 'source')
    )
      count += 1
    if (
      edge.targetKey === nodeKey &&
      ports.target === portId &&
      !(ignore?.edgeKey === edge.key && ignore.end === 'target')
    )
      count += 1
  }
  return count
}

/**
 * Validate a proposed connection without mutating anything. Gestures call this
 * for previews; plans call it again immediately before commit.
 *
 * @experimental
 */
export function validateConnection<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  request:
    | ({ readonly kind: 'create' } & CreateEdgeRequest<EdgeData>)
    | ({ readonly kind: 'reconnect' } & ReconnectRequest),
  rules: ConnectionRules<NodeData, EdgeData> = {}
): ConnectionValidation<NodeData, EdgeData> {
  const model = rules.ports ?? createPortModel<NodeData>()
  const requirePorts = rules.requirePorts ?? true
  let edge: GraphEdge<EdgeData> | undefined
  let source: ConnectionEndpoint
  let target: ConnectionEndpoint
  let directed: boolean
  if (request.kind === 'reconnect') {
    edge = store.getEdge(request.edgeId)
    if (edge === undefined)
      return reject(
        'missing-edge',
        `Edge ${String(request.edgeId)} is missing.`
      )
    if (rules.isEdgeEditable && !rules.isEdgeEditable(edge))
      return reject('read-only', `Edge ${String(edge.id)} is read-only.`)
    const current = model.getEdgePorts(edge)
    const fixedSource = {
      nodeId: edge.source,
      ...(current.source === undefined ? {} : { portId: current.source })
    }
    const fixedTarget = {
      nodeId: edge.target,
      ...(current.target === undefined ? {} : { portId: current.target })
    }
    source = request.end === 'source' ? request.to : fixedSource
    target = request.end === 'target' ? request.to : fixedTarget
    directed = edge.directed
    const movedKey = request.end === 'source' ? edge.sourceKey : edge.targetKey
    const moved = request.end === 'source' ? fixedSource : fixedTarget
    if (
      store.getNode(request.to.nodeId)?.key === movedKey &&
      moved.portId === request.to.portId
    )
      return reject('unchanged', 'The edge already ends there.')
  } else {
    source = request.source
    target = request.target
    directed = request.directed ?? true
  }
  const resolvedSource = resolveEndpoint(store, model, source, requirePorts)
  if ('ok' in resolvedSource) return resolvedSource
  const resolvedTarget = resolveEndpoint(store, model, target, requirePorts)
  if ('ok' in resolvedTarget) return resolvedTarget
  const selfLoop = resolvedSource.node.key === resolvedTarget.node.key
  if (!rules.allowSelfLoops && selfLoop)
    return reject('self-loop', 'Self-loops are not allowed.')
  if (directed) {
    if (resolvedSource.port?.direction === 'in')
      return reject(
        'direction',
        `Port ${resolvedSource.port.id} only accepts incoming edges.`
      )
    if (resolvedTarget.port?.direction === 'out')
      return reject(
        'direction',
        `Port ${resolvedTarget.port.id} only accepts outgoing edges.`
      )
  }
  const ignore =
    edge && request.kind === 'reconnect'
      ? { edgeKey: edge.key, end: request.end }
      : undefined
  for (const [end, endpoint, resolved] of [
    ['source', source, resolvedSource],
    ['target', target, resolvedTarget]
  ] as const) {
    const port = resolved.port
    if (port === undefined || port.maxConnections === Infinity) continue
    // A reconnect only adds load at the moved end.
    if (request.kind === 'reconnect' && request.end !== end) continue
    let used = countPortConnections(
      store,
      model,
      endpoint.nodeId,
      port.id,
      ignore
    )
    // A self-loop through one port uses it twice.
    if (
      request.kind === 'create' &&
      end === 'target' &&
      selfLoop &&
      source.portId === target.portId
    )
      used += 1
    if (used >= port.maxConnections)
      return reject(
        'capacity',
        `Port ${port.id} accepts at most ${String(port.maxConnections)} connections.`
      )
  }
  if (!rules.allowDuplicates) {
    const duplicate = store
      .getEdgesBetween(source.nodeId, target.nodeId, { directed })
      .some((other) => {
        if (edge !== undefined && other.key === edge.key) return false
        const ports = model.getEdgePorts(other)
        const sameDirection = other.sourceKey === resolvedSource.node.key
        return sameDirection
          ? ports.source === source.portId && ports.target === target.portId
          : ports.source === target.portId && ports.target === source.portId
      })
    if (duplicate)
      return reject('duplicate', 'An identical connection already exists.')
  }
  const candidate: ConnectionCandidate<NodeData, EdgeData> = Object.freeze({
    kind: request.kind,
    ...(edge ? { edge } : {}),
    ...(request.kind === 'reconnect' ? { end: request.end } : {}),
    directed,
    source: Object.freeze({ ...source, ...resolvedSource }),
    target: Object.freeze({ ...target, ...resolvedTarget })
  })
  if (rules.validate) {
    const verdict = rules.validate(candidate)
    if (verdict !== true)
      return reject(
        'rejected',
        typeof verdict === 'string' && verdict !== ''
          ? verdict
          : 'The application rejected this connection.'
      )
  }
  return Object.freeze({ ok: true as const, candidate })
}

export function withPorts(
  attributes: Readonly<GraphAttributes>,
  model: PortModel,
  source: string | undefined,
  target: string | undefined
): GraphAttributes {
  const next: GraphAttributes = { ...attributes }
  delete next[model.sourceAttribute]
  delete next[model.targetAttribute]
  if (source !== undefined) next[model.sourceAttribute] = source
  if (target !== undefined) next[model.targetAttribute] = target
  return next
}

/**
 * Validate and plan moving one end of an edge to another node or port.
 *
 * @experimental
 */
export function planReconnect<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  request: ReconnectRequest,
  rules: ConnectionRules<NodeData, EdgeData> = {}
): EdgeEditPlanResult<NodeData, EdgeData> {
  const model = rules.ports ?? createPortModel<NodeData>()
  const validation = validateConnection(
    store,
    { kind: 'reconnect', ...request },
    { ...rules, ports: model }
  )
  if (!validation.ok) return validation
  const { candidate } = validation
  const edge = candidate.edge!
  const operations: GraphBatchOperation<NodeData, EdgeData>[] = []
  if (
    candidate.source.node.key !== edge.sourceKey ||
    candidate.target.node.key !== edge.targetKey
  )
    operations.push({
      type: 'update-edge-endpoints',
      id: edge.id,
      source: candidate.source.nodeId,
      target: candidate.target.nodeId
    })
  const current = model.getEdgePorts(edge)
  if (
    current.source !== candidate.source.portId ||
    current.target !== candidate.target.portId
  )
    operations.push({
      type: 'update-edge-attributes',
      id: edge.id,
      mode: 'replace',
      attributes: withPorts(
        edge.attributes,
        model,
        candidate.source.portId,
        candidate.target.portId
      )
    })
  return {
    ok: true,
    plan: Object.freeze({
      kind: 'reconnect',
      baseVersion: store.getVersion(),
      operations: Object.freeze(operations),
      candidate,
      edgeIds: Object.freeze([edge.id])
    })
  }
}

/**
 * Validate and plan a new edge between two nodes or ports.
 *
 * @experimental
 */
export function planCreateEdge<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  request: CreateEdgeRequest<EdgeData>,
  rules: ConnectionRules<NodeData, EdgeData> = {}
): EdgeEditPlanResult<NodeData, EdgeData> {
  const model = rules.ports ?? createPortModel<NodeData>()
  if (request.id !== undefined && store.getEdge(request.id) !== undefined)
    return reject('duplicate', `Edge ${String(request.id)} already exists.`)
  const validation = validateConnection(
    store,
    { kind: 'create', ...request },
    { ...rules, ports: model }
  )
  if (!validation.ok) return validation
  const { candidate } = validation
  const attributes = withPorts(
    request.attributes ?? {},
    model,
    candidate.source.portId,
    candidate.target.portId
  )
  return {
    ok: true,
    plan: Object.freeze({
      kind: 'create',
      baseVersion: store.getVersion(),
      operations: Object.freeze([
        {
          type: 'add-edge',
          edge: {
            ...(request.id === undefined ? {} : { id: request.id }),
            source: candidate.source.nodeId,
            target: candidate.target.nodeId,
            directed: candidate.directed,
            ...(request.label === undefined ? {} : { label: request.label }),
            ...(request.data === undefined ? {} : { data: request.data }),
            attributes
          }
        } as GraphBatchOperation<NodeData, EdgeData>
      ]),
      candidate,
      edgeIds: Object.freeze([])
    })
  }
}

/**
 * Validate and plan removing edges; all must exist and be editable.
 *
 * @experimental
 */
export function planDeleteEdges<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  edgeIds: readonly GraphId[],
  rules: Pick<ConnectionRules<NodeData, EdgeData>, 'isEdgeEditable'> = {}
): EdgeEditPlanResult<NodeData, EdgeData> {
  const unique = [...new Set(edgeIds)]
  for (const id of unique) {
    const edge = store.getEdge(id)
    if (edge === undefined)
      return reject('missing-edge', `Edge ${String(id)} is missing.`)
    if (rules.isEdgeEditable && !rules.isEdgeEditable(edge))
      return reject('read-only', `Edge ${String(id)} is read-only.`)
  }
  if (unique.length === 0) return reject('unchanged', 'No edges to delete.')
  return {
    ok: true,
    plan: Object.freeze({
      kind: 'delete',
      baseVersion: store.getVersion(),
      operations: Object.freeze(
        unique.map((id): GraphBatchOperation<NodeData, EdgeData> => ({
          type: 'remove-edge',
          id
        }))
      ),
      edgeIds: Object.freeze(unique)
    })
  }
}

/** @experimental */
export type EdgeEditCommitResult =
  | { readonly ok: true; readonly result: GraphBatchMutationResult }
  | {
      readonly ok: false
      readonly reason: 'stale'
      readonly message: string
    }

/**
 * Commit a plan as one atomic store batch. A plan made against an older
 * graph version is refused instead of applied to changed data.
 *
 * @experimental
 */
export function commitEdgeEdit<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  plan: EdgeEditPlan<NodeData, EdgeData>,
  options: { readonly batchId?: string } = {}
): EdgeEditCommitResult {
  if (store.getVersion() !== plan.baseVersion)
    return reject(
      'stale',
      'The graph changed after this edit was planned.'
    ) as EdgeEditCommitResult
  const result = store.applyBatch(plan.operations, {
    id: options.batchId ?? `graphora-editing:${plan.kind}`
  })
  return { ok: true, result }
}
