import type { GraphEdge, GraphNode, GraphSnapshot } from '@graphspotlight/core'

import type { GraphChangeKind, GraphChangesOptions } from './graph-changes.js'
import type { GraphItem } from './graph-items.js'

/** One value that differs. Undefined where a version does not have it. */
export interface ChangedField {
  /** `label`, `source`, `target`, `directed`, or a name in the data. */
  readonly name: string
  /** Part of the item itself and not of its data. */
  readonly isOwn: boolean
  readonly before: unknown
  readonly after: unknown
}

/** A node or an edge that differs between the two versions. */
export interface ChangedItem<N = unknown, E = unknown> {
  /** Unique among nodes and edges. */
  readonly id: string
  readonly kind: GraphChangeKind
  readonly before: GraphItem<N, E> | undefined
  readonly after: GraphItem<N, E> | undefined
  readonly fields: readonly ChangedField[]
}

/** Deeper data counts as equal, because each level needs room on the stack. */
const MAX_DEPTH = 500
/** Deeper objects are shown as one value. */
const MAX_NAMED_DEPTH = 3
/** Attributes of the library, such as a style. They are no data. */
const OWN_ATTRIBUTE = /^graph(ora|spotlight):/

const isPlain = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false
  const prototype = Object.getPrototypeOf(value) as unknown
  return prototype === null || Object.getPrototypeOf(prototype) === null
}

/** Whether two values say the same. Data that was loaded again is equal. */
function isEqual(
  a: unknown,
  b: unknown,
  depth = 0,
  /** What is being compared already. Data can lead back to itself. */
  seen = new Map<object, object>()
): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== typeof b) return false
  // Every load makes new functions, and nobody can read them.
  if (typeof a === 'function') return true
  if (typeof a !== 'object' || a === null || b === null) return false
  if (b === undefined) return false
  if (depth > MAX_DEPTH || seen.get(a) === b) return true
  seen.set(a, b)
  if (a instanceof Date && b instanceof Date)
    return Object.is(a.getTime(), b.getTime())
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (a instanceof Map && b instanceof Map)
    return isEqual([...a], [...b], depth + 1, seen)
  if (a instanceof Set && b instanceof Set)
    return isEqual([...a], [...b], depth + 1, seen)
  const [left, right] = [a, b] as Record<string, unknown>[]
  // A field without a value is the same as no field.
  const names = new Set([...Object.keys(left), ...Object.keys(right)])
  for (const name of names)
    if (!isEqual(left[name], right[name], depth + 1, seen)) return false
  return true
}

/** The values that differ, those in small objects one by one. */
function compareValues(
  before: unknown,
  after: unknown,
  name = '',
  depth = 0
): ChangedField[] {
  if (isEqual(before, after)) return []
  const [left, right] = [before ?? {}, after ?? {}]
  if (depth < MAX_NAMED_DEPTH && isPlain(left) && isPlain(right))
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(
      (key) =>
        compareValues(
          left[key],
          right[key],
          name ? `${name} ${key}` : key,
          depth + 1
        )
    )
  return [{ name, isOwn: false, before, after }]
}

const recordOf = <N, E>(item: GraphItem<N, E>) =>
  item.type === 'node' ? item.node : item.edge

function changedFields<N, E>(
  before: GraphItem<N, E>,
  after: GraphItem<N, E>,
  read: GraphChangesOptions<N, E>['fields']
): readonly ChangedField[] {
  const [old, now] = [recordOf(before), recordOf(after)]
  const fields: ChangedField[] = []
  const own = (name: string, before: unknown, after: unknown) => {
    if (before !== after) fields.push({ name, isOwn: true, before, after })
  }
  own('label', old.label || undefined, now.label || undefined)
  if (before.type === 'edge' && after.type === 'edge') {
    if (before.edge.sourceKey !== after.edge.sourceKey)
      own('source', before.source, after.source)
    if (before.edge.targetKey !== after.edge.targetKey)
      own('target', before.target, after.target)
    own('directed', before.edge.directed, after.edge.directed)
  }
  if (read) return [...fields, ...compareValues(read(before), read(after))]
  if (old.data !== now.data) fields.push(...compareValues(old.data, now.data))
  if (old.attributes !== now.attributes) {
    const visible = ({ attributes }: typeof old) =>
      Object.fromEntries(
        Object.entries(attributes).filter(([name]) => !OWN_ATTRIBUTE.test(name))
      )
    fields.push(...compareValues(visible(old), visible(now)))
  }
  return fields
}

/**
 * Edges by a key that both versions share. Without an ID of its own, an edge is
 * the first, second or third one between its two nodes, because the ID that it
 * got depends on the order of the data.
 */
function edgesByKey<E>(
  edges: readonly GraphEdge<E>[]
): ReadonlyMap<string, GraphEdge<E>> {
  const counts = new Map<string, number>()
  return new Map(
    edges.map((edge) => {
      if (!edge.generatedId) return [`id ${edge.key}`, edge]
      const ends = JSON.stringify([edge.sourceKey, edge.targetKey])
      const count = counts.get(ends) ?? 0
      counts.set(ends, count + 1)
      return [`ends ${ends} ${count}`, edge]
    })
  )
}

/**
 * Finds what is new, gone or changed. `compareGraphSnapshots` of Core does the
 * same for code: it needs IDs on all edges and stops at a budget. People also
 * compare large graphs, reloaded data and edges without IDs. Places do not count.
 */
export function compareVersions<N, E>(
  before: Pick<GraphSnapshot<N, E>, 'nodes' | 'edges'>,
  after: Pick<GraphSnapshot<N, E>, 'nodes' | 'edges'>,
  read: GraphChangesOptions<N, E>['fields']
): readonly ChangedItem<N, E>[] {
  const nodesOf = ({ nodes }: typeof before) =>
    new Map(nodes.map((node) => [node.key as string, node]))
  const [oldNodes, newNodes] = [nodesOf(before), nodesOf(after)]
  const changes: ChangedItem<N, E>[] = []
  const compare = <Item extends GraphNode<N> | GraphEdge<E>>(
    old: ReadonlyMap<string, Item>,
    now: ReadonlyMap<string, Item>,
    toItem: (record: Item, nodes: typeof oldNodes) => GraphItem<N, E>
  ) => {
    const add = (
      kind: GraphChangeKind,
      was: Item | undefined,
      is: Item | undefined,
      fields: readonly ChangedField[] = []
    ) => {
      const item = {
        kind,
        before: was && toItem(was, oldNodes),
        after: is && toItem(is, newNodes),
        fields
      }
      const { type } = (item.after ?? item.before)!
      changes.push({ ...item, id: `${type} ${kind} ${(is ?? was)!.key}` })
    }
    for (const [key, is] of now) {
      const was = old.get(key)
      if (!was) add('added', undefined, is)
      else if (was !== is) {
        const fields = changedFields(
          toItem(was, oldNodes),
          toItem(is, newNodes),
          read
        )
        if (fields.length > 0) add('changed', was, is, fields)
      }
    }
    for (const [key, was] of old)
      if (!now.has(key)) add('removed', was, undefined)
  }
  compare(oldNodes, newNodes, (node) => ({ type: 'node', node }))
  compare(edgesByKey(before.edges), edgesByKey(after.edges), (edge, nodes) => ({
    type: 'edge',
    edge,
    source: nodes.get(edge.sourceKey),
    target: nodes.get(edge.targetKey)
  }))
  const order: readonly GraphChangeKind[] = ['added', 'removed', 'changed']
  // Stays in the order of the data within each kind.
  return order.flatMap((kind) => changes.filter((item) => item.kind === kind))
}
