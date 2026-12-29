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
import {
  sourceEdgeProvenance,
  sourceNodeProvenance
} from './source-provenance.js'
import {
  haveSameKeys,
  isSameList,
  readEnds,
  reservedKeys,
  type GroupIndex
} from './group-index.js'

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
   * the nodes inside, and the edge to another such group gets wider and darker
   * with the edges in it. Items that a filter hides do not count. Defaults to
   * false. Saved views do not store it.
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

/** The ids of all nodes in a group and in the groups inside it. */
export function groupMemberIds(
  { groups }: GraphViewGrouping,
  groupId: string
): GraphId[] {
  const inside = new Set([groupId])
  // Sets also visit what is added on the way.
  for (const id of inside)
    for (const child of groups) if (child.parentId === id) inside.add(child.id)
  return groups.flatMap(({ id, nodeIds = [] }) =>
    inside.has(id) ? nodeIds : []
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
  input: GraphViewGrouping | undefined,
  /** Lists of members that did not change are not checked and copied again. */
  previous?: GraphViewGrouping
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
  let isKnown = input.groups.length === previous?.groups.length
  const groups = input.groups.map((group, at) => {
    const { nodeIds = [] } = group
    const known = previous?.groups[at]?.nodeIds
    const isSame = known !== undefined && isSameList(known, nodeIds)
    isKnown &&= isSame
    return Object.freeze({
      ...group,
      nodeIds: isSame ? known : Object.freeze([...nodeIds]),
      attributes:
        group.attributes === undefined
          ? undefined
          : freezeAttributes(group.attributes),
      ...(group.style && { style: normalizeGroupStyle(group.style) })
    })
  })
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
    if (isKnown) continue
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
      isSameList(members, others))
  )
}

interface GroupedView<N, E> {
  readonly nodes: readonly GraphNode<N>[]
  readonly edges: readonly GraphEdge<E>[]
  readonly provenance: GraphViewProvenance
  readonly groups: readonly GraphViewGroupSnapshot[]
  readonly aggregationReport?: EdgeAggregationReport
}

interface MergedEdge<E> {
  readonly originals: readonly GraphEdge<E>[]
  /** The most edges in one, if that decides about its width, or 0. */
  readonly most: number
  readonly edge: GraphEdge<E>
  readonly provenance: ViewEdgeProvenance
}

/** The last picture, for the parts of the next one that stay the same. */
export interface GroupedPicture<N = unknown, E = unknown> {
  readonly grouping: GraphViewGrouping
  readonly index: GroupIndex
  readonly nodes: readonly GraphNode<N>[]
  readonly edges: readonly GraphEdge<E>[]
  readonly view: GroupedView<N, E>
  readonly merged: ReadonlyMap<string, MergedEdge<E>>
  /** The keys of the edges inside each closed group, by its number. */
  readonly inner: readonly (readonly string[] | undefined)[]
}

