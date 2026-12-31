import {
  createGraphStore,
  GraphError,
  type GraphAttributes,
  type GraphAttributeValue,
  type GraphBatchOperation,
  type GraphId,
  type GraphStore,
  type RawEdge,
  type RawNode
} from '@graphspotlight/core'
import {
  countPortConnections,
  resolveEndpoint,
  withPorts,
  type ConnectionRules
} from './connections.js'
import type { EditHistoryEntry } from './history.js'
import { createPortModel } from './ports.js'

/**
 * Insert a new node between the existing source and target of one edge.
 *
 * @experimental
 */
export interface EdgeSplitRequest<N = unknown, E = unknown> {
  readonly edgeId: GraphId
  readonly node: RawNode<N>
  /** Port on the new node where the upstream segment ends. */
  readonly inputPortId?: string
  /** Port on the new node where the downstream segment starts. */
  readonly outputPortId?: string
  /** Metadata and explicit new ID for the source-to-new-node edge. */
  readonly upstream: Pick<RawEdge<E>, 'label' | 'data' | 'attributes'> & {
    readonly id: GraphId
  }
  /** Metadata and explicit new ID for the new-node-to-target edge. */
  readonly downstream: Pick<RawEdge<E>, 'label' | 'data' | 'attributes'> & {
    readonly id: GraphId
  }
}

/**
 * A reviewable proposal for one edge split, tied to the source store and version.
 *
 * @experimental
 */
export interface EdgeSplitPlan<N = unknown, E = unknown> {
  readonly baseVersion: number
  readonly operations: readonly GraphBatchOperation<N, E>[]
}

/** @experimental */
export interface EdgeSplitFailure {
  readonly ok: false
  readonly reason:
    | 'invalid-input'
    | 'missing-edge'
    | 'read-only'
    | 'duplicate'
    | 'missing-port'
    | 'port-required'
    | 'direction'
    | 'capacity'
    | 'stale'
    | 'busy'
  readonly message: string
}

const fail = (
  reason: EdgeSplitFailure['reason'],
  message: string
): EdgeSplitFailure => ({ ok: false, reason, message })

const validated = new WeakMap<
  EdgeSplitPlan,
  { store: object; entry: EditHistoryEntry }
>()

export function currentSplitEntry<N, E>(
  store: GraphStore<N, E>,
  plan: EdgeSplitPlan<N, E>
): EditHistoryEntry | undefined {
  const proof = validated.get(plan)
  return proof?.store === store && store.getVersion() === plan.baseVersion
    ? proof.entry
    : undefined
}

const validId = (id: unknown): id is GraphId =>
  typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))

// Values have already passed core's plain-attribute validation. Copy containers
// so editing a request or inspecting a proposal cannot change the accepted edit.
function copyValue(value: GraphAttributeValue): GraphAttributeValue {
  if (Array.isArray(value)) return Object.freeze(value.map(copyValue))
  if (value !== null && typeof value === 'object')
    return copyAttributes(value as Readonly<GraphAttributes>)
  return value
}

function copyAttributes(
  attributes: Readonly<GraphAttributes>
): GraphAttributes {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(attributes).map(([key, value]) => [key, copyValue(value)])
    )
  )
}

/**
 * Validate a split without writing to the source store. Review the operations
 * and call `history.commitEdgeSplit(plan)` only if the host accepts them.
 * Port attributes are set from the endpoints. Other metadata is supplied per
 * segment. Opaque `data` values remain app-owned references.
 *
 * @experimental
 */
