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

export interface GraphViewGroup {
  readonly id: string
  readonly parentId?: string
  readonly nodeIds?: readonly GraphId[]
  readonly label?: string
  readonly attributes?: Readonly<GraphAttributes>
}
export interface GraphViewGrouping {
  readonly groups: readonly GraphViewGroup[]
  readonly collapsedGroupIds?: readonly string[]
}
export interface GraphViewGroupSnapshot {
  readonly id: string
  readonly parentId?: string
  readonly label: string
  readonly collapsed: boolean
  readonly sourceNodeKeys: readonly string[]
  readonly visibleNodeKeys: readonly string[]
}
const emptyEdgeAttributes: Readonly<GraphAttributes> = Object.freeze({})

export const groupViewNodeId = (id: string): string =>
  JSON.stringify(['graphora', 'group', id])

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
  const groups = input.groups.map((group) =>
    Object.freeze({
      ...group,
      nodeIds: Object.freeze([...(group.nodeIds ?? [])]),
      attributes:
        group.attributes === undefined
          ? undefined
          : freezeAttributes(group.attributes)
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
    groups: Object.freeze(groups),
    collapsedGroupIds: Object.freeze([...new Set(collapsed)])
  })
}

export function evaluateGrouping<N, E>(
  source: GraphSnapshot<N, E>,
  nodes: readonly GraphNode<N>[],
  edges: readonly GraphEdge<E>[],
  grouping: GraphViewGrouping,
  positions: ReadonlyMap<string, Point | null>
): {
  nodes: readonly GraphNode<N>[]
  edges: readonly GraphEdge<E>[]
  provenance: GraphViewProvenance
  groups: readonly GraphViewGroupSnapshot[]
} {
  const byId = new Map(grouping.groups.map((g) => [g.id, g]))
  const collapsed = new Set(grouping.collapsedGroupIds)
  const direct = new Map<string, string>()
  const members = new Map(grouping.groups.map((g) => [g.id, [] as string[]]))
  for (const g of grouping.groups)
    for (const id of g.nodeIds ?? []) direct.set(String(id), g.id)
  const ancestors = (key: string): string[] => {
    const result: string[] = []
    let id = direct.get(key)
    while (id !== undefined) {
      result.push(id)
      id = byId.get(id)!.parentId
    }
    return result
  }
  for (const n of source.nodes)
    for (const id of ancestors(n.key)) members.get(id)!.push(n.key)
  const allSourceKeys = new Set(
    [...source.nodes, ...source.edges].map((i) => i.key)
  )
  // Reserve every configured group, even when currently empty or expanded.
  for (const group of grouping.groups)
    if (allSourceKeys.has(groupViewNodeId(group.id)))
      throw new Error('Synthetic group ID collides with source identity.')
  const representative = new Map<string, string>()
  const represented = new Map<string, GraphNode<N>[]>()
  for (const node of nodes) {
    const owner = ancestors(node.key)
      .reverse()
      .find((id) => collapsed.has(id))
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
  const internalEdges = new Map<string, string[]>()
  for (const edge of edges) {
    const a = representative.get(edge.sourceKey)!,
      b = representative.get(edge.targetKey)!
    if (a === b && a !== edge.sourceKey) {
      const list = internalEdges.get(a) ?? []
      list.push(edge.key)
      internalEdges.set(a, list)
    }
  }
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
        label: definition.label ?? id,
        attributes: definition.attributes ?? Object.freeze({}),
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
  const buckets = new Map<
    string,
    {
      source: string
      target: string
      directed: boolean
      originals: GraphEdge<E>[]
    }
  >()
  const outputEdges: GraphEdge<E>[] = []
  const edgeProvenance: ViewEdgeProvenance[] = []
  for (const edge of edges) {
    let a = representative.get(edge.sourceKey)!,
      b = representative.get(edge.targetKey)!
    if (a === b && (a !== edge.sourceKey || b !== edge.targetKey)) continue
    if (a === edge.sourceKey && b === edge.targetKey) {
      outputEdges.push(edge)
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
    if (!edge.directed && a > b) [a, b] = [b, a]
    const key = JSON.stringify(['graphora', 'group-edge', a, b, edge.directed])
    if (allSourceKeys.has(key))
      throw new Error('Synthetic edge ID collides with source identity.')
    const bucket = buckets.get(key)
    if (bucket) bucket.originals.push(edge)
    else
      buckets.set(key, {
        source: a,
        target: b,
        directed: edge.directed,
        originals: [edge]
      })
  }
  const outputNodeByKey = new Map(outputNodes.map((n) => [n.key, n]))
  for (const [key, bucket] of buckets) {
    const sourceNode = outputNodeByKey.get(bucket.source)!,
      targetNode = outputNodeByKey.get(bucket.target)!
    const original =
      bucket.originals.length === 1 ? bucket.originals[0] : undefined
    outputEdges.push(
      Object.freeze({
        ...(original === undefined
          ? {}
          : { data: original.data, label: original.label }),
        attributes: original?.attributes ?? emptyEdgeAttributes,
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
        visibleKey: key,
        sourceNodeKeys: Object.freeze([]) as readonly [],
        sourceEdgeKeys: Object.freeze(
          bucket.originals.map((edge) => edge.key).sort()
        )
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
      sourceNodeKeys: Object.freeze(members.get(g.id)!),
      visibleNodeKeys: Object.freeze(
        hidden ? [] : [...visibleByGroup.get(g.id)!]
      )
    })
  })
  return {
    nodes: Object.freeze(outputNodes),
    edges: Object.freeze(outputEdges),
    provenance: Object.freeze({
      nodes: Object.freeze(nodeProvenance),
      edges: Object.freeze(edgeProvenance)
    }),
    groups: Object.freeze(snapshots)
  }
}
