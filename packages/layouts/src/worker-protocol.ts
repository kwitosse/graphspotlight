import { GRAPHORA_EDGE_GROUPS_ATTRIBUTE } from '@graphspotlight/core'
import type {
  EdgeGroups,
  GraphAttributes,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  InternalGraphId,
  Point
} from '@graphspotlight/core'
import { createLayoutAbortError } from './abort-error.js'
import { validatedGeometryForCopy } from './geometry.js'
import type {
  LayoutGeometrySnapshot,
  LayoutClosedGroup,
  LayoutGroup,
  LayoutLabelGeometry,
  LayoutNodePosition,
  LayoutInput,
  LayoutOutputRequest,
  LayoutPadding,
  LayoutResult,
  LayoutRunContext,
  LayoutSize,
  LayoutViewIdentity
} from './types.js'

/** Version tag carried by every message of the generic layout Worker protocol. */
export const LAYOUT_WORKER_PROTOCOL = 'graphora-layout-worker/1'

/** A scalar the main thread may hand to a Worker. Numbers must be finite. */
export type LayoutWorkerScalar = string | number | boolean | null

/** Plain, structured-clone-safe data: no functions, class instances or DOM. */
export type LayoutWorkerPlainValue =
  | LayoutWorkerScalar
  | readonly LayoutWorkerPlainValue[]
  | { readonly [key: string]: LayoutWorkerPlainValue }

export type LayoutWorkerFields = Readonly<Record<string, LayoutWorkerScalar>>

export interface LayoutWorkerNodeDto {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly position: Point | null
  readonly needsLayout: boolean
  /** Scalars compiled on the main thread by the application's `nodeFields`. */
  readonly fields?: LayoutWorkerFields
}

export interface LayoutWorkerEdgeDto {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly source: GraphId
  readonly target: GraphId
  readonly sourceKey: InternalGraphId
  readonly targetKey: InternalGraphId
  readonly directed: boolean
  readonly fields?: LayoutWorkerFields
  /** The groups at whose boxes the edge starts or ends. */
  readonly groups?: EdgeGroups
}

/** Source identity, finite coordinates and topology only; never `data`. */
export interface LayoutWorkerSnapshotDto {
  readonly version: number
  readonly view?: LayoutViewIdentity
  readonly nodes: readonly LayoutWorkerNodeDto[]
  readonly edges: readonly LayoutWorkerEdgeDto[]
}

/** Everything a Worker receives for one run. The AbortSignal is never sent. */
export interface LayoutWorkerInput {
  readonly snapshot: LayoutWorkerSnapshotDto
  readonly geometry?: LayoutGeometrySnapshot
  /** The open groups. Pass them on in the context of a layout. */
  readonly groups?: readonly LayoutGroup[]
  /** The picture before. Pass it on in the context of a layout. */
  readonly previousPositions?: readonly LayoutNodePosition[]
  /** The closed groups. Pass them on as well. */
  readonly closedGroups?: readonly LayoutClosedGroup[]
  /** The sizes of the labels. Pass them on as well. */
  readonly labelSizes?: readonly LayoutLabelGeometry[]
  /** The pinned nodes. Pass them on as well. */
  readonly fixedNodes?: readonly LayoutNodePosition[]
  readonly output?: LayoutOutputRequest
  readonly options?: LayoutWorkerPlainValue
}

export interface LayoutWorkerRunMessage {
  readonly protocol: typeof LAYOUT_WORKER_PROTOCOL
  readonly type: 'run'
  readonly runId: number
  readonly layoutName: string
  readonly input: LayoutWorkerInput
}

export interface LayoutWorkerCancelMessage {
  readonly protocol: typeof LAYOUT_WORKER_PROTOCOL
  readonly type: 'cancel'
  readonly runId: number
}

export type LayoutWorkerRequestMessage =
  LayoutWorkerRunMessage | LayoutWorkerCancelMessage

export type LayoutWorkerResponseMessage =
  | {
      readonly protocol: typeof LAYOUT_WORKER_PROTOCOL
      readonly type: 'result'
      readonly runId: number
      readonly result: LayoutResult
    }
  | {
      readonly protocol: typeof LAYOUT_WORKER_PROTOCOL
      readonly type: 'error'
      readonly runId: number
      readonly message: string
    }
  | {
      /** The handler observed the Worker-local cancellation signal. */
      readonly protocol: typeof LAYOUT_WORKER_PROTOCOL
      readonly type: 'cancelled'
      readonly runId: number
    }

