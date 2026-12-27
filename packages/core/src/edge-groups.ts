import type { GraphEdge } from './types.js'

/**
 * Attribute of an edge that ends at a group. Its value is an `EdgeGroups`
 * object. The edge still connects two nodes: at an end with a group, the node
 * is any member of that group.
 */
export const GRAPHORA_EDGE_GROUPS_ATTRIBUTE = 'graphora:edgeGroups'

/** The IDs of the groups at which an edge starts and ends. */
export type EdgeGroups = {
  readonly source?: string
  readonly target?: string
}

/**
 * The groups at whose boxes an edge starts and ends, or undefined when it ends
 * at its nodes. `nodeKeysOf` returns the node keys in an open group, including
 * those of groups inside it. A name counts only when the group contains the
 * node at that end and not the node at the other end.
 */
export function resolveEdgeGroups(
  edge: Pick<GraphEdge, 'attributes' | 'sourceKey' | 'targetKey'>,
  nodeKeysOf: (groupId: string) => ReadonlySet<string> | undefined
): EdgeGroups | undefined {
  const named = edge.attributes?.[GRAPHORA_EDGE_GROUPS_ATTRIBUTE]
  if (!named || typeof named !== 'object') return undefined
  const { source, target } = named as Record<string, unknown>
  const isBox = (
    id: unknown,
    nodeKey: string,
    otherKey: string
  ): id is string => {
    const keys = typeof id === 'string' ? nodeKeysOf(id) : undefined
    return keys !== undefined && keys.has(nodeKey) && !keys.has(otherKey)
  }
  const starts = isBox(source, edge.sourceKey, edge.targetKey)
  const ends = isBox(target, edge.targetKey, edge.sourceKey)
  return starts || ends
    ? { ...(starts && { source }), ...(ends && { target }) }
    : undefined
}
