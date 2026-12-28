import { invalidGraph } from './errors.js'
import { normalizeGraphId } from './ids.js'
import type {
  GraphNode,
  RawEdge,
  RawGraph,
  RawGraphInput,
  RawNode
} from './types.js'

/** The attribute that marks a node that stands for a value. */
const GRAPHORA_VALUE_ATTRIBUTE = 'graphora:value'

export type SharedValue = string | number | boolean

/** What a node made by `connectSharedValues` stands for. */
export interface SharedValueInfo {
  /** The `id` of the options, such as `address`. */
  readonly id: string
  readonly value: SharedValue
  /** How many nodes have the value. */
  readonly count: number
}

export interface SharedValueOptions<NodeData = unknown, EdgeData = unknown> {
  /** Names the kind of value, such as `address`. Part of the new IDs. */
  readonly id: string
  /**
   * The value of a node, several values, or nothing. Values with the same text
   * are the same value. Empty texts count as nothing.
   */
  readonly nodeValue: (
    node: RawNode<NodeData>
  ) => SharedValue | readonly SharedValue[] | null | undefined
  /**
   * How many nodes must have a value before it becomes a node. Defaults to 2,
   * so values used only once stay out. 1 makes a node for every value.
   */
  readonly minNodes?: number
  /** Fields of the new node. Its label is the value unless you return one. */
  readonly node?: (
    value: SharedValue,
    nodes: readonly RawNode<NodeData>[]
  ) => Partial<Omit<RawNode<NodeData>, 'id'>>
  /** Fields of the edge from a node to its value. It has no direction. */
  readonly edge?: (
    value: SharedValue,
    node: RawNode<NodeData>
  ) => Partial<Omit<RawEdge<EdgeData>, 'id' | 'source' | 'target'>>
}

/** The ID of the node that stands for a value, for example to select it. */
export const sharedValueNodeId = (id: string, value: SharedValue): string =>
  JSON.stringify(['graphora', 'value', id, String(value)])

/** Tells what a node stands for, or nothing for a node of your data. */
export function getSharedValue(
  node: RawNode | GraphNode
): SharedValueInfo | undefined {
  return node.attributes?.[GRAPHORA_VALUE_ATTRIBUTE] as
    SharedValueInfo | undefined
}

/**
 * Returns a graph with a node for each value that several nodes share, such as
 * an address, connected to these nodes. The given graph stays as it is, so show
 * it again to take the new nodes away. The new IDs depend only on `id`, the
 * value and the node.
 */
export function connectSharedValues<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>,
  options: SharedValueOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const { id, minNodes = 2 } = options
  if (typeof id !== 'string' || id.trim() === '')
    invalidGraph('id', 'connectSharedValues needs a nonempty id.')
  if (!Number.isInteger(minNodes) || minNodes < 1)
    invalidGraph('minNodes', 'minNodes must be a whole number of at least 1.')

  const found = new Map<
    string,
    { readonly value: SharedValue; readonly members: Set<RawNode<NodeData>> }
  >()
  for (const node of graph.nodes)
    for (const value of [options.nodeValue(node)].flat() as readonly (
      SharedValue | null | undefined
    )[]) {
      const text = String(value ?? '')
      if (text.trim() === '' || Number.isNaN(value)) continue
      const entry = found.get(text) ?? { value: value!, members: new Set() }
      found.set(text, entry)
      entry.members.add(node)
    }

  const nodes = [...graph.nodes]
  const edges = [...(graph.edges ?? [])]
  for (const [text, { value, members }] of found) {
    if (members.size < minNodes) continue
    const valueId = sharedValueNodeId(id, value)
    const fields = options.node?.(value, [...members])
    nodes.push({
      ...fields,
      id: valueId,
      label: fields?.label ?? text,
      attributes: {
        ...fields?.attributes,
        [GRAPHORA_VALUE_ATTRIBUTE]: { id, value, count: members.size }
      }
    })
    for (const node of members)
      edges.push({
        directed: false,
        ...options.edge?.(value, node),
        id: JSON.stringify([
          'graphora',
          'value-edge',
          id,
          text,
          normalizeGraphId(node.id)
        ]),
        source: node.id,
        target: valueId
      })
  }
  return { nodes, edges }
}

/** A node that another one takes in, and the edges between the two. */
export interface MergedNeighbor<NodeData = unknown, EdgeData = unknown> {
  readonly node: RawNode<NodeData>
  readonly edges: readonly RawEdge<EdgeData>[]
}

export interface MergeNeighborsOptions<NodeData = unknown, EdgeData = unknown> {
  /** True for the nodes that go into their neighbors, such as addresses. */
  readonly nodes: (node: RawNode<NodeData>) => boolean
  /** True for the neighbors that take them in. Defaults to all others. */
  readonly into?: (node: RawNode<NodeData>) => boolean
  /**
   * The fields that change on a node that takes others in. Return new objects
   * and leave the given ones as they are.
   */
  readonly merge: (
    node: RawNode<NodeData>,
    neighbors: readonly MergedNeighbor<NodeData, EdgeData>[]
  ) => Partial<Omit<RawNode<NodeData>, 'id'>>
}

/**
 * Returns a graph without the nodes of one kind. Each of their neighbors takes
 * them into its own data. All edges of a merged node go with it. A node without
 * a neighbor to go to stays. The given graph stays as it is.
 */
export function mergeNeighbors<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>,
  options: MergeNeighborsOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const leaving = new Map<string, RawNode<NodeData>>()
  const taking = new Map<
    string,
    Map<string, MergedNeighbor<NodeData, EdgeData>>
  >()
  for (const node of graph.nodes) {
    const key = normalizeGraphId(node.id)
    if (options.nodes(node)) leaving.set(key, node)
    else if (options.into?.(node) ?? true) taking.set(key, new Map())
  }

  const edges = graph.edges ?? []
  const merged = new Set<string>()
  const take = (host: string, guest: string, edge: RawEdge<EdgeData>) => {
    const node = leaving.get(guest)
    const guests = taking.get(host)
    if (!node || !guests) return
    merged.add(guest)
    guests.set(guest, {
      node,
      edges: [...(guests.get(guest)?.edges ?? []), edge]
    })
  }
  for (const edge of edges) {
    const source = normalizeGraphId(edge.source)
    const target = normalizeGraphId(edge.target)
    take(source, target, edge)
    take(target, source, edge)
  }

  return {
    nodes: graph.nodes.flatMap((node) => {
      const key = normalizeGraphId(node.id)
      if (merged.has(key)) return []
      const guests = taking.get(key)
      return guests?.size
        ? { ...node, ...options.merge(node, [...guests.values()]), id: node.id }
        : node
    }),
    edges: edges.filter(
      ({ source, target }) =>
        !merged.has(normalizeGraphId(source)) &&
        !merged.has(normalizeGraphId(target))
    )
  }
}
