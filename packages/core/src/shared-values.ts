import { invalidGraph } from './errors.js'
import { normalizeGraphId } from './ids.js'
import type {
  GraphAttributes,
  RawEdge,
  RawGraph,
  RawGraphInput,
  RawNode
} from './types.js'

/** The attribute that marks a node that stands for a value. */
export const GRAPHORA_VALUE_ATTRIBUTE = 'graphora:value'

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
export function getSharedValue(node: {
  readonly attributes?: Readonly<GraphAttributes>
}): SharedValueInfo | undefined {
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
    { readonly value: SharedValue; readonly nodes: Set<RawNode<NodeData>> }
  >()
  for (const node of graph.nodes) {
    const given = options.nodeValue(node)
    for (const value of (Array.isArray(given) ? given : [given]) as readonly (
      SharedValue | null | undefined
    )[]) {
      if (value === null || value === undefined || Number.isNaN(value)) continue
      const text = String(value)
      if (text.trim() === '') continue
      const entry = found.get(text)
      if (entry) entry.nodes.add(node)
      else found.set(text, { value, nodes: new Set([node]) })
    }
  }

  const nodes = [...graph.nodes]
  const edges = [...(graph.edges ?? [])]
  for (const [text, { value, nodes: members }] of found) {
    if (members.size < minNodes) continue
    const valueId = sharedValueNodeId(id, value)
    const fields = options.node?.(value, [...members])
    const info: SharedValueInfo = { id, value, count: members.size }
    nodes.push({
      ...fields,
      id: valueId,
      label: fields?.label ?? text,
      attributes: {
        ...fields?.attributes,
        [GRAPHORA_VALUE_ATTRIBUTE]: { ...info }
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
