import type { GraphId, GraphNode, GraphSnapshot } from '@graphspotlight/core'
import { traverseNeighborhood, getTraversalPath } from './neighborhood.js'

export type GraphQueryScalar = string | number | boolean | null
export type GraphQueryCondition =
  | {
      readonly kind: 'and' | 'or'
      readonly conditions: readonly GraphQueryCondition[]
    }
  | {
      readonly kind: 'attribute'
      readonly field: string
      readonly op: 'eq'
      readonly value: GraphQueryScalar
    }
  | {
      readonly kind: 'attribute'
      readonly field: string
      readonly op: 'gte'
      readonly value: number
    }
  | {
      readonly kind: 'attribute'
      readonly field: string
      readonly op: 'contains'
      readonly value: string
    }
  | {
      readonly kind: 'attribute'
      readonly field: string
      readonly op: 'missing'
    }
export interface GraphQueryRecipe {
  readonly version: 1
  readonly scope: 'source' | 'visible'
  readonly where: GraphQueryCondition
  readonly hops: null | {
    readonly direction: 'out' | 'in' | 'both'
    readonly minDepth: number
    readonly maxDepth: number
  }
}
export interface GraphQueryBudget {
  readonly maxInputNodes?: number
  readonly maxInputEdges?: number
  readonly maxWork?: number
  readonly maxResults?: number
}
export interface GraphQueryResult {
  readonly recipe: GraphQueryRecipe
  readonly status: 'complete' | 'limited' | 'cancelled'
  readonly message: string
  readonly work: number
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly matches: readonly {
    readonly rootId: GraphId
    readonly targetId: GraphId
    readonly nodeIds: readonly GraphId[]
    readonly edgeIds: readonly GraphId[]
  }[]
  /** Freshness tokens are deliberately not part of the serializable recipe. */
  readonly source: GraphSnapshot
  readonly visible: GraphSnapshot
}
const ceilings = {
  maxInputNodes: 10000,
  maxInputEdges: 25000,
  maxWork: 100000,
  maxResults: 1000
} as const
const invalid = (): never => {
  throw new TypeError('Invalid v1 graph query descriptor.')
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid()
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return invalid()
  const result: Record<string, unknown> = Object.create(null) as Record<
    string,
    unknown
  >
  const ownKeys = Reflect.ownKeys(value)
  if (ownKeys.length > 4) return invalid()
  for (const key of ownKeys) {
    if (
      typeof key !== 'string' ||
      ['__proto__', 'constructor', 'prototype'].includes(key)
    )
      return invalid()
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    if (!('value' in descriptor)) return invalid()
    result[key] = descriptor.value
  }
  return result
}
function keys(value: Record<string, unknown>, names: readonly string[]) {
  if (
    Object.keys(value).length !== names.length ||
    names.some((name) => !Object.hasOwn(value, name))
  )
    invalid()
}
function integer(value: unknown, min: number, max: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    return invalid()
  return value
}
function scalar(value: unknown): GraphQueryScalar {
  if (
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= 256)
  )
    return value
  return invalid()
}
/** Copy and validate descriptors before any graph work or state mutation. */
export function validateGraphQuery(input: unknown): GraphQueryRecipe {
  let count = 0
  const condition = (input: unknown, depth: number): GraphQueryCondition => {
    if (++count > 64 || depth > 8) return invalid()
    const value = record(input)
    if (value.kind === 'and' || value.kind === 'or') {
      keys(value, ['kind', 'conditions'])
      if (
        !Array.isArray(value.conditions) ||
        value.conditions.length < 1 ||
        value.conditions.length > 16
      )
        return invalid()
      if (
        Reflect.ownKeys(value.conditions).length !==
        value.conditions.length + 1
      )
        return invalid()
      // Own data descriptors only, including array entries (no getter execution).
      const children: GraphQueryCondition[] = []
      for (let i = 0; i < value.conditions.length; i++) {
        const entry = Object.getOwnPropertyDescriptor(
          value.conditions,
          String(i)
        )
        if (!entry || !('value' in entry)) return invalid()
        children.push(condition(entry.value, depth + 1))
      }
      return Object.freeze({
        kind: value.kind,
        conditions: Object.freeze(children)
      })
    }
    if (
      value.kind !== 'attribute' ||
      typeof value.field !== 'string' ||
      !value.field.length ||
      value.field.length > 128 ||
      ['__proto__', 'constructor', 'prototype'].includes(value.field)
    )
      return invalid()
    if (value.op === 'missing') {
      keys(value, ['kind', 'field', 'op'])
      return Object.freeze({
        kind: 'attribute',
        field: value.field,
        op: 'missing'
      })
    }
    keys(value, ['kind', 'field', 'op', 'value'])
    const next = scalar(value.value)
    if (value.op === 'eq')
      return Object.freeze({
        kind: 'attribute',
        field: value.field,
        op: 'eq',
        value: next
      })
    if (value.op === 'gte' && typeof next === 'number')
      return Object.freeze({
        kind: 'attribute',
        field: value.field,
        op: 'gte',
        value: next
      })
    if (value.op === 'contains' && typeof next === 'string')
      return Object.freeze({
        kind: 'attribute',
        field: value.field,
        op: 'contains',
        value: next
      })
    return invalid()
  }
  const value = record(input)
  keys(value, ['version', 'scope', 'where', 'hops'])
  if (
    value.version !== 1 ||
    (value.scope !== 'source' && value.scope !== 'visible')
  )
    return invalid()
  const where = condition(value.where, 1)
  let hops: GraphQueryRecipe['hops'] = null
  if (value.hops !== null) {
    const hop = record(value.hops)
    keys(hop, ['direction', 'minDepth', 'maxDepth'])
    if (
      hop.direction !== 'in' &&
      hop.direction !== 'out' &&
      hop.direction !== 'both'
    )
      return invalid()
    const minDepth = integer(hop.minDepth, 0, 8),
      maxDepth = integer(hop.maxDepth, minDepth, 8)
    hops = Object.freeze({ direction: hop.direction, minDepth, maxDepth })
  }
  return Object.freeze({ version: 1, scope: value.scope, where, hops })
}
export function parseGraphQuery(json: string): GraphQueryRecipe {
  if (typeof json !== 'string' || json.length > 196608) return invalid()
  return validateGraphQuery(JSON.parse(json))
}
export function stringifyGraphQuery(recipe: GraphQueryRecipe): string {
  return JSON.stringify(validateGraphQuery(recipe), null, 2)
}

