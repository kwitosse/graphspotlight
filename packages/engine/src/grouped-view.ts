import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  type EdgeGroups
} from '@graphspotlight/core'
import type {
  GraphAttributes,
  GraphId,
  GraphNode,
  GraphEdge,
  GraphSnapshot,
  Point
} from '@graphspotlight/core'
import type {
  GraphViewProvenance,
  ViewNodeProvenance,
  ViewEdgeProvenance
} from './view.js'

import {
  closedGroupAttributes,
  mergedEdgeAttributes,
  normalizeGroupStyle,
  type GraphGroupStyle
} from './group-style.js'
import type { ProjectionViewEdgeProvenance } from './projection.js'
import {
  aggregationAttribute,
  aggregationLimits,
  appendAggregationWeight,
  assertAggregationSourceBudget,
  compareEdgeKeys,
  createAggregationSummary,
  formatAggregationLabel,
  GraphViewAggregationError,
  readAggregationWeight,
  type EdgeAggregationReport,
  type NormalizedAggregation
} from './edge-aggregation.js'

export interface GraphViewGroup {
  readonly id: string
  readonly parentId?: string
  readonly nodeIds?: readonly GraphId[]
  readonly label?: string
  readonly attributes?: Readonly<GraphAttributes>
  /** Its own color, border and name style. Saved views do not store it. */
  readonly style?: GraphGroupStyle
  /**
   * Describes the closed group in a second line below its name, for example
   * with a sum. It gets the nodes inside that no filter hides and runs again
   * when the data changes. Define it once instead of in every render. Saved
   * views do not store it.
   */
  summary?(nodes: readonly GraphNode[]): string
  /**
   * Shows how much the closed group stands for: the area of its node grows with
   * the nodes inside, and the edge to another such group gets wider and
   * darker with the edges in it. Items that a filter hides do not count. Defaults to false.
   * Saved views do not store it.
   */
  readonly showAmount?: boolean
}
export interface GraphViewGrouping {
  readonly groups: readonly GraphViewGroup[]
  /** Classify boundary edges by an own string attribute; null or absent is unclassified. */
  readonly edgeTypeAttribute?: string
  readonly collapsedGroupIds?: readonly string[]
}
export interface GraphViewGroupSnapshot {
  readonly id: string
  readonly parentId?: string
  readonly label: string
  readonly collapsed: boolean
  readonly style?: GraphGroupStyle
  readonly sourceNodeKeys: readonly string[]
  readonly visibleNodeKeys: readonly string[]
}
const emptyEdgeAttributes: Readonly<GraphAttributes> = Object.freeze({})

/** The id of the node that stands for a closed view group. */
export const groupViewNodeId = (id: string): string =>
  JSON.stringify(['graphora', 'group', id])

const GROUP_NODE_PREFIX = '["graphora","group",'

/** Whether a node key stands for a closed group instead of a source node. */
export const isGroupViewNode = (key: string): boolean =>
  key.startsWith(GROUP_NODE_PREFIX)

/** The group around each group. */
export function groupParents({
  groups
}: GraphViewGrouping): ReadonlyMap<string, string | undefined> {
  return new Map(groups.map(({ id, parentId }) => [id, parentId]))
}

/** The keys of the closed nodes of a group and of all groups around it. */
export function groupKeysAround(
  parents: ReadonlyMap<string, string | undefined>,
  groupId: string
): string[] {
  const keys: string[] = []
  for (
    let id: string | undefined = groupId;
    id !== undefined;
    id = parents.get(id)
  )
    keys.push(groupViewNodeId(id))
  return keys
}

/** The ids of all nodes in a group and in the groups inside it. */
export function groupMemberIds(
  grouping: GraphViewGrouping,
  groupId: string
): GraphId[] {
  const key = groupViewNodeId(groupId)
  const parents = groupParents(grouping)
  return grouping.groups.flatMap(({ id, nodeIds }) =>
    groupKeysAround(parents, id).includes(key) ? (nodeIds ?? []) : []
  )
}