export interface LayoutWorkerInputOptions<N = unknown, E = unknown> {
  /** Runs on the calling thread; only the returned scalars cross the boundary. */
  readonly nodeFields?: (node: GraphNode<N>) => LayoutWorkerFields
  readonly edgeFields?: (edge: GraphEdge<E>) => LayoutWorkerFields
  readonly options?: LayoutWorkerPlainValue
}

/**
 * Compile a layout snapshot and context into the plain Worker DTO.
 *
 * Application `data`, attributes, accessor functions and the AbortSignal are
 * not copied. Accessors execute synchronously on the caller thread, so they
 * cannot be interrupted by an AbortSignal; `isCurrent` is checked between items.
 */
export function createLayoutWorkerInput<N = unknown, E = unknown>(
  snapshot: LayoutInput<N, E>,
  context: LayoutRunContext | undefined,
  options: LayoutWorkerInputOptions<N, E> = {},
  isCurrent: () => boolean = () => true
): LayoutWorkerInput {
  const assertCurrent = (): void => {
    if (!isCurrent())
      throw createLayoutAbortError(
        'Layout Worker input was cancelled while compiling.',
        'cancelled'
      )
  }
  if (!Number.isFinite(snapshot.version))
    throw new TypeError('Layout Worker snapshot version must be finite.')
  const nodes = snapshot.nodes.map((node, index) => {
    if (index % 256 === 0) assertCurrent()
    const fields =
      options.nodeFields === undefined
        ? undefined
        : compileFields(options.nodeFields(node), `node ${node.key}`)
    return {
      id: graphId(node.id, 'node id'),
      key: node.key,
      position:
        node.position === null
          ? null
          : finitePoint(node.position, `node ${node.key} position`),
      needsLayout: node.needsLayout === true,
      ...(fields === undefined ? {} : { fields })
    }
  })
  const edges = snapshot.edges.map((edge, index) => {
    if (index % 256 === 0) assertCurrent()
    const fields =
      options.edgeFields === undefined
        ? undefined
        : compileFields(options.edgeFields(edge), `edge ${edge.key}`)
    return {
      id: graphId(edge.id, 'edge id'),
      key: edge.key,
      source: graphId(edge.source, 'edge source'),
      target: graphId(edge.target, 'edge target'),
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      directed: edge.directed !== false,
      ...plainEdgeGroups(edge),
      ...(fields === undefined ? {} : { fields })
    }
  })
  assertCurrent()
  const view = snapshot.view
  const input: LayoutWorkerInput = {
    snapshot: {
      version: snapshot.version,
      ...(view === undefined
        ? {}
        : { view: { id: String(view.id), version: Number(view.version) } }),
      nodes,
      edges
    },
    ...(context?.geometry === undefined
      ? {}
      : { geometry: plainGeometry(context.geometry) }),
    ...(context?.groups === undefined
      ? {}
      : {
          groups: context.groups.map(({ id, parentId, nodeKeys, padding }) => ({
            id,
            ...(parentId === undefined ? {} : { parentId }),
            nodeKeys: [...nodeKeys],
            padding: { ...padding }
          }))
        }),
    ...(context?.previousPositions === undefined
      ? {}
      : {
          previousPositions: context.previousPositions.map(plainPosition)
        }),
    ...(context?.fixedNodes === undefined
      ? {}
      : { fixedNodes: context.fixedNodes.map(plainPosition) }),
    ...(context?.labelSizes === undefined
      ? {}
      : { labelSizes: context.labelSizes.map(plainLabel) }),
    ...(context?.closedGroups === undefined
      ? {}
      : {
          closedGroups: context.closedGroups.map(
            ({ id, parentId, label, nodeKey, memberKeys }) => ({
              id,
              ...(parentId === undefined ? {} : { parentId }),
              label,
              nodeKey,
              memberKeys: [...memberKeys]
            })
          )
        }),
    ...(context?.output === undefined
      ? {}
      : {
          output: {
            ...(context.output.edgeRoutes === undefined
              ? {}
              : { edgeRoutes: context.output.edgeRoutes }),
            ...(context.output.labelPlacements === undefined
              ? {}
              : { labelPlacements: context.output.labelPlacements })
          }
        }),
    ...(options.options === undefined
      ? {}
      : { options: plainValue(options.options, 'options') })
  }
  return input
}

/**
 * Rebuild a `LayoutInput` inside the Worker so existing `GraphLayout`
 * implementations can run unchanged. Compiled `fields` become `attributes`;
 * `data` is always absent.
 */
