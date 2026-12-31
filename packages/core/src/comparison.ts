import { invalidGraph } from './errors.js'
import { isValidGraphId, normalizeGraphId } from './ids.js'
import type { GraphEdge, GraphId, GraphNode, GraphSnapshot } from './types.js'

export type GraphComparisonStatus =
  'added' | 'removed' | 'changed' | 'unchanged'
export type GraphNodeChangeField = 'label' | 'data' | 'attributes'
export type GraphEdgeChangeField =
  GraphNodeChangeField | 'source' | 'target' | 'directed'

export interface GraphComparisonOptions<N = unknown, E = unknown> {
  /** Combined node/edge records across both snapshots; default 100,000. */
  readonly maxItems?: number
  /** Shared attribute validation/comparison work; default 100,000. */
  readonly maxAttributeVisits?: number
  /** Defaults to Object.is; historical application data must remain immutable. */
  readonly equalNodeData?: (
    before: N | undefined,
    after: N | undefined
  ) => boolean
  readonly equalEdgeData?: (
    before: E | undefined,
    after: E | undefined
  ) => boolean
}

export interface GraphNodeComparison<N = unknown> {
  readonly id: GraphId
  readonly status: GraphComparisonStatus
  readonly before: GraphNode<N> | undefined
  readonly after: GraphNode<N> | undefined
  readonly fields: readonly GraphNodeChangeField[]
  /** Independent of semantic status; false for additions and removals. */
  readonly positionChanged: boolean
}

export interface GraphEdgeComparison<E = unknown> {
  readonly id: GraphId
  readonly status: GraphComparisonStatus
  readonly before: GraphEdge<E> | undefined
  readonly after: GraphEdge<E> | undefined
  readonly fields: readonly GraphEdgeChangeField[]
}

export interface GraphComparisonSummary {
  readonly added: readonly GraphId[]
  readonly removed: readonly GraphId[]
  readonly changed: readonly GraphId[]
  readonly unchanged: readonly GraphId[]
}

export interface GraphSnapshotComparison<N = unknown, E = unknown> {
  /** Local runtime counters, not external historical revision identifiers. */
  readonly beforeVersion: number
  readonly afterVersion: number
  readonly nodes: readonly GraphNodeComparison<N>[]
  readonly edges: readonly GraphEdgeComparison<E>[]
  readonly nodeIds: GraphComparisonSummary
  readonly edgeIds: GraphComparisonSummary
  readonly movedNodeIds: readonly GraphId[]
}

function limit(value: number | undefined, field: string): number {
  const result = value ?? 100_000
  if (!Number.isInteger(result) || result < 1 || result > 1_000_000)
    invalidGraph(field, `${field} must be an integer between 1 and 1,000,000.`)
  return result
}

interface AttributeBudget {
  remaining: number
}

function visit(budget: AttributeBudget): void {
  if (--budget.remaining < 0)
    invalidGraph(
      'maxAttributeVisits',
      'Attribute traversal exceeded its work budget.'
    )
}

/** Iterative validation also detects cycles without rejecting shared children. */
function validateAttributes(root: unknown, budget: AttributeBudget): void {
  const ancestors = new Set<object>()
  const stack: { value: unknown; leave?: boolean }[] = [{ value: root }]
  if (root === null || typeof root !== 'object' || Array.isArray(root))
    invalidGraph('attributes', 'Snapshot attributes must be plain objects.')
  while (stack.length) {
    const { value, leave } = stack.pop()!
    if (leave) {
      ancestors.delete(value as object)
      continue
    }
    visit(budget)
    if (
      value === null ||
      ['string', 'number', 'boolean'].includes(typeof value)
    )
      continue
    if (typeof value !== 'object')
      invalidGraph('attributes', 'Unsupported attribute value.')
    const object = value as object
    if (ancestors.has(object))
      invalidGraph('attributes', 'Cyclic attributes are unsupported.')
    const array = Array.isArray(object)
    const prototype = Object.getPrototypeOf(object)
    if (array && prototype !== Array.prototype)
      invalidGraph(
        'attributes',
        'Attribute arrays require the ordinary array prototype.'
      )
    if (!array && prototype !== null && prototype !== Object.prototype)
      invalidGraph(
        'attributes',
        'Attributes must contain plain objects and arrays.'
      )
    ancestors.add(object)
    stack.push({ value: object, leave: true })
    const keys = Reflect.ownKeys(object)
    if (keys.length > budget.remaining + (array ? 1 : 0))
      invalidGraph(
        'maxAttributeVisits',
        'Attribute traversal exceeded its work budget.'
      )
    let elements = 0
    for (const key of keys) {
      if (array && key === 'length') continue
      const descriptor = Object.getOwnPropertyDescriptor(object, key)!
      if (
        typeof key !== 'string' ||
        !descriptor.enumerable ||
        !Object.hasOwn(descriptor, 'value')
      )
        invalidGraph(
          'attributes',
          'Attributes require enumerable data properties.'
        )
      if (
        array &&
        (!/^(0|[1-9]\d*)$/.test(key) ||
          Number(key) >= (object as unknown[]).length)
      )
        invalidGraph(
          'attributes',
          'Attribute arrays require ordinary indexed elements.'
        )
      elements++
      stack.push({ value: descriptor.value })
    }
    if (array && elements !== (object as unknown[]).length)
      invalidGraph('attributes', 'Sparse attribute arrays are unsupported.')
  }
}

