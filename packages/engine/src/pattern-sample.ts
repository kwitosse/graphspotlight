import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  GraphStore
} from '@graphspotlight/core'

import type { dataFields, fieldName } from './graph-items.js'
import type {
  GraphPatternField,
  GraphPatternMatch,
  GraphSearchedPattern
} from './graph-pattern-finder.js'
import type { GraphStyleValue } from './graph-style-picker.js'

/** More nodes are hard to compare. */
export const MOST_NODES = 12
/** Fields with more values than this do not name a kind. */
const MOST_KINDS = 20
/** That many items are enough to see how many values a field has. */
const LOOKS = 5_000
/** How fields that name a kind end, such as `accountType`. */
const KIND_NAMES = ['type', 'kind', 'category', 'class', 'role', 'edge:label']

/** The nodes and edges that a person wants to find again. */
export interface Sample<NodeData, EdgeData> {
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
  /** Why nothing can be searched for. */
  readonly problem: 'few' | 'many' | 'apart' | null
}

export function readSample<NodeData, EdgeData>(
  store: GraphStore<NodeData, EdgeData>,
  nodeIds: readonly GraphId[],
  edgeIds: readonly GraphId[]
): Sample<NodeData, EdgeData> {
  const chosen = edgeIds.flatMap((id) => store.getEdge(id) ?? [])
  const nodes = new Map<string, GraphNode<NodeData>>()
  for (const id of [
    ...nodeIds,
    ...chosen.flatMap(({ source, target }) => [source, target])
  ]) {
    const node = store.getNode(id)
    if (node) nodes.set(node.key, node)
  }
  const list = [...nodes.values()]
  const none = (problem: Sample<NodeData, EdgeData>['problem']) => ({
    nodes: list,
    edges: [],
    problem
  })
  if (list.length < 2) return none('few')
  if (list.length > MOST_NODES) return none('many')
  // Edges that a person chose count alone when they connect everything.
  if (connects(nodes, chosen))
    return { nodes: list, edges: chosen, problem: null }
  const between = new Map<string, GraphEdge<EdgeData>>()
  for (const { id } of list)
    for (const edge of store.getIncidentEdges(id))
      if (nodes.has(edge.sourceKey) && nodes.has(edge.targetKey))
        between.set(edge.key, edge)
  const edges = [...between.values()]
  return connects(nodes, edges)
    ? { nodes: list, edges, problem: null }
    : none('apart')
}

function connects(
  nodes: ReadonlyMap<string, unknown>,
  edges: readonly GraphEdge[]
): boolean {
  const reached = new Set([...nodes.keys()].slice(0, 1))
  for (const key of reached)
    for (const { sourceKey, targetKey } of edges)
      if (sourceKey === key) reached.add(targetKey)
      else if (targetKey === key) reached.add(sourceKey)
  return reached.size === nodes.size
}

/** A field that can have to be equal, with its values in the sample. */
export interface SampleField<NodeData, EdgeData> {
  readonly id: string
  readonly label: string
  readonly values: string
  readonly field: GraphPatternField<NodeData, EdgeData>
}

const toKey = (value: GraphStyleValue): string | undefined =>
  value === null || value === undefined
    ? undefined
    : value instanceof Date
      ? `d${value.getTime()}`
      : String(value)

/**
 * The fields of the app or of the data. A field is left out when no other node
 * or edge has one of the values, such as a phone number.
 */
export function readFields<NodeData, EdgeData>(
  { nodes, edges }: Sample<NodeData, EdgeData>,
  graph: GraphSnapshot<NodeData, EdgeData>,
  own: readonly GraphPatternField<NodeData, EdgeData>[] | undefined,
  edgeField: (field: string) => string,
  tools: {
    readonly dataFields: typeof dataFields
    readonly fieldName: typeof fieldName
  }
): readonly SampleField<NodeData, EdgeData>[] {
  const fields = own ?? fieldsOfData(nodes, edges, edgeField, tools)
  return fields.flatMap((field) => {
    const { nodeValue, edgeValue, formatValue } = field
    const values = new Map<string, string>()
    let isShared = false
    const read = <Item extends { readonly key: string }>(
      items: readonly Item[],
      all: readonly Item[],
      valueOf: ((item: Item) => GraphStyleValue) | undefined
    ) => {
      if (!valueOf) return
      const keys = new Set<string>()
      for (const item of items) {
        const value = valueOf(item)
        const key = toKey(value)
        if (key === undefined) continue
        const raw = value instanceof Date ? value.getTime() : value
        values.set(
          key,
          formatValue?.(typeof raw === 'number' ? raw : String(raw)) ??
            (value instanceof Date ? value.toLocaleDateString() : String(value))
        )
        keys.add(key)
      }
      const sample = new Set(items.map(({ key }) => key))
      isShared ||=
        keys.size > 0 &&
        all.some(
          (item) => !sample.has(item.key) && keys.has(toKey(valueOf(item))!)
        )
    }
    read(nodes, graph.nodes, nodeValue)
    read(edges, graph.edges, edgeValue)
    if (!isShared) return []
    return {
      id: field.id ?? field.label,
      label: field.label,
      values: [...values.values()].join(', '),
      field
    }
  })
}