/** Finite, atomic query evaluation. Limited/cancelled computations expose no partial IDs. */
export function queryGraph<N, E>(
  source: GraphSnapshot<N, E>,
  visible: GraphSnapshot<N, E>,
  input: unknown,
  options: GraphQueryBudget & { readonly signal?: AbortSignal } = {}
): GraphQueryResult {
  const recipe = validateGraphQuery(input)
  const budget = Object.fromEntries(
    Object.entries(ceilings).map(([name, ceiling]) => [
      name,
      integer(options[name as keyof GraphQueryBudget] ?? ceiling, 1, ceiling)
    ])
  ) as unknown as Required<GraphQueryBudget>
  let work = 0
  const stopped = Symbol('stopped')
  let status: GraphQueryResult['status'] = 'complete',
    reason = ''
  const charge = (amount = 1) => {
    if (options.signal?.aborted) {
      status = 'cancelled'
      reason = 'Cancelled.'
      throw stopped
    }
    if (amount > budget.maxWork - work) {
      status = 'limited'
      reason = 'Work limit reached; no partial result published.'
      throw stopped
    }
    work += amount
  }
  const nodes = new Map<string, GraphId>(),
    edges = new Map<string, GraphId>()
  const matches: GraphQueryResult['matches'][number][] = []
  const test = (node: GraphNode<N>, clause: GraphQueryCondition): boolean => {
    charge()
    if (clause.kind === 'and')
      return clause.conditions.every((child) => test(node, child))
    if (clause.kind === 'or')
      return clause.conditions.some((child) => test(node, child))
    if (clause.kind !== 'attribute') return false
    const descriptor = Object.getOwnPropertyDescriptor(
      node.attributes,
      clause.field
    )
    const value: unknown =
      descriptor && 'value' in descriptor ? descriptor.value : undefined
    if (clause.op === 'missing') return value === undefined
    if (clause.op === 'eq') return value === clause.value
    if (clause.op === 'gte')
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= clause.value
      )
    return typeof value === 'string' && value.includes(clause.value)
  }
  try {
    charge(0)
    if (
      [source, visible].some(
        (graph) =>
          graph.nodes.length > budget.maxInputNodes ||
          graph.edges.length > budget.maxInputEdges
      )
    ) {
      status = 'limited'
      reason = 'Input limit reached; no partial result published.'
      throw stopped
    }
    charge(
      4 *
        (source.nodes.length +
          source.edges.length +
          visible.nodes.length +
          visible.edges.length)
    )
    const visibleNodes = new Set(visible.nodes.map((node) => node.key)),
      visibleEdges = new Set(visible.edges.map((edge) => edge.key))
    // Preserve canonical original data and IDs; synthetic identities are excluded.
    const graph: GraphSnapshot<N, E> =
      recipe.scope === 'source'
        ? source
        : {
            ...source,
            nodes: source.nodes.filter((node) => visibleNodes.has(node.key)),
            edges: source.edges.filter(
              (edge) =>
                visibleEdges.has(edge.key) &&
                visibleNodes.has(edge.sourceKey) &&
                visibleNodes.has(edge.targetKey)
            )
          }
    for (const node of graph.nodes) {
      if (!test(node, recipe.where)) continue
      if (!recipe.hops) {
        nodes.set(node.key, node.id)
        matches.push(
          Object.freeze({
            rootId: node.id,
            targetId: node.id,
            nodeIds: Object.freeze([node.id]),
            edgeIds: Object.freeze([])
          })
        )
      } else {
        // Pay index construction for every root, even though the existing helper
        // separately bounds BFS adjacency visits. Conservative upper bound.
        charge(2 * graph.nodes.length + 2 * graph.edges.length)
        const traversal = traverseNeighborhood(graph, node.id, {
          direction: recipe.hops.direction,
          maxDepth: recipe.hops.maxDepth,
          maxNodes: budget.maxInputNodes,
          maxEdgeVisits: Math.max(0, budget.maxWork - work)
        })
        charge(traversal.edgeVisits)
        if (traversal.limitReasons.some((reason) => reason !== 'depth')) {
          status = 'limited'
          reason = 'Traversal work limit reached.'
          throw stopped
        }
        for (const visit of traversal.visits) {
          if (visit.depth < recipe.hops.minDepth) continue
          charge(traversal.visits.length + 2 * (visit.depth + 1))
          const path = getTraversalPath(traversal, visit.nodeId)!
          for (const id of path.nodeIds) nodes.set(String(id), id)
          for (const id of path.edgeIds) edges.set(String(id), id)
          matches.push(
            Object.freeze({ rootId: node.id, targetId: visit.nodeId, ...path })
          )
          if (
            nodes.size + edges.size > budget.maxResults ||
            matches.length > budget.maxResults
          ) {
            status = 'limited'
            reason =
              'Result limit reached; result is incomplete and no partial IDs are published.'
            throw stopped
          }
        }
      }
      if (
        nodes.size + edges.size > budget.maxResults ||
        matches.length > budget.maxResults
      ) {
        status = 'limited'
        reason =
          'Result limit reached; result is incomplete and no partial IDs are published.'
        throw stopped
      }
    }
    charge(0)
  } catch (error) {
    if (error !== stopped) throw error
  }
  return Object.freeze({
    recipe,
    status,
    work,
    source,
    visible,
    nodeIds: Object.freeze(status === 'complete' ? [...nodes.values()] : []),
    edgeIds: Object.freeze(status === 'complete' ? [...edges.values()] : []),
    matches: Object.freeze(status === 'complete' ? matches : []),
    message:
      reason ||
      (matches.length
        ? `${matches.length} explained matches; original path identities retained.`
        : 'No matches in the chosen scope.')
  })
}
/** Stable canonical arrays identify source reads; view snapshots have their own identity. */
export function projectGraphQuery(
  result: GraphQueryResult,
  source: GraphSnapshot,
  visible: GraphSnapshot | null,
  signal?: AbortSignal
) {
  const staleReason = signal?.aborted
    ? 'cancelled'
    : result.source.version !== source.version ||
        result.source.nodes !== source.nodes ||
        result.source.edges !== source.edges
      ? 'source'
      : visible !== result.visible
        ? 'view'
        : null
  const available =
    !staleReason && result.status === 'complete' && visible !== null
  const nodeKeys = new Set(visible?.nodes.map((node) => node.key)),
    edgeKeys = new Set(visible?.edges.map((edge) => edge.key))
  return Object.freeze({
    staleReason,
    message: staleReason
      ? `Query unavailable (${staleReason} changed); preview again.`
      : result.message,
    highlightedNodeIds: Object.freeze(
      available ? result.nodeIds.filter((id) => nodeKeys.has(String(id))) : []
    ),
    highlightedEdgeIds: Object.freeze(
      available ? result.edgeIds.filter((id) => edgeKeys.has(String(id))) : []
    )
  })
}