function sameAttributes(
  a: unknown,
  b: unknown,
  budget: AttributeBudget
): boolean {
  const stack: [unknown, unknown][] = [[a, b]]
  while (stack.length) {
    visit(budget)
    const [left, right] = stack.pop()!
    if (Object.is(left, right)) continue
    if (
      left === null ||
      right === null ||
      typeof left !== 'object' ||
      typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)
    )
      return false
    const keys = Object.keys(left)
    if (keys.length !== Object.keys(right).length) return false
    if (keys.length > budget.remaining)
      invalidGraph(
        'maxAttributeVisits',
        'Attribute comparison exceeded its work budget.'
      )
    for (const key of keys) {
      if (!Object.hasOwn(right, key)) return false
      stack.push([
        (left as Record<string, unknown>)[key],
        (right as Record<string, unknown>)[key]
      ])
    }
  }
  return true
}

function validateSnapshot<N, E>(
  graph: GraphSnapshot<N, E>,
  budget: AttributeBudget
): void {
  const nodeKeys = new Set<string>(),
    edgeKeys = new Set<string>()
  if (!Number.isSafeInteger(graph.version) || graph.version < 0)
    invalidGraph('version', 'Expected a nonnegative safe runtime version.')
  for (const node of graph.nodes) {
    if (
      !node ||
      !isValidGraphId(node.id) ||
      node.key !== normalizeGraphId(node.id) ||
      nodeKeys.has(node.key)
    )
      invalidGraph(
        'nodes',
        'Expected unique normalized node IDs and matching keys.'
      )
    nodeKeys.add(node.key)
    if (node.label !== undefined && typeof node.label !== 'string')
      invalidGraph('label', 'Expected a string label.')
    if (
      node.position !== null &&
      (!node.position ||
        !Number.isFinite(node.position.x) ||
        !Number.isFinite(node.position.y))
    )
      invalidGraph('position', 'Expected a null or finite node position.')
    validateAttributes(node.attributes, budget)
  }
  for (const edge of graph.edges) {
    if (
      !edge ||
      !isValidGraphId(edge.id) ||
      edge.key !== normalizeGraphId(edge.id) ||
      edgeKeys.has(edge.key)
    )
      invalidGraph(
        'edges',
        'Expected unique normalized edge IDs and matching keys.'
      )
    edgeKeys.add(edge.key)
    if (edge.generatedId !== false)
      invalidGraph(
        'generatedId',
        'Revision comparison requires explicit stable edge IDs.'
      )
    if (
      !isValidGraphId(edge.source) ||
      !isValidGraphId(edge.target) ||
      edge.sourceKey !== normalizeGraphId(edge.source) ||
      edge.targetKey !== normalizeGraphId(edge.target) ||
      !nodeKeys.has(edge.sourceKey) ||
      !nodeKeys.has(edge.targetKey)
    )
      invalidGraph(
        'endpoints',
        'Edge endpoints must reference source nodes with matching keys.'
      )
    if (typeof edge.directed !== 'boolean')
      invalidGraph('directed', 'Expected a boolean direction.')
    if (edge.label !== undefined && typeof edge.label !== 'string')
      invalidGraph('label', 'Expected a string label.')
    validateAttributes(edge.attributes, budget)
  }
}