export function evaluateGrouping<N, E>(
  source: GraphSnapshot<N, E>,
  nodes: readonly GraphNode<N>[],
  edges: readonly GraphEdge<E>[],
  grouping: GraphViewGrouping,
  index: GroupIndex,
  positions: ReadonlyMap<string, Point | null>,
  aggregation?: {
    config: NormalizedAggregation<N, E>
    guard: () => void
  },
  /** Edges that stand for a path through hidden nodes, by their key. */
  projected?: ReadonlyMap<string, ProjectionViewEdgeProvenance>,
  /** Only for a picture without aggregation and projection on both sides. */
  last?: GroupedPicture<N, E>
): GroupedPicture<N, E> {
  if (aggregation) {
    aggregation.guard()
    assertAggregationSourceBudget(source)
  }
  const { groups } = grouping
  const { groupOf, around, members, keys: groupKeys } = index
  const collapsed = new Set(grouping.collapsedGroupIds)
  /** The outermost closed group around the nodes of each group, or -1. */
  const closedAround = around.map((all) =>
    all.reduce(
      (found, group) => (collapsed.has(groups[group].id) ? group : found),
      -1
    )
  )
  const count = source.nodes.length
  /** Which of the shown nodes stands for each node, or -1. */
  const shownBy = new Int32Array(count).fill(-1)
  const outputNodes: GraphNode<N>[] = []
  /** How many shown nodes each closed group stands for. */
  const amounts: number[] = []
  /** These nodes, but only where needed: a large graph has very many. */
  const listed = new Map<number, GraphNode<N>[]>()
  const isFiltered = nodes.length < count
  /** The closed groups in the order in which they are drawn. */
  const closed: number[] = []
  const placeOf: number[] = []
  // The filters keep the order of the nodes.
  let next = 0
  for (let node = 0; node < count && next < nodes.length; node += 1) {
    const item = nodes[next]
    if (item !== source.nodes[node]) continue
    next += 1
    const owner = closedAround[groupOf[node]] ?? -1
    if (owner < 0) shownBy[node] = outputNodes.push(item) - 1
    else {
      if (placeOf[owner] === undefined) {
        placeOf[owner] = closed.push(owner) - 1
        amounts[owner] = 0
        if (
          isFiltered ||
          groups[owner].summary ||
          !positions.has(groupKeys[owner])
        )
          listed.set(owner, [])
      }
      amounts[owner] += 1
      listed.get(owner)?.push(item)
      // Closed groups come after all other nodes, which are counted first.
      shownBy[node] = -2 - placeOf[owner]
    }
  }
  const visibleCount = outputNodes.length
  for (let node = 0; node < count; node += 1)
    if (shownBy[node] < -1) shownBy[node] = visibleCount - 2 - shownBy[node]
  for (const group of closed) {
    const visibleMembers = listed.get(group) ?? []
    const key = groupKeys[group],
      definition = groups[group]
    let position = positions.get(key)
    if (position === undefined) {
      const located = visibleMembers.flatMap((n) => n.position ?? [])
      let [x, y] = [0, 0]
      for (const place of located) {
        x += place.x / located.length
        y += place.y / located.length
      }
      position = located.length > 0 ? Object.freeze({ x, y }) : null
    }
    outputNodes.push(
      Object.freeze({
        id: key,
        key,
        label: closedGroupLabel(definition, visibleMembers),
        attributes: closedGroupAttributes(
          definition.attributes,
          definition.style,
          definition.showAmount ? amounts[group] : undefined
        ),
        position,
        needsLayout: position === null,
        index: outputNodes.length
      })
    )
  }
  // Most often, only places changed. Edges and memberships stay as they are.
  if (
    last?.grouping === grouping &&
    last.index === index &&
    haveSameKeys(last.nodes, nodes) &&
    isSameList(last.edges, edges)
  )
    return {
      ...last,
      nodes,
      edges,
      view: { ...last.view, nodes: Object.freeze(outputNodes) }
    }

  const reserved = new Set([
    ...reservedKeys(source.nodes),
    ...reservedKeys(source.edges)
  ])
  // Reserve every configured group, even when currently empty or expanded.
  if (groupKeys.some((key) => reserved.has(key)))
    throw new Error('Synthetic group ID collides with source identity.')
  const visibleByGroup = groups.map(() => new Set<string>())
  const isRead = new Uint8Array(groups.length)
  for (let node = 0; node < count; node += 1) {
    const group = groupOf[node]
    const shown = shownBy[node]
    if (group < 0 || shown < 0) continue
    // One node stands for all nodes of a closed group.
    if (shown >= visibleCount && isRead[group]++) continue
    isRead[group] = 1
    for (const id of around[group])
      visibleByGroup[id].add(outputNodes[shown].key)
  }
  /** The source edges behind an edge, which can stand for a hidden path. */
  const evidence = (edge: GraphEdge<E>): readonly string[] =>
    projected?.get(edge.key)?.sourceEdgeKeys ?? [edge.key]
  // The edges inside a group that was closed before are still the same.
  const known =
    last?.index === index && isSameList(last.edges, edges) ? last.inner : []
  const inner: (readonly string[] | undefined)[] = []
  /** The lists to fill, by the place of the group. */
  const internalEdges = closed.map((group) => {
    const before = known[group]
    const list: string[] = []
    inner[group] = before ?? list
    return before ? undefined : list
  })
  const ends = readEnds(index, edges)
  const showsAmount = (shown: number) =>
    groups[closed[shown - visibleCount]]?.showAmount
  const buckets = new Map<
    string | number,
    {
      key: string
      /** What stands for both ends. */
      from: number
      to: number
      showsAmount: boolean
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
  const shownCount = outputNodes.length
  for (let at = 0; at < edges.length; at += 1) {
    const edge = edges[at]
    let from = shownBy[ends[2 * at]],
      to = shownBy[ends[2 * at + 1]]
    if (from === to && from >= visibleCount) {
      const list = internalEdges[from - visibleCount]
      if (projected) list?.push(...evidence(edge))
      else list?.push(edge.key)
      continue
    }
    if (from < visibleCount && to < visibleCount) {
      outputEdges.push(edge)
      edgeProvenance.push(
        projected?.get(edge.key) ?? sourceEdgeProvenance(edge.key)
      )
      continue
    }
    if (aggregation && ++summarizedEdges > aggregation.config.maxEdges)
      throw new GraphViewAggregationError(
        'limit',
        'Grouped aggregation input-edge budget exceeded.'
      )
    if (!edge.directed && outputNodes[from].key > outputNodes[to].key)
      [from, to] = [to, from]
    // Numbers are much faster to compare than the key of the merged edge.
    const pair = 2 * (from * shownCount + to) + Number(edge.directed)
    let name: string | number = pair
    let edgeType: string | null = null
    if (attribute !== undefined) {
      if ([from, to].some((end) => outputNodes[end].key.length > 4096))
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
      name = JSON.stringify([pair, edgeType])
    }
    const bucket = buckets.get(name)
    if (bucket) bucket.originals.push(edge)
    else {
      const key = JSON.stringify([
        'graphora',
        'group-edge',
        outputNodes[from].key,
        outputNodes[to].key,
        edge.directed,
        ...(attribute === undefined ? [] : [attribute, edgeType])
      ])
      if (reserved.has(key))
        throw new Error('Synthetic edge ID collides with source identity.')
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
      buckets.set(name, {
        key,
        from,
        to,
        showsAmount: !!(showsAmount(from) && showsAmount(to)),
        directed: edge.directed,
        edgeType,
        originals: [edge]
      })
    }
  }
  const sourceEdgeIds =
    projected && new Map(source.edges.map((edge) => [edge.key, edge.id]))
  const context = Object.freeze({ sourceVersion: source.version, nodes, edges })
  let most = 1
  for (const bucket of buckets.values())
    if (bucket.showsAmount) most = Math.max(most, bucket.originals.length)
  const merged = new Map<string, MergedEdge<E>>()
  for (const bucket of buckets.values()) {
    const { key } = bucket
    const before = last?.merged.get(key)
    const mostHere = bucket.showsAmount ? most : 0
    if (
      before?.most === mostHere &&
      isSameList(before.originals, bucket.originals)
    ) {
      const { edge } = before
      const index = outputEdges.length
      outputEdges.push(
        edge.index === index ? edge : Object.freeze({ ...edge, index })
      )
      edgeProvenance.push(before.provenance)
      merged.set(key, before)
      continue
    }
    const sourceItem = outputNodes[bucket.from],
      targetItem = outputNodes[bucket.to]
    const original =
      bucket.originals.length === 1 ? bucket.originals[0] : undefined
    const originals = [...bucket.originals].sort((a, b) =>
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
      ({ sourceKey }) => shownBy[index.numbers.get(sourceKey)!] !== bucket.from
    )
    if (mostHere > 0)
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
        source: sourceItem.id,
        target: targetItem.id,
        sourceKey: sourceItem.key,
        targetKey: targetItem.key,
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
    merged.set(key, {
      originals: bucket.originals,
      most: mostHere,
      edge: outputEdges[outputEdges.length - 1],
      provenance: edgeProvenance[edgeProvenance.length - 1]
    })
  }
  const nodeProvenance: ViewNodeProvenance[] = outputNodes
    .slice(0, visibleCount)
    .map(({ key }) => sourceNodeProvenance(key))
  for (const group of closed) {
    const keys = inner[group]!
    nodeProvenance.push(
      Object.freeze({
        kind: 'group',
        groupId: groups[group].id,
        visibleKey: groupKeys[group],
        sourceNodeKeys:
          amounts[group] === members[group].length
            ? members[group]
            : Object.freeze(listed.get(group)!.map((n) => n.key)),
        // Several hidden paths can share an edge. Plain edges are here only once.
        sourceEdgeKeys: Object.freeze(projected ? [...new Set(keys)] : keys)
      })
    )
  }
  const snapshots = groups.map((g, at) =>
    Object.freeze({
      id: g.id,
      ...(g.parentId === undefined ? {} : { parentId: g.parentId }),
      label: g.label ?? g.id,
      collapsed: collapsed.has(g.id),
      ...(g.style && { style: g.style }),
      sourceNodeKeys: members[at],
      visibleNodeKeys: Object.freeze(
        // Nothing shows a group inside a closed one.
        (closedAround[around[at][1]] ?? -1) < 0 ? [...visibleByGroup[at]] : []
      )
    })
  )
  aggregation?.guard()
  const view = {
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
  return { grouping, index, nodes, edges, view, merged, inner }
}

/** The nodes of a group and of the groups inside it, or null without one. */
export function groupMembers(
  grouping: GraphViewGrouping | undefined,
  key: string
): readonly string[] | null {
  const group = grouping?.groups.find(({ id }) => groupViewNodeId(id) === key)
  return group ? groupMemberIds(grouping!, group.id).map(String) : null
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
