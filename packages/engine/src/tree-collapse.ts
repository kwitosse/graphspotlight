import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import type { GraphViewFilter } from './view.js'

/** A node with children, for a control that closes or opens its branch. */
export interface GraphTreeBranch {
  readonly id: GraphId
  readonly key: string
  readonly label: string
  readonly collapsed: boolean
  /** Descendants that are hidden because this node is closed. */
  readonly hiddenCount: number
}

/** `outgoing`: edges point from parent to child. `incoming`: the reverse. */
export type GraphTreeTraversal = 'outgoing' | 'incoming'

interface TreeNodes {
  readonly nodes: readonly GraphNode[]
  readonly edges: readonly GraphEdge[]
}

interface TreeShape {
  readonly roots: readonly string[]
  readonly children: ReadonlyMap<string, readonly string[]>
}

function walk(
  starts: readonly string[],
  children: TreeShape['children'],
  seen: Set<string>,
  closed?: ReadonlySet<string>
): Set<string> {
  const queue = starts.filter((key) => !seen.has(key))
  for (const key of queue) seen.add(key)
  for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
    if (closed?.has(key)) continue
    for (const child of children.get(key) ?? [])
      if (!seen.has(child)) {
        seen.add(child)
        queue.push(child)
      }
  }
  return seen
}

function readTree(
  { nodes, edges }: TreeNodes,
  traversal: GraphTreeTraversal
): TreeShape {
  const children = new Map<string, string[]>()
  const hasParent = new Set<string>()
  for (const edge of edges) {
    const [parent, child] =
      traversal === 'incoming'
        ? [edge.targetKey, edge.sourceKey]
        : [edge.sourceKey, edge.targetKey]
    if (parent === child) continue
    const known = children.get(parent)
    if (known) known.push(child)
    else children.set(parent, [child])
    hasParent.add(child)
  }
  const roots = nodes.flatMap(({ key }) => (hasParent.has(key) ? [] : key))
  // Nodes on a cycle have no root. The first of them stands in for it.
  const reached = walk(roots, children, new Set())
  for (const { key } of nodes)
    if (!reached.has(key)) {
      roots.push(key)
      walk([key], children, reached)
    }
  return { roots, children }
}

const keysOf = (ids: Iterable<GraphId>) => new Set(Array.from(ids, String))

/**
 * Hides everything below the given nodes. Edges point from parent to child
 * unless `traversal` is `incoming`. A node with several parents stays visible
 * while one of them is open and visible.
 */
export function createTreeCollapseFilter<
  NodeData = unknown,
  EdgeData = unknown
>(
  collapsedNodeIds: Iterable<GraphId>,
  {
    traversal = 'outgoing',
    id = 'graphora-tree-collapse'
  }: { readonly traversal?: GraphTreeTraversal; readonly id?: string } = {}
): GraphViewFilter<NodeData, EdgeData> {
  const closed = keysOf(collapsedNodeIds)
  let source: readonly unknown[] | undefined
  let links: readonly unknown[] | undefined
  let version: number | undefined
  let visible: ReadonlySet<string> = new Set()
  return {
    id,
    kind: 'node-filter',
    enabled: closed.size > 0,
    predicate(node, context) {
      // An earlier edge filter can change the edges while the nodes stay.
      if (
        source !== context.nodes ||
        links !== context.edges ||
        version !== context.sourceVersion
      ) {
        const { roots, children } = readTree(context, traversal)
        visible = walk(roots, children, new Set(), closed)
        source = context.nodes
        links = context.edges
        version = context.sourceVersion
      }
      return visible.has(node.key)
    }
  }
}

/** Every node with children in source order, open or closed. */
export function getTreeBranches(
  snapshot: Pick<GraphSnapshot, 'nodes' | 'edges'>,
  collapsedNodeIds: Iterable<GraphId> = [],
  traversal: GraphTreeTraversal = 'outgoing'
): readonly GraphTreeBranch[] {
  const { roots, children } = readTree(snapshot, traversal)
  const closed = keysOf(collapsedNodeIds)
  const visible = walk(roots, children, new Set(), closed)
  return snapshot.nodes.flatMap(({ id, key, label }) => {
    const below = children.get(key)
    if (!below) return []
    const collapsed = closed.has(key)
    return {
      id,
      key,
      label: label ?? String(id),
      collapsed,
      hiddenCount:
        collapsed && visible.has(key)
          ? walk(below, children, new Set(visible)).size - visible.size
          : 0
    }
  })
}
