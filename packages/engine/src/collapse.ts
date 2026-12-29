import type {
  GraphAttributes,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  RawGraph
} from '@graphspotlight/core'

import { graphIdKey, mergeGroups } from './merged-groups.js'

export const GRAPHORA_COLLAPSE_ATTRIBUTE = 'graphora:collapse'

export interface CollapseState {
  readonly collapsedGroupIds: readonly GraphId[]
}

export interface CollapseStateInput {
  readonly collapsedGroupIds?: Iterable<GraphId>
}

export interface CollapseGroup<NodeData = unknown> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: readonly GraphNode<NodeData>[]
}

export interface CollapseEdgeGroup<EdgeData = unknown> {
  readonly source: GraphId
  readonly target: GraphId
  readonly directed: boolean
  readonly edges: readonly GraphEdge<EdgeData>[]
}

export interface CollapsedGraphOptions<NodeData = unknown, EdgeData = unknown> {
  getGroupId(
    node: GraphNode<NodeData>,
    snapshot: GraphSnapshot<NodeData, EdgeData>
  ): GraphId | null | undefined
  state?: CollapseState
  minGroupSize?: number
  groupNodeId?(group: CollapseGroup<NodeData>): GraphId
  groupNodeLabel?(group: CollapseGroup<NodeData>): string | undefined
  groupNodeAttributes?(
    group: CollapseGroup<NodeData>
  ): GraphAttributes | undefined
  groupEdgeId?(group: CollapseEdgeGroup<EdgeData>, index: number): GraphId
  groupEdgeLabel?(group: CollapseEdgeGroup<EdgeData>): string | undefined
  groupEdgeAttributes?(
    group: CollapseEdgeGroup<EdgeData>
  ): GraphAttributes | undefined
}

/**
 * Creates an immutable record of which groups are collapsed. Repeated ids are
 * dropped.
 */
export function createCollapseState(
  input: CollapseStateInput = {}
): CollapseState {
  const collapsedGroupIds: GraphId[] = []
  const seenKeys = new Set<string>()

  for (const groupId of input.collapsedGroupIds ?? []) {
    const key = graphIdKey(groupId)

    if (seenKeys.has(key)) {
      continue
    }

    seenKeys.add(key)
    collapsedGroupIds.push(groupId)
  }

  return Object.freeze({
    collapsedGroupIds: Object.freeze(collapsedGroupIds)
  })
}

/** Whether the group is collapsed in this state. */
export function isGroupCollapsed(
  state: CollapseState,
  groupId: GraphId
): boolean {
  const key = graphIdKey(groupId)

  return state.collapsedGroupIds.some(
    (collapsedId) => graphIdKey(collapsedId) === key
  )
}

export function collapseGroup(
  state: CollapseState,
  groupId: GraphId
): CollapseState {
  if (isGroupCollapsed(state, groupId)) {
    return state
  }

  return createCollapseState({
    collapsedGroupIds: [...state.collapsedGroupIds, groupId]
  })
}

export function expandGroup(
  state: CollapseState,
  groupId: GraphId
): CollapseState {
  const key = graphIdKey(groupId)

  return createCollapseState({
    collapsedGroupIds: state.collapsedGroupIds.filter(
      (collapsedId) => graphIdKey(collapsedId) !== key
    )
  })
}

/**
 * Returns a state in which the group is collapsed if it was expanded, and the
 * other way around.
 */
export function toggleCollapsedGroup(
  state: CollapseState,
  groupId: GraphId
): CollapseState {
  return isGroupCollapsed(state, groupId)
    ? expandGroup(state, groupId)
    : collapseGroup(state, groupId)
}

/**
 * Builds a new graph in which each collapsed group with at least `minGroupSize`
 * members is one node. The snapshot stays unchanged.
 */
export function createCollapsedGraph<NodeData = unknown, EdgeData = unknown>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  options: CollapsedGraphOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const minGroupSize = options.minGroupSize ?? 2

  if (!Number.isInteger(minGroupSize) || minGroupSize < 2) {
    throw new Error('Collapse minGroupSize must be an integer of at least 2.')
  }

  const state = options.state ?? createCollapseState()
  const collapsed = new Set(state.collapsedGroupIds.map(graphIdKey))

  return mergeGroups(snapshot, {
    groupIdOf: (node) => options.getGroupId(node, snapshot),
    isMerged: ({ key, nodes }) =>
      collapsed.has(key) && nodes.length >= minGroupSize,
    nodeId: ({ id, key, nodes }) =>
      options.groupNodeId?.({ id, key, nodes }) ?? `collapsed:${String(id)}`,
    node({ id, key, nodes, innerEdges }) {
      const group: CollapseGroup<NodeData> = { id, key, nodes }
      const attributes = options.groupNodeAttributes?.(group)
      return {
        label:
          options.groupNodeLabel?.(group) ?? `${String(id)} (${nodes.length})`,
        attributes: {
          ...attributes,
          [GRAPHORA_COLLAPSE_ATTRIBUTE]: {
            type: 'collapsed-group-node',
            groupId: id,
            collapsed: true,
            nodeCount: nodes.length,
            sourceNodeIds: nodes.map((node) => node.id),
            sourceNodeKeys: nodes.map((node) => node.key),
            hiddenEdgeCount: innerEdges.length,
            hiddenEdgeIds: innerEdges.map((edge) => edge.id),
            hiddenEdgeKeys: innerEdges.map((edge) => edge.key)
          }
        }
      }
    },
    edge({ source, sourceKey, target, targetKey, directed, edges }, index) {
      const group: CollapseEdgeGroup<EdgeData> = {
        source,
        target,
        directed,
        edges
      }
      const attributes = options.groupEdgeAttributes?.(group)
      return {
        id:
          options.groupEdgeId?.(group, index) ??
          `collapsed-edge:${sourceKey}:${targetKey}:${index}`,
        label: options.groupEdgeLabel?.(group),
        attributes: {
          ...attributes,
          [GRAPHORA_COLLAPSE_ATTRIBUTE]: {
            type: 'collapsed-group-edge',
            edgeCount: edges.length,
            sourceEdgeIds: edges.map((edge) => edge.id),
            sourceEdgeKeys: edges.map((edge) => edge.key)
          }
        }
      }
    }
  })
}