export function createLayoutInputFromWorkerDto(
  dto: LayoutWorkerSnapshotDto
): LayoutInput {
  const nodes: GraphNode[] = dto.nodes.map((node, index) => ({
    id: node.id,
    key: node.key,
    attributes: (node.fields ?? {}) as GraphAttributes,
    position: node.position === null ? null : { ...node.position },
    needsLayout: node.needsLayout,
    index
  }))
  const edges: GraphEdge[] = dto.edges.map((edge, index) => ({
    id: edge.id,
    key: edge.key,
    source: edge.source,
    target: edge.target,
    sourceKey: edge.sourceKey,
    targetKey: edge.targetKey,
    directed: edge.directed,
    attributes: {
      ...edge.fields,
      ...(edge.groups && { [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: edge.groups })
    } as GraphAttributes,
    generatedId: false,
    index
  }))
  const snapshot: GraphSnapshot & { view?: LayoutViewIdentity } = {
    version: dto.version,
    nodes,
    edges,
    bounds: null,
    ...(dto.view === undefined ? {} : { view: dto.view })
  }
  return snapshot
}

/** Minimal Worker global surface used by `serveLayoutWorker`. */
export interface LayoutWorkerScope {
  postMessage(message: unknown): void
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<unknown>) => void
  ): void
  removeEventListener?(
    type: 'message',
    listener: (event: MessageEvent<unknown>) => void
  ): void
}

export interface LayoutWorkerRunControl {
  readonly runId: number
  readonly layoutName: string
  /**
   * Worker-local signal aborted by a `cancel` message. It can only be observed
   * when the handler yields to the Worker event loop; synchronous code runs to
   * completion unless the owning transport terminates the Worker.
   */
  readonly signal: AbortSignal
}

export type LayoutWorkerHandler = (
  input: LayoutWorkerInput,
  control: LayoutWorkerRunControl
) => LayoutResult | Promise<LayoutResult>

/**
 * Serve the generic layout protocol from inside a module Worker.
 * Returns a function that stops listening and aborts runs in progress.
 */
export function serveLayoutWorker(
  scope: LayoutWorkerScope,
  handler: LayoutWorkerHandler
): () => void {
  if (typeof handler !== 'function')
    throw new TypeError('Layout Worker handler must be a function.')
  const runs = new Map<number, AbortController>()
  const post = (message: LayoutWorkerResponseMessage): void => {
    scope.postMessage(message)
  }
  const listener = (event: MessageEvent<unknown>): void => {
    const message = event.data
    if (!isLayoutWorkerRequest(message)) return
    if (message.type === 'cancel') {
      runs.get(message.runId)?.abort()
      return
    }
    const controller = new AbortController()
    runs.set(message.runId, controller)
    void (async () => {
      try {
        const result = await handler(message.input, {
          runId: message.runId,
          layoutName: message.layoutName,
          signal: controller.signal
        })
        if (controller.signal.aborted) {
          post({
            protocol: LAYOUT_WORKER_PROTOCOL,
            type: 'cancelled',
            runId: message.runId
          })
          return
        }
        try {
          post({
            protocol: LAYOUT_WORKER_PROTOCOL,
            type: 'result',
            runId: message.runId,
            result
          })
        } catch (error) {
          post({
            protocol: LAYOUT_WORKER_PROTOCOL,
            type: 'error',
            runId: message.runId,
            message: `Layout Worker result could not be cloned: ${errorMessage(error)}`
          })
        }
      } catch (error) {
        post(
          controller.signal.aborted
            ? {
                protocol: LAYOUT_WORKER_PROTOCOL,
                type: 'cancelled',
                runId: message.runId
              }
            : {
                protocol: LAYOUT_WORKER_PROTOCOL,
                type: 'error',
                runId: message.runId,
                message: errorMessage(error)
              }
        )
      } finally {
        if (runs.get(message.runId) === controller) runs.delete(message.runId)
      }
    })()
  }
  scope.addEventListener('message', listener)
  return () => {
    scope.removeEventListener?.('message', listener)
    for (const controller of runs.values()) controller.abort()
    runs.clear()
  }
}

export function isLayoutWorkerResponse(
  value: unknown
): value is LayoutWorkerResponseMessage {
  if (!isRecord(value) || value.protocol !== LAYOUT_WORKER_PROTOCOL)
    return false
  if (!Number.isSafeInteger(value.runId)) return false
  return value.type === 'result'
    ? 'result' in value
    : value.type === 'error'
      ? typeof value.message === 'string'
      : value.type === 'cancelled'
}