export function planEdgeSplit<N, E>(
  store: GraphStore<N, E>,
  request: EdgeSplitRequest<N, E>,
  rules: Pick<
    ConnectionRules<N, E>,
    'ports' | 'requirePorts' | 'isEdgeEditable'
  > = {}
):
  { readonly ok: true; readonly plan: EdgeSplitPlan<N, E> } | EdgeSplitFailure {
  const baseVersion = store.getVersion()
  const { edgeId, node, upstream, downstream, inputPortId, outputPortId } =
    request
  if (![edgeId, node?.id, upstream?.id, downstream?.id].every(validId))
    return fail('invalid-input', 'The split requires explicit, valid IDs.')
  const original = store.getEdge(edgeId)
  if (!original)
    return fail('missing-edge', `Edge ${String(edgeId)} is missing.`)
  if (rules.isEdgeEditable && !rules.isEdgeEditable(original))
    return fail('read-only', `Edge ${String(original.id)} is read-only.`)
  if (store.getNode(node.id))
    return fail('duplicate', `Node ${String(node.id)} already exists.`)
  if (String(upstream.id) === String(downstream.id))
    return fail('duplicate', 'The two new edge IDs must differ.')
  for (const { id } of [upstream, downstream]) {
    if (store.getEdge(id))
      return fail('duplicate', `Edge ${String(id)} already exists.`)
  }

  const model = rules.ports ?? createPortModel<N>()
  const outer = model.getEdgePorts(original)
  const sourceSegment = {
    ...upstream,
    source: original.source,
    target: node.id,
    directed: original.directed,
    attributes: withPorts(
      upstream.attributes ?? {},
      model,
      outer.source,
      inputPortId
    )
  }
  const targetSegment = {
    ...downstream,
    source: node.id,
    target: original.target,
    directed: original.directed,
    attributes: withPorts(
      downstream.attributes ?? {},
      model,
      outputPortId,
      outer.target
    )
  }

  // Normalize just the proposed records through core, using placeholders for
  // the two existing endpoints. The rest of the source graph stays untouched.
  let draft: GraphStore<N, E>
  try {
    draft = createGraphStore({
      nodes: [
        node,
        { id: original.source },
        ...(original.sourceKey === original.targetKey
          ? []
          : [{ id: original.target }])
      ],
      edges: [sourceSegment, targetSegment]
    })
  } catch (error) {
    if (error instanceof GraphError) return fail('invalid-input', error.message)
    throw error
  }

  const inserted = draft.getNode(node.id)!
  const insertedAttributes = copyAttributes(inserted.attributes)
  const newNode = Object.freeze({
    id: inserted.id,
    label: inserted.label,
    data: inserted.data,
    ...(inserted.position ? { position: inserted.position } : {}),
    attributes: insertedAttributes
  })
  const newEdges = [sourceSegment, targetSegment].map((edge) =>
    Object.freeze({ ...edge, attributes: copyAttributes(edge.attributes) })
  )

  const requirePorts = rules.requirePorts ?? true
  for (const [graph, id, portId, end] of [
    [store, original.source, outer.source, 'source'],
    [draft, inserted.id, inputPortId, 'target'],
    [draft, inserted.id, outputPortId, 'source'],
    [store, original.target, outer.target, 'target']
  ] as const) {
    const resolved = resolveEndpoint(
      graph,
      model,
      { nodeId: id, portId },
      requirePorts
    )
    if ('ok' in resolved) {
      if (
        resolved.reason === 'missing-port' ||
        resolved.reason === 'port-required'
      )
        return fail(resolved.reason, resolved.message)
      return fail('invalid-input', resolved.message)
    }
    const { port } = resolved
    if (!port) continue
    if (
      original.directed &&
      port.direction === (end === 'source' ? 'in' : 'out')
    )
      return fail('direction', `Port ${port.id} cannot serve as a ${end} here.`)
    // Outer ports keep their current load. On the new node, count both
    // segments together, even when they use the same port.
    if (
      port.maxConnections !== Infinity &&
      countPortConnections(graph, model, id, port.id) > port.maxConnections
    )
      return fail(
        'capacity',
        `Port ${port.id} accepts at most ${port.maxConnections} connections.`
      )
  }

  if (store.getVersion() !== baseVersion)
    return fail('stale', 'The graph changed while planning this split.')

  const operations: readonly GraphBatchOperation<N, E>[] = Object.freeze([
    Object.freeze({ type: 'remove-edge', id: original.id }),
    Object.freeze({ type: 'add-node', node: newNode }),
    ...newEdges.map((edge) =>
      Object.freeze({ type: 'add-edge' as const, edge })
    )
  ])
  const plan: EdgeSplitPlan<N, E> = Object.freeze({ baseVersion, operations })
  validated.set(plan, {
    store,
    entry: {
      label: 'Split connection',
      nodes: [
        {
          id: inserted.id,
          before: undefined,
          after: { ...inserted, attributes: insertedAttributes }
        }
      ],
      edges: [
        { id: original.id, before: original, after: undefined },
        ...newEdges.map((edge) => ({
          id: edge.id,
          before: undefined,
          after: { ...draft.getEdge(edge.id)!, attributes: edge.attributes }
        }))
      ]
    }
  })
  return { ok: true, plan }
}