function summary(
  records: readonly { id: GraphId; status: GraphComparisonStatus }[]
): GraphComparisonSummary {
  const groups: Record<GraphComparisonStatus, GraphId[]> = {
    added: [],
    removed: [],
    changed: [],
    unchanged: []
  }
  for (const record of records) groups[record.status].push(record.id)
  return Object.freeze({
    added: Object.freeze(groups.added),
    removed: Object.freeze(groups.removed),
    changed: Object.freeze(groups.changed),
    unchanged: Object.freeze(groups.unchanged)
  })
}

/** Compare independently retained source revisions without mutating either one. */
export function compareGraphSnapshots<N = unknown, E = unknown>(
  before: GraphSnapshot<N, E>,
  after: GraphSnapshot<N, E>,
  options: GraphComparisonOptions<N, E> = {}
): GraphSnapshotComparison<N, E> {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    invalidGraph('options', 'Expected comparison options.')
  const maxItems = limit(options.maxItems, 'maxItems')
  const budget = {
    remaining: limit(options.maxAttributeVisits, 'maxAttributeVisits')
  }
  for (const name of ['equalNodeData', 'equalEdgeData'] as const)
    if (options[name] !== undefined && typeof options[name] !== 'function')
      invalidGraph(name, 'Expected a data equality function.')
  for (const graph of [before, after])
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges))
      invalidGraph('snapshot', 'Expected source graph snapshots.')
  if (
    before.nodes.length +
      before.edges.length +
      after.nodes.length +
      after.edges.length >
    maxItems
  )
    invalidGraph(
      'maxItems',
      'Combined source snapshots exceeded the item budget.'
    )
  validateSnapshot(before, budget)
  validateSnapshot(after, budget)
  const nextNodes = new Map(after.nodes.map((node) => [node.key, node]))
  const nextEdges = new Map(after.edges.map((edge) => [edge.key, edge]))
  const nodes: GraphNodeComparison<N>[] = [],
    edges: GraphEdgeComparison<E>[] = []
  for (const old of before.nodes) {
    const next = nextNodes.get(old.key)
    nextNodes.delete(old.key)
    const fields: GraphNodeChangeField[] = []
    if (next) {
      if (old.label !== next.label) fields.push('label')
      if (!(options.equalNodeData ?? Object.is)(old.data, next.data))
        fields.push('data')
      if (!sameAttributes(old.attributes, next.attributes, budget))
        fields.push('attributes')
    }
    nodes.push(
      Object.freeze({
        id: next?.id ?? old.id,
        status: !next ? 'removed' : fields.length ? 'changed' : 'unchanged',
        before: old,
        after: next,
        fields: Object.freeze(fields),
        positionChanged:
          next !== undefined &&
          (old.position?.x !== next.position?.x ||
            old.position?.y !== next.position?.y)
      })
    )
  }
  for (const next of nextNodes.values())
    nodes.push(
      Object.freeze({
        id: next.id,
        status: 'added',
        before: undefined,
        after: next,
        fields: Object.freeze([]),
        positionChanged: false
      })
    )
  for (const old of before.edges) {
    const next = nextEdges.get(old.key)
    nextEdges.delete(old.key)
    const fields: GraphEdgeChangeField[] = []
    if (next) {
      if (old.label !== next.label) fields.push('label')
      if (!(options.equalEdgeData ?? Object.is)(old.data, next.data))
        fields.push('data')
      if (!sameAttributes(old.attributes, next.attributes, budget))
        fields.push('attributes')
      if (old.sourceKey !== next.sourceKey) fields.push('source')
      if (old.targetKey !== next.targetKey) fields.push('target')
      if (old.directed !== next.directed) fields.push('directed')
    }
    edges.push(
      Object.freeze({
        id: next?.id ?? old.id,
        status: !next ? 'removed' : fields.length ? 'changed' : 'unchanged',
        before: old,
        after: next,
        fields: Object.freeze(fields)
      })
    )
  }
  for (const next of nextEdges.values())
    edges.push(
      Object.freeze({
        id: next.id,
        status: 'added',
        before: undefined,
        after: next,
        fields: Object.freeze([])
      })
    )
  return Object.freeze({
    beforeVersion: before.version,
    afterVersion: after.version,
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    nodeIds: summary(nodes),
    edgeIds: summary(edges),
    movedNodeIds: Object.freeze(
      nodes.filter((node) => node.positionChanged).map((node) => node.id)
    )
  })
}