function isLayoutWorkerRequest(
  value: unknown
): value is LayoutWorkerRequestMessage {
  if (!isRecord(value) || value.protocol !== LAYOUT_WORKER_PROTOCOL)
    return false
  if (!Number.isSafeInteger(value.runId)) return false
  return (
    value.type === 'cancel' ||
    (value.type === 'run' &&
      typeof value.layoutName === 'string' &&
      isRecord(value.input))
  )
}

function compileFields(value: unknown, owner: string): LayoutWorkerFields {
  if (!isPlainObject(value))
    throw new TypeError(`Layout Worker fields for ${owner} must be an object.`)
  const fields: Record<string, LayoutWorkerScalar> = {}
  for (const [name, field] of Object.entries(value)) {
    if (
      field === null ||
      typeof field === 'string' ||
      typeof field === 'boolean' ||
      (typeof field === 'number' && Number.isFinite(field))
    )
      fields[name] = field
    else
      throw new TypeError(
        `Layout Worker field ${JSON.stringify(name)} for ${owner} must be a finite number, string, boolean or null.`
      )
  }
  return fields
}

function plainValue(
  value: unknown,
  path: string,
  seen = new Set<object>()
): LayoutWorkerPlainValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return value
  if (typeof value === 'object') {
    if (seen.has(value))
      throw new TypeError(`Layout Worker ${path} must not be cyclic.`)
    seen.add(value)
    try {
      if (Array.isArray(value))
        return value.map((item, index) =>
          plainValue(item, `${path}[${index}]`, seen)
        )
      if (isPlainObject(value)) {
        const copy: Record<string, LayoutWorkerPlainValue> = {}
        for (const [key, item] of Object.entries(value))
          if (item !== undefined)
            copy[key] = plainValue(item, `${path}.${key}`, seen)
        return copy
      }
    } finally {
      seen.delete(value)
    }
  }
  throw new TypeError(
    `Layout Worker ${path} must contain only plain data and finite numbers.`
  )
}

function plainSize({ width, height }: LayoutSize): LayoutSize {
  return { width, height }
}

function plainPadding(padding: LayoutPadding): LayoutPadding {
  const { top, right, bottom, left } = padding
  return { top, right, bottom, left }
}

function plainLabel(label: LayoutLabelGeometry): LayoutLabelGeometry {
  return {
    id: label.id,
    ownerType: label.ownerType,
    ownerId: label.ownerId,
    ownerKey: label.ownerKey,
    size: plainSize(label.size),
    padding: plainPadding(label.padding)
  }
}

function plainPosition({
  id,
  key,
  position: { x, y }
}: LayoutNodePosition): LayoutNodePosition {
  return { id, key, position: { x, y } }
}

function plainEdgeGroups({ attributes }: Pick<GraphEdge, 'attributes'>): {
  groups?: EdgeGroups
} {
  const named = attributes?.[GRAPHORA_EDGE_GROUPS_ATTRIBUTE] as
    EdgeGroups | undefined
  if (typeof named !== 'object' || named === null) return {}
  const { source, target } = named
  return {
    groups: {
      ...(typeof source === 'string' && { source }),
      ...(typeof target === 'string' && { target })
    }
  }
}

function plainGeometry(
  geometry: LayoutGeometrySnapshot
): LayoutGeometrySnapshot {
  const frozen = validatedGeometryForCopy(geometry)
  const provenance = frozen.provenance
  return {
    units: 'world',
    provenance: {
      graphVersion: provenance.graphVersion,
      ...(provenance.view === undefined
        ? {}
        : {
            view: { id: provenance.view.id, version: provenance.view.version }
          }),
      styleRevision: provenance.styleRevision,
      metricsRevision: provenance.metricsRevision
    },
    nodes: frozen.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      size: plainSize(node.size),
      padding: plainPadding(node.padding)
    })),
    labels: frozen.labels.map(plainLabel)
  }
}

function finitePoint(point: Point, field: string): Point {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
    throw new TypeError(`Layout Worker ${field} must be finite.`)
  return { x: point.x, y: point.y }
}

function graphId(value: GraphId, field: string): GraphId {
  if (
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return value
  throw new TypeError(
    `Layout Worker ${field} must be a string or finite number.`
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value) as unknown
  return prototype === Object.prototype || prototype === null
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