function freezeAttributes(
  attributes: Readonly<GraphAttributes>
): Readonly<GraphAttributes> {
  const copy = structuredClone(attributes)
  const visited = new WeakSet<object>()
  const freeze = (value: unknown): void => {
    if (typeof value !== 'object' || value === null || visited.has(value))
      return
    visited.add(value)
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  freeze(copy)
  return copy
}

export function normalizeGrouping(
  input: GraphViewGrouping | undefined
): GraphViewGrouping | undefined {
  if (input === undefined) return undefined
  const attribute = input.edgeTypeAttribute
  if (
    attribute !== undefined &&
    (typeof attribute !== 'string' ||
      !attribute.trim() ||
      attribute.length > aggregationLimits.maxKeyCharacters[0])
  )
    throw new Error(
      'edgeTypeAttribute must be a nonempty bounded attribute name.'
    )
  const groups = input.groups.map((group) =>
    Object.freeze({
      ...group,
      nodeIds: Object.freeze([...(group.nodeIds ?? [])]),
      attributes:
        group.attributes === undefined
          ? undefined
          : freezeAttributes(group.attributes),
      ...(group.style && { style: normalizeGroupStyle(group.style) })
    })
  )
  const byId = new Map<string, GraphViewGroup>()
  const membership = new Set<string>()
  for (const group of groups) {
    if (
      typeof group.id !== 'string' ||
      group.id.trim() === '' ||
      byId.has(group.id)
    )
      throw new Error('Group IDs must be unique nonempty strings.')
    if (group.summary !== undefined && typeof group.summary !== 'function')
      throw new TypeError('Group summary must be a function.')
    byId.set(group.id, group)
    for (const id of group.nodeIds) {
      if (
        (typeof id !== 'string' && typeof id !== 'number') ||
        (typeof id === 'number' && !Number.isFinite(id))
      )
        throw new Error('Invalid group member ID.')
      if (membership.has(String(id)))
        throw new Error(
          'A source node cannot belong directly to multiple groups.'
        )
      membership.add(String(id))
    }
  }
  for (const group of groups) {
    const visited = new Set<string>([group.id])
    let parent = group.parentId
    while (parent !== undefined) {
      if (!byId.has(parent)) throw new Error('Unknown parent group.')
      if (visited.has(parent)) throw new Error('Group parent cycle.')
      visited.add(parent)
      parent = byId.get(parent)!.parentId
    }
  }
  const collapsed = [...(input.collapsedGroupIds ?? [])]
  if (collapsed.some((id) => !byId.has(id)))
    throw new Error('Unknown collapsed group.')
  return Object.freeze({
    ...(attribute === undefined ? {} : { edgeTypeAttribute: attribute }),
    groups: Object.freeze(groups),
    collapsedGroupIds: Object.freeze([...new Set(collapsed)])
  })
}

function closedGroupLabel(
  { id, label = id, summary }: GraphViewGroup,
  nodes: readonly GraphNode[]
): string {
  if (!summary) return label
  const text: unknown = summary(Object.freeze([...nodes]))
  if (typeof text !== 'string')
    throw new TypeError(
      `The summary of group ${JSON.stringify(id)} must be a text.`
    )
  return text ? `${label}\n${text}` : label
}

/** Whether two groups mean and look the same. */
export function isSameGroup(a: GraphViewGroup, b: GraphViewGroup): boolean {
  const members = a.nodeIds ?? []
  const others = b.nodeIds ?? []
  return (
    a === b ||
    (a.id === b.id &&
      a.parentId === b.parentId &&
      a.label === b.label &&
      a.attributes === b.attributes &&
      a.summary === b.summary &&
      a.showAmount === b.showAmount &&
      (a.style === b.style ||
        JSON.stringify(a.style) === JSON.stringify(b.style)) &&
      (members === others ||
        (members.length === others.length &&
          members.every((id, index) => id === others[index]))))
  )
}

export function evaluateGrouping<N, E>(
  source: GraphSnapshot<N, E>,
  nodes: readonly GraphNode<N>[],
  edges: readonly GraphEdge<E>[],
  grouping: GraphViewGrouping,
  positions: ReadonlyMap<string, Point | null>,
  aggregation?: {
    config: NormalizedAggregation<N, E>
    guard: () => void
  },
  /** Edges that stand for a path through hidden nodes, by their key. */
  projected?: ReadonlyMap<string, ProjectionViewEdgeProvenance>
): {
  nodes: readonly GraphNode<N>[]
  edges: readonly GraphEdge<E>[]
  provenance: GraphViewProvenance
  groups: readonly GraphViewGroupSnapshot[]
  aggregationReport?: EdgeAggregationReport
} {
  if (aggregation) {
    aggregation.guard()
    assertAggregationSourceBudget(source)
  }
  const byId = new Map(grouping.groups.map((g) => [g.id, g]))
  const collapsed = new Set(grouping.collapsedGroupIds)
  /** For each group, itself and the groups around it, from the inside out. */
  const around = new Map<string, readonly string[]>()
  /** The outermost closed group around the nodes of each group. */
  const closedAround = new Map<string, string | undefined>()
  for (const { id } of grouping.groups) {
    const ids: string[] = []
    let next: string | undefined = id
    while (next !== undefined) {
      ids.push(next)
      next = byId.get(next)!.parentId
    }
    around.set(id, ids)
    closedAround.set(
      id,
      [...ids].reverse().find((group) => collapsed.has(group))
    )
  }
  const direct = new Map<string, string>()
  const members = new Map(grouping.groups.map((g) => [g.id, [] as string[]]))
  for (const g of grouping.groups)
    for (const id of g.nodeIds ?? []) direct.set(String(id), g.id)
  const ancestors = (key: string) => around.get(direct.get(key)!) ?? []
  for (const n of source.nodes)
    for (const id of ancestors(n.key)) members.get(id)!.push(n.key)
  // Only these can collide with the keys that are made here.
  const reservedKeys = new Set<string>()
  for (const { key } of [...source.nodes, ...source.edges])
    if (key.startsWith('["graphora",')) reservedKeys.add(key)
  // Reserve every configured group, even when currently empty or expanded.
  for (const group of grouping.groups)
    if (reservedKeys.has(groupViewNodeId(group.id)))
      throw new Error('Synthetic group ID collides with source identity.')
  const representative = new Map<string, string>()
  const represented = new Map<string, GraphNode<N>[]>()
  for (const node of nodes) {
    const owner = closedAround.get(direct.get(node.key)!)
    const key = owner === undefined ? node.key : groupViewNodeId(owner)
    representative.set(node.key, key)
    if (owner !== undefined) {
      const list = represented.get(owner) ?? []
      list.push(node)
      represented.set(owner, list)
    }
  }
  const outputNodes: GraphNode<N>[] = nodes.filter(
    (n) => representative.get(n.key) === n.key
  )
  const visibleByGroup = new Map(
    grouping.groups.map((g) => [g.id, new Set<string>()])
  )
  for (const node of nodes)
    for (const id of ancestors(node.key))
      visibleByGroup.get(id)!.add(representative.get(node.key)!)
  /** The source edges behind an edge, which can stand for a hidden path. */
  const evidence = (edge: GraphEdge<E>): readonly string[] =>
    projected?.get(edge.key)?.sourceEdgeKeys ?? [edge.key]
  const internalEdges = new Map<string, string[]>()
  for (const edge of edges) {
    const a = representative.get(edge.sourceKey)!,
      b = representative.get(edge.targetKey)!
    if (a === b && a !== edge.sourceKey) {
      const keys = internalEdges.get(a) ?? []
      for (const key of evidence(edge)) keys.push(key)
      internalEdges.set(a, keys)
    }
  }
  // Several hidden paths can share an edge. Plain edges are here only once.
  if (projected)
    for (const [key, keys] of internalEdges)
      internalEdges.set(key, [...new Set(keys)])
  const nodeProvenance: ViewNodeProvenance[] = outputNodes.map((n) =>
    Object.freeze({
      kind: 'source',
      visibleKey: n.key,
      sourceNodeKeys: Object.freeze([n.key]) as readonly [string],
      sourceEdgeKeys: Object.freeze([]) as readonly []
    })
  )
  for (const [id, visibleMembers] of represented) {
    const key = groupViewNodeId(id),
      definition = byId.get(id)!
    const located = visibleMembers.filter((n) => n.position !== null)
    const position = positions.has(key)
      ? positions.get(key)!
      : located.length === 0
        ? null
        : Object.freeze({
            x: located.reduce(
              (sum, n) => sum + n.position!.x / located.length,
              0
            ),
            y: located.reduce(
              (sum, n) => sum + n.position!.y / located.length,
              0
            )
          })
    outputNodes.push(
      Object.freeze({
        id: key,
        key,
        label: closedGroupLabel(definition, visibleMembers),
        attributes: closedGroupAttributes(
          definition.attributes,
          definition.style,
          definition.showAmount ? visibleMembers.length : undefined
        ),
        position,
        needsLayout: position === null,
        index: outputNodes.length
      })
    )
    const sourceNodeKeys = Object.freeze(visibleMembers.map((n) => n.key))
    nodeProvenance.push(
      Object.freeze({
        kind: 'group',
        groupId: id,
        visibleKey: key,
        sourceNodeKeys,
        sourceEdgeKeys: Object.freeze(internalEdges.get(key) ?? [])
      })
    )
  }
  /** The closed nodes that show how much they stand for. */
  const amounts = new Set(
    grouping.groups.flatMap(({ id, showAmount }) =>
      showAmount ? groupViewNodeId(id) : []
    )
  )
  const buckets = new Map<
    string,
    {
      source: string
      target: string
      directed: boolean
      edgeType: string | null
      originals: GraphEdge<E>[]
    }
  >()
  const outputEdges: GraphEdge<E>[] = []
  const edgeProvenance: ViewEdgeProvenance[] = []
  const attribute = grouping.edgeTypeAttribute
  let classifiedEdges = 0
  let summarizedEdges = 0
  let identityCharacters = 0
  for (const edge of edges) {
    let a = representative.get(edge.sourceKey)!,
      b = representative.get(edge.targetKey)!
    if (a === b && (a !== edge.sourceKey || b !== edge.targetKey)) continue
    if (a === edge.sourceKey && b === edge.targetKey) {
      outputEdges.push(edge)
      const path = projected?.get(edge.key)
      if (path) {
        edgeProvenance.push(path)
        continue
      }
      edgeProvenance.push(
        Object.freeze({
          kind: 'source',
          visibleKey: edge.key,
          sourceNodeKeys: Object.freeze([]) as readonly [],
          sourceEdgeKeys: Object.freeze([edge.key]) as readonly [string]
        })
      )
      continue
    }
    if (aggregation && ++summarizedEdges > aggregation.config.maxEdges)
      throw new GraphViewAggregationError(
        'limit',
        'Grouped aggregation input-edge budget exceeded.'
      )
    if (!edge.directed && a > b) [a, b] = [b, a]
    const identity: (string | boolean | null)[] = [
      'graphora',
      'group-edge',
      a,
      b,
      edge.directed
    ]
    let edgeType: string | null = null
    if (attribute !== undefined) {
      if (a.length > 4096 || b.length > 4096)
        throw new Error(
          'Grouped edge classification endpoint exceeds 4096 characters.'
        )
      if (++classifiedEdges > aggregationLimits.maxEdges[0])
        throw new Error('Grouped edge classification input budget exceeded.')
      const field = Object.getOwnPropertyDescriptor(edge.attributes, attribute)
      if (
        field &&
        (!('value' in field) ||
          (field.value != null && typeof field.value !== 'string'))
      )
        throw new Error('Grouped edge type must be a string or null.')
      edgeType = field?.value ?? null
      if (
        edgeType !== null &&
        edgeType.length > aggregationLimits.maxKeyCharacters[0]
      )
        throw new Error('Grouped edge type character budget exceeded.')
      identity.push(attribute, edgeType)
    }
    const key = JSON.stringify(identity)
    if (reservedKeys.has(key))
      throw new Error('Synthetic edge ID collides with source identity.')
    const bucket = buckets.get(key)
    if (bucket) bucket.originals.push(edge)
    else {
      if (attribute !== undefined || aggregation)
        identityCharacters += key.length
      if (
        attribute !== undefined &&
        (buckets.size >= aggregationLimits.maxOutputEdges[0] ||
          identityCharacters > aggregationLimits.maxIdentityCharacters[0])
      )
        throw new Error('Grouped edge classification output budget exceeded.')
      if (
        aggregation &&
        (buckets.size >= aggregation.config.maxBuckets ||
          buckets.size >= aggregation.config.maxOutputEdges ||
          identityCharacters > aggregation.config.maxIdentityCharacters)
      )
        throw new GraphViewAggregationError(
          'limit',
          'Grouped aggregation output/identity budget exceeded.'
        )
      buckets.set(key, {
        source: a,
        target: b,
        directed: edge.directed,
        edgeType,
        originals: [edge]
      })
    }
  }
  const sourceEdgeIds =
    projected && new Map(source.edges.map((edge) => [edge.key, edge.id]))
  const outputNodeByKey = new Map(outputNodes.map((n) => [n.key, n]))
  const context = Object.freeze({ sourceVersion: source.version, nodes, edges })
  const showsAmount = (bucket: { source: string; target: string }) =>
    amounts.has(bucket.source) && amounts.has(bucket.target)
  let most = 1
  for (const bucket of buckets.values())
    if (showsAmount(bucket)) most = Math.max(most, bucket.originals.length)
  for (const [key, bucket] of buckets) {
    const sourceNode = outputNodeByKey.get(bucket.source)!,
      targetNode = outputNodeByKey.get(bucket.target)!
    const original =
      bucket.originals.length === 1 ? bucket.originals[0] : undefined
    const originals = bucket.originals.sort((a, b) =>
      compareEdgeKeys(a.key, b.key)
    )
    const paths = originals.flatMap((edge) => projected?.get(edge.key) ?? [])
    const sourceEdgeKeys = Object.freeze(
      paths.length === 0
        ? originals.map((edge) => edge.key)
        : [...new Set(originals.flatMap(evidence))].sort(compareEdgeKeys)
    )
    let label = original?.label
    let attributes = withSharedGroups(
      original?.attributes ?? emptyEdgeAttributes,
      originals,
      ({ sourceKey }) => representative.get(sourceKey) !== bucket.source
    )
    if (showsAmount(bucket))
      attributes = mergedEdgeAttributes(attributes, originals.length, most)
    let summary
    if (aggregation) {
      const { config, guard } = aggregation
      const totals = { sum: 0, correction: 0, contributions: [] }
      for (const edge of originals) {
        const weight = readAggregationWeight(
          edge,
          config.weight,
          context,
          guard
        )
        appendAggregationWeight(totals, edge.key, weight)
      }
      summary = createAggregationSummary(
        config.id,
        Object.freeze(attribute === undefined ? [] : [bucket.edgeType]),
        totals
      )
      label = formatAggregationLabel(summary, config.label, label, guard)
      attributes = Object.freeze({
        ...attributes,
        'graphora:aggregation': aggregationAttribute(summary)
      })
    }
    outputEdges.push(
      Object.freeze({
        ...(original === undefined ? {} : { data: original.data }),
        ...(original === undefined && label === undefined ? {} : { label }),
        attributes,
        directed: bucket.directed,
        generatedId: false,
        id: key,
        key,
        source: sourceNode.id,
        target: targetNode.id,
        sourceKey: bucket.source,
        targetKey: bucket.target,
        index: outputEdges.length
      })
    )
    edgeProvenance.push(
      Object.freeze({
        kind: 'aggregate',
        ...(summary === undefined ? {} : { aggregation: summary }),
        ...(attribute === undefined
          ? {}
          : {
              relationship: Object.freeze({
                attribute,
                value: bucket.edgeType,
                count: originals.length,
                sourceEdgeIds: Object.freeze(
                  paths.length === 0
                    ? originals.map((edge) => edge.id)
                    : sourceEdgeKeys.map((key) => sourceEdgeIds!.get(key)!)
                )
              })
            }),
        ...(paths.length > 0 && { projections: Object.freeze(paths) }),
        visibleKey: key,
        sourceNodeKeys: Object.freeze([]) as readonly [],
        sourceEdgeKeys
      })
    )
  }
  const snapshots = grouping.groups.map((g) => {
    let parent = g.parentId
    let hidden = false
    while (parent !== undefined) {
      if (collapsed.has(parent)) hidden = true
      parent = byId.get(parent)!.parentId
    }
    return Object.freeze({
      id: g.id,
      ...(g.parentId === undefined ? {} : { parentId: g.parentId }),
      label: g.label ?? g.id,
      collapsed: collapsed.has(g.id),
      ...(g.style && { style: g.style }),
      sourceNodeKeys: Object.freeze(members.get(g.id)!),
      visibleNodeKeys: Object.freeze(
        hidden ? [] : [...visibleByGroup.get(g.id)!]
      )
    })
  })
  aggregation?.guard()
  return {
    nodes: Object.freeze(outputNodes),
    edges: Object.freeze(outputEdges),
    provenance: Object.freeze({
      nodes: Object.freeze(nodeProvenance),
      edges: Object.freeze(edgeProvenance)
    }),
    groups: Object.freeze(snapshots),
    ...(aggregation === undefined
      ? {}
      : {
          aggregationReport: Object.freeze({
            id: aggregation.config.id,
            inputEdges: summarizedEdges,
            aggregateEdges: buckets.size,
            singletonEdges: 0,
            buckets: buckets.size,
            identityCharacters
          })
        })
  }
}

/** The nodes of a group and of the groups inside it, or null without one. */
export function groupMembers(
  grouping: GraphViewGrouping | undefined,
  key: string
): readonly string[] | null {
  const groups = grouping?.groups ?? []
  const group = groups.find(({ id }) => groupViewNodeId(id) === key)
  if (!group) return null
  const inside = new Set([group.id])
  // Sets also visit what is added on the way.
  for (const id of inside)
    for (const child of groups) if (child.parentId === id) inside.add(child.id)
  return groups
    .filter(({ id }) => inside.has(id))
    .flatMap(({ nodeIds = [] }) => nodeIds.map(String))
}

/**
 * The attributes of a summary edge. It ends at an open group when all of its
 * edges do. An undirected edge can run the other way than its summary.
 */
function withSharedGroups<E>(
  attributes: GraphEdge<E>['attributes'],
  edges: readonly GraphEdge<E>[],
  isTurned: (edge: GraphEdge<E>) => boolean
): GraphEdge<E>['attributes'] {
  const named = edges.map((edge) => {
    const value = edge.attributes[GRAPHORA_EDGE_GROUPS_ATTRIBUTE]
    if (!value || typeof value !== 'object') return {}
    const { source, target } = value as EdgeGroups
    return isTurned(edge) ? { source: target, target: source } : value
  }) as EdgeGroups[]
  const shared = (end: keyof EdgeGroups) =>
    named.every((groups) => groups[end] === named[0]?.[end])
      ? named[0]?.[end]
      : undefined
  const [source, target] = [shared('source'), shared('target')]
  const { [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: _before, ...others } = attributes
  if (source === undefined && target === undefined)
    return _before === undefined ? attributes : Object.freeze(others)
  return Object.freeze({
    ...others,
    [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: Object.freeze({
      ...(source !== undefined && { source }),
      ...(target !== undefined && { target })
    })
  })
}
