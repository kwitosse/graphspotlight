import {
  validateRawGraph,
  type RawGraph,
  type GraphId
} from '@graphspotlight/core'
import {
  graphologyToRawGraph,
  type GraphologyLike,
  type GraphologyAdapterOptions,
  type GraphologyAttributes
} from './from-graphology.js'
import {
  JsonWork,
  GraphologySnapshotError,
  snapshotLimits,
  plainOptions,
  snapshotKey,
  type GraphologySnapshotLimits
} from './snapshot-json.js'

export interface ObservableGraphologyLike extends GraphologyLike {
  readonly order: number
  readonly size: number
  readonly type: string
  readonly multi: boolean
  readonly allowSelfLoops: boolean
  on(event: string, listener: () => void): unknown
  removeListener(event: string, listener: () => void): unknown
  getAttributes?(): GraphologyAttributes
}
export type GraphologySnapshotMapping<
  N = unknown,
  E = unknown
> = GraphologyAdapterOptions<GraphologyAttributes, GraphologyAttributes, N, E>
export interface GraphologyCaptureOptions<N = unknown, E = unknown> {
  readonly mapping?: GraphologySnapshotMapping<N, E>
  readonly limits?: GraphologySnapshotLimits
}
export interface GraphologySnapshotReport {
  readonly nodes: number
  readonly edges: number
  readonly graphAttributeKeysExcluded: number
}
export interface GraphologySnapshotCapture<N = unknown, E = unknown> {
  readonly graph: RawGraph<N, E>
  readonly report: GraphologySnapshotReport
}
const events = [
  'nodeAdded',
  'nodeDropped',
  'edgeAdded',
  'edgeDropped',
  'cleared',
  'edgesCleared',
  'attributesUpdated',
  'nodeAttributesUpdated',
  'edgeAttributesUpdated',
  'eachNodeAttributesUpdated',
  'eachEdgeAttributesUpdated'
] as const
const mappingKeys = [
  'mapNodeData',
  'mapEdgeData',
  'getNodeLabel',
  'getEdgeLabel',
  'getNodePosition',
  'mapNodeAttributes',
  'mapEdgeAttributes'
] as const
export class GraphologyScopeCleanupError extends AggregateError {}
export function captureOptions<N, E>(
  options: GraphologyCaptureOptions<N, E> = {}
) {
  plainOptions(options, ['mapping', 'limits'])
  const mapping = options.mapping ?? {}
  plainOptions(mapping, mappingKeys)
  for (const value of Object.values(mapping))
    if (value !== undefined && typeof value !== 'function')
      throw new GraphologySnapshotError(
        'mapping',
        'Mapping values must be functions.'
      )
  return {
    mapping: Object.freeze({ ...mapping }),
    limits: snapshotLimits(options.limits)
  }
}
function header(source: ObservableGraphologyLike, work: JsonWork) {
  const value = {
    order: source.order,
    size: source.size,
    type: source.type,
    multi: source.multi,
    allowSelfLoops: source.allowSelfLoops
  }
  if (
    !Number.isSafeInteger(value.order) ||
    value.order < 0 ||
    value.order > work.limits.maxNodes ||
    !Number.isSafeInteger(value.size) ||
    value.size < 0 ||
    value.size > work.limits.maxEdges
  )
    throw new GraphologySnapshotError(
      'graph-budget',
      'Graphology node/edge count is invalid or over budget.'
    )
  if (
    !['mixed', 'directed', 'undirected'].includes(value.type) ||
    typeof value.multi !== 'boolean' ||
    typeof value.allowSelfLoops !== 'boolean'
  )
    throw new GraphologySnapshotError('source', 'Invalid Graphology options.')
  return value
}
export function openGraphologyScope(
  source: ObservableGraphologyLike,
  work: JsonWork
) {
  if (
    !source ||
    typeof source.forEachNode !== 'function' ||
    typeof source.forEachEdge !== 'function' ||
    typeof source.on !== 'function' ||
    typeof source.removeListener !== 'function'
  )
    throw new GraphologySnapshotError(
      'source',
      'Safe capture requires observable Graphology iteration.'
    )
  let active = true,
    changed = false
  const cleanups: (() => void)[] = [],
    listener = () => {
      if (active) changed = true
    }
  const close = () => {
    active = false
    const errors: unknown[] = []
    for (const cleanup of cleanups.splice(0).reverse())
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new GraphologyScopeCleanupError(
        errors,
        'Graphology capture cleanup failed.'
      )
  }
  let initial: ReturnType<typeof header>
  try {
    for (const event of events) {
      cleanups.push(() => source.removeListener(event, listener))
      source.on(event, listener)
    }
    initial = header(source, work)
  } catch (error) {
    try {
      close()
    } catch (cleanup) {
      throw new GraphologyScopeCleanupError(
        [error, cleanup],
        'Graphology capture setup failed.'
      )
    }
    throw error
  }
  const assertStable = () => {
    const current = header(source, work)
    if (
      !active ||
      changed ||
      Object.keys(initial).some(
        (key) =>
          initial[key as keyof typeof initial] !==
          current[key as keyof typeof current]
      )
    )
      throw new GraphologySnapshotError(
        'source-changed',
        'Graphology changed during snapshot adoption.'
      )
  }
  return { assertStable, close }
}
interface CapturedRecords {
  nodes: { id: GraphId; attributes: GraphologyAttributes }[]
  edges: {
    id: GraphId
    source: GraphId
    target: GraphId
    attributes: GraphologyAttributes
    undirected: boolean
  }[]
  graphAttributeKeysExcluded: number
}
export function collectGraphology(
  source: ObservableGraphologyLike,
  work: JsonWork
): CapturedRecords {
  header(source, work)
  const nodes: CapturedRecords['nodes'] = [],
    edges: CapturedRecords['edges'] = [],
    nodeKeys = new Set<string>(),
    edgeKeys = new Set<string>()
  const attributes = (
    value: GraphologyAttributes,
    owner: 'nodes' | 'edges',
    key: GraphId
  ) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new GraphologySnapshotError(
        'attributes',
        'Graphology attributes require a plain JSON object.',
        Object.freeze([owner, String(key), 'attributes'])
      )
    return work.copy(value, true, [owner, String(key), 'attributes'])
  }
  const id = (value: GraphId, keys?: Set<string>) => {
    const key = snapshotKey(value)
    work.text(key)
    if (keys?.has(key))
      throw new GraphologySnapshotError(
        'id',
        'Duplicate normalized Graphology key.'
      )
    keys?.add(key)
    return key
  }
  source.forEachNode((key, sourceAttributes) => {
    if (nodes.length >= work.limits.maxNodes)
      throw new GraphologySnapshotError(
        'node-budget',
        'Graphology node budget exceeded.'
      )
    nodes.push({
      id: id(key, nodeKeys),
      attributes: attributes(sourceAttributes, 'nodes', key)
    })
  })
  source.forEachEdge(
    (
      key,
      edgeAttributes,
      sourceKey,
      targetKey,
      _sourceAttributes,
      _targetAttributes,
      undirected
    ) => {
      if (edges.length >= work.limits.maxEdges)
        throw new GraphologySnapshotError(
          'edge-budget',
          'Graphology edge budget exceeded.'
        )
      if (typeof undirected !== 'boolean')
        throw new GraphologySnapshotError(
          'direction',
          'Graphology direction must be boolean.'
        )
      edges.push({
        id: id(key, edgeKeys),
        source: id(sourceKey),
        target: id(targetKey),
        attributes: attributes(edgeAttributes, 'edges', key),
        undirected
      })
    }
  )
  const counts = header(source, work)
  if (counts.order !== nodes.length || counts.size !== edges.length)
    throw new GraphologySnapshotError(
      'source-changed',
      'Graphology iteration/count mismatch.'
    )
  const graphAttributeKeysExcluded = source.getAttributes
    ? Reflect.ownKeys(source.getAttributes()).length
    : 0
  if (graphAttributeKeysExcluded > work.limits.maxEntries)
    throw new GraphologySnapshotError(
      'value-budget',
      'Graphology graph attribute budget exceeded.'
    )
  return { nodes, edges, graphAttributeKeysExcluded }
}
export function mapGraphologyRecords<N, E>(
  records: CapturedRecords,
  mapping: GraphologySnapshotMapping<N, E>,
  work: JsonWork,
  guard: () => void = () => {}
): GraphologySnapshotCapture<N, E> {
  const byKey = new Map(
    records.nodes.map((node) => [String(node.id), node.attributes])
  )
  const isolated: GraphologyLike = {
    forEachNode(callback) {
      for (const node of records.nodes) callback(node.id, node.attributes)
    },
    forEachEdge(callback) {
      for (const edge of records.edges)
        callback(
          edge.id,
          edge.attributes,
          edge.source,
          edge.target,
          byKey.get(String(edge.source)) ?? {},
          byKey.get(String(edge.target)) ?? {},
          edge.undirected
        )
    }
  }
  const guarded = Object.fromEntries(
    Object.entries(mapping).map(([key, callback]) => [
      key,
      callback === undefined
        ? undefined
        : (...args: unknown[]) => {
            guard()
            const result = (callback as (...values: unknown[]) => unknown)(
              ...args
            )
            guard()
            return result
          }
    ])
  ) as GraphologySnapshotMapping<N, E>
  const graph = work.copy(graphologyToRawGraph(isolated, guarded), true, [
    'mapped'
  ])
  validateRawGraph(graph)
  return Object.freeze({
    graph,
    report: Object.freeze({
      nodes: graph.nodes.length,
      edges: graph.edges?.length ?? 0,
      graphAttributeKeysExcluded: records.graphAttributeKeysExcluded
    })
  })
}
export function captureGraphologySnapshot<N = unknown, E = unknown>(
  source: ObservableGraphologyLike,
  options: GraphologyCaptureOptions<N, E> = {}
): GraphologySnapshotCapture<N, E> {
  const normalized = captureOptions(options),
    work = new JsonWork(normalized.limits),
    scope = openGraphologyScope(source, work)
  let value: GraphologySnapshotCapture<N, E> | undefined,
    failure: unknown,
    failed = false
  try {
    const records = collectGraphology(source, work)
    scope.assertStable()
    value = mapGraphologyRecords(
      records,
      normalized.mapping,
      work,
      scope.assertStable
    )
    scope.assertStable()
    if (!work.equal(records, collectGraphology(source, work)))
      throw new GraphologySnapshotError(
        'source-changed',
        'Graphology content changed during mapping.'
      )
    scope.assertStable()
  } catch (error) {
    failed = true
    failure = error
  }
  try {
    scope.close()
  } catch (error) {
    failure = failed
      ? new AggregateError(
          [failure, error],
          'Graphology capture failed with cleanup errors.'
        )
      : error
    failed = true
  }
  if (failed) throw failure
  return value!
}