function fieldsOfData<NodeData, EdgeData>(
  nodes: readonly GraphNode<NodeData>[],
  edges: readonly GraphEdge<EdgeData>[],
  edgeField: (field: string) => string,
  { dataFields, fieldName }: Parameters<typeof readFields>[4]
): readonly GraphPatternField<NodeData, EdgeData>[] {
  const namesIn = (items: readonly { readonly data?: unknown }[]) => [
    ...new Set(
      items.flatMap(({ data }) => dataFields(data)).map(([name]) => name)
    )
  ]
  // The same text for a list and for a single value as in the details.
  const valueIn = (name: string) => (item: { readonly data?: unknown }) => {
    const { data } = item
    if (typeof data !== 'object' || data === null || !(name in data))
      return undefined
    const value = (data as Record<string, unknown>)[name]
    return dataFields({ [name]: value })[0]?.[1]
  }
  return [
    ...namesIn(nodes).map((name) => ({
      id: name,
      label: fieldName(name),
      nodeValue: valueIn(name)
    })),
    ...(edges.some(({ label }) => label)
      ? [
          {
            id: 'edge:label',
            label: edgeField('label'),
            edgeValue: ({ label }: GraphEdge<EdgeData>) => label
          }
        ]
      : []),
    ...namesIn(edges).map((name) => ({
      id: `edge:${name}`,
      label: edgeField(fieldName(name).toLowerCase()),
      edgeValue: valueIn(name)
    }))
  ]
}

/** The fields that say what kind of node or edge something is, one for each. */
export function findKinds<NodeData, EdgeData>(
  fields: readonly SampleField<NodeData, EdgeData>[],
  sample: Sample<NodeData, EdgeData>,
  graph: GraphSnapshot<NodeData, EdgeData>
): readonly string[] {
  const kindOf = <Item>(
    items: readonly Item[],
    all: readonly Item[],
    readerOf: (
      field: GraphPatternField<NodeData, EdgeData>
    ) => ((item: Item) => GraphStyleValue) | undefined
  ): readonly string[] => {
    const step = Math.max(1, Math.floor(all.length / LOOKS))
    const kinds = fields.flatMap(({ id, field }) => {
      const valueOf = readerOf(field)
      const rank = KIND_NAMES.findIndex((name) =>
        id.toLowerCase().endsWith(name)
      )
      if (!valueOf || rank < 0) return []
      // A flag, a number or a gap in the data is no kind.
      if (items.some((item) => !/\D/.test(textOf(valueOf(item))))) return []
      const values = new Set<string>()
      for (let at = 0; at < all.length; at += step) {
        const key = toKey(valueOf(all[at]!))
        if (key !== undefined) values.add(key)
        if (values.size > MOST_KINDS) return []
      }
      return { id, rank, count: values.size }
    })
    kinds.sort((a, b) => a.rank - b.rank || a.count - b.count)
    return kinds.slice(0, 1).map(({ id }) => id)
  }
  return [
    ...new Set([
      ...kindOf(sample.nodes, graph.nodes, ({ nodeValue }) => nodeValue),
      ...kindOf(sample.edges, graph.edges, ({ edgeValue }) => edgeValue)
    ])
  ]
}

/** Only texts can name a kind. */
const textOf = (value: GraphStyleValue) =>
  typeof value === 'string' ? value : ''

/** Turns the sample into conditions. */
export function createPattern<NodeData, EdgeData>(
  { nodes, edges }: Sample<NodeData, EdgeData>,
  fields: readonly GraphPatternField<NodeData, EdgeData>[],
  directed: boolean
): GraphSearchedPattern<NodeData, EdgeData> {
  // The search is much faster when equal conditions are the same function.
  const createConditions = <Item>(
    readers: readonly (((item: Item) => GraphStyleValue) | undefined)[]
  ) => {
    const known = new Map<string, ((item: Item) => boolean) | undefined>()
    return (item: Item) => {
      const wanted = readers.map((read) => read && toKey(read(item)))
      const key = JSON.stringify(wanted.map((value) => value ?? null))
      if (!known.has(key))
        known.set(
          key,
          wanted.every((value) => value === undefined)
            ? undefined
            : (other) =>
                readers.every(
                  (read, index) =>
                    wanted[index] === undefined ||
                    toKey(read!(other)) === wanted[index]
                )
        )
      return { key, where: known.get(key) }
    }
  }
  const nodeCondition = createConditions(
    fields.map(({ nodeValue }) => nodeValue)
  )
  const edgeCondition = createConditions(
    fields.map(({ edgeValue }) => edgeValue)
  )
  // Five payments between the same two accounts stand for any number of them.
  const lines = new Map<
    string,
    GraphSearchedPattern<NodeData, EdgeData>['edges'][number]
  >()
  for (const edge of edges) {
    const { key, where } = edgeCondition(edge)
    const hasDirection = directed && edge.directed
    const ends = [edge.sourceKey, edge.targetKey]
    if (!hasDirection) ends.sort()
    lines.set(JSON.stringify([ends, hasDirection, key]), {
      source: ends[0]!,
      target: ends[1]!,
      directed: hasDirection,
      ...(where && { where })
    })
  }
  return {
    nodes: nodes.map((node) => {
      const { where } = nodeCondition(node)
      return { id: node.key, ...(where && { where }) }
    }),
    edges: [...lines.values()]
  }
}

/** Puts the place that the search started from in front, also when it is missing. */
export function putFirst(
  matches: readonly GraphPatternMatch[],
  { nodes, edges }: Sample<unknown, unknown>
): readonly GraphPatternMatch[] {
  const own = new Set(nodes.map(({ key }) => key))
  const isOwn = ({ nodeIds }: GraphPatternMatch) =>
    nodeIds.length === own.size && nodeIds.every((id) => own.has(String(id)))
  return [
    matches.find(isOwn) ?? {
      nodeIds: nodes.map(({ id }) => id),
      edgeIds: edges.map(({ id }) => id)
    },
    ...matches.filter((match) => !isOwn(match))
  ]
}
