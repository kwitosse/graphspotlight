import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'
import { skippedItems } from '@graphspotlight/renderer/internal'

import type { GraphMenuItem } from './context-menu-entries.js'
import type { GraphMenuTarget } from './graph-context-menu.js'
import type { GraphEngine } from './graph-engine.js'
import {
  dataFields,
  fieldName,
  selectionReports,
  type GraphItemSelection
} from './graph-items.js'
import type { GraphPatternField } from './graph-pattern-finder.js'
import type { GraphStyleValue } from './graph-style-picker.js'
import { isGroupViewNode } from './grouped-view.js'

/** Something in your data that items can share. */
export type GraphSelectField<
  NodeData = unknown,
  EdgeData = unknown
> = GraphPatternField<NodeData, EdgeData>

export interface GraphSelectMenuTexts {
  /**
   * Defaults to `Select all 12 with Team: Core`. The value is null when the
   * selected items have several: `Select all 30 with the same Team`.
   */
  readonly similar?: (
    count: number,
    field: string,
    value: string | null
  ) => string
  /** Defaults to `Select with neighbors`. */
  readonly neighbors?: string
  /** Defaults to `Select all`. */
  readonly all?: string
  /** Defaults to `Invert selection`. */
  readonly invert?: string
}

export interface GraphSelectMenuOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  /**
   * What to compare. The fields of a `GraphStylePicker` fit as well. Defaults to
   * the texts and yes or no values in `data`, and to the label of an edge, those
   * that name a kind first. At most five of them.
   */
  readonly fields?: readonly GraphSelectField<NodeData, EdgeData>[]
  /** Translate the texts. */
  readonly labels?: GraphSelectMenuTexts
}

/** More entries make a menu hard to read. */
const MOST_FIELDS = 5
/** A longer value would make the menu very wide. */
const LONGEST_VALUE = 32
/** How fields that name a kind end, such as `accountType`. */
const KIND_NAME = /(type|kind|category|class|role)$/i

interface Field<Item> {
  readonly label: string
  readonly valueOf: (item: Item) => GraphStyleValue
  readonly formatValue?: (value: string | number | null) => string
  /** Your own fields also show when everything has the same value. */
  readonly isOwn?: boolean
}

const toKey = (value: GraphStyleValue): string | number | undefined =>
  value instanceof Date
    ? value.getTime()
    : typeof value === 'boolean'
      ? String(value)
      : (value ?? undefined)

/** The fields in the data of these items that can put things in a kind. */
function fieldsOfData<Item extends { readonly data?: unknown }>(
  items: readonly Item[]
): readonly Field<Item>[] {
  const names = new Set<string>()
  for (const { data } of items)
    for (const [name] of dataFields(data)) {
      const value = (data as Record<string, unknown>)[name]
      if (typeof value === 'string' || typeof value === 'boolean')
        names.add(name)
    }
  return [...names]
    .sort((a, b) => Number(KIND_NAME.test(b)) - Number(KIND_NAME.test(a)))
    .map((name) => ({
      label: fieldName(name),
      valueOf({ data }) {
        const value = (data as Record<string, unknown> | null | undefined)?.[
          name
        ]
        return typeof value === 'string' || typeof value === 'boolean'
          ? String(value)
          : undefined
      }
    }))
}

/**
 * One entry for each field whose value others have as well. `membersOf` gives
 * what an item stands for.
 */
function findSimilar<Item extends { readonly id: GraphId }>(
  start: readonly Item[],
  all: readonly Item[],
  membersOf: (item: Item) => readonly Item[],
  fields: readonly Field<Item>[],
  labels: GraphSelectMenuTexts,
  select: (ids: readonly GraphId[]) => void
): readonly GraphMenuItem[] {
  const entries: GraphMenuItem[] = []
  for (const { label, valueOf, formatValue, isOwn } of fields) {
    if (entries.length === MOST_FIELDS && !isOwn) break
    const values = new Map<string | number, GraphStyleValue>()
    for (const item of start.flatMap(membersOf)) {
      const value = valueOf(item)
      const key = toKey(value)
      if (key !== undefined && key !== '') values.set(key, value)
    }
    if (values.size === 0) continue
    const ids = all
      .filter((item) =>
        membersOf(item).some((member) => {
          const key = toKey(valueOf(member))
          return key !== undefined && values.has(key)
        })
      )
      .map(({ id }) => id)
    if (ids.length <= start.length || (!isOwn && ids.length === all.length))
      continue
    const [[key, value] = [null, null]] = values.size === 1 ? values : []
    let text =
      key === null
        ? null
        : (formatValue?.(key) ??
          (value instanceof Date ? value.toLocaleDateString() : String(value)))
    if (text !== null && text.length > LONGEST_VALUE)
      text = `${text.slice(0, LONGEST_VALUE - 1).trimEnd()}…`
    entries.push({
      label:
        labels.similar?.(ids.length, label, text) ??
        `Select all ${ids.length} with ${text === null ? `the same ${label}` : `${label}: ${text}`}`,
      onSelect: () => select(ids)
    })
  }
  return entries
}

/**
 * Entries for a context menu that select everything with the same value, for
 * example all services of a team, and a node together with its neighbors. On one
 * of several selected items, they start from the whole selection. On the
 * background, they select all nodes or the other ones. Only what the graph shows
 * gets selected, without disabled items.
 */
export function getSelectMenuItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  target: GraphMenuTarget<NodeData, EdgeData>,
  { fields, labels = {} }: GraphSelectMenuOptions<NodeData, EdgeData> = {}
): readonly GraphMenuItem[] {
  const view = engine.getViewState()
  if (view.status !== 'current') return []
  const { snapshot } = view
  const skips = skippedItems.get(engine)?.and()
  const nodes = skips
    ? snapshot.nodes.filter(({ key }) => !skips('node', key))
    : snapshot.nodes
  const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
  const change = (selection: GraphItemSelection) => {
    const report = selectionReports.get(engine)
    if (report) report(selection)
    else
      engine.setInteractionState({
        ...engine.getInteractionState(),
        ...selection
      })
  }
  const selectNodes = (ids: readonly GraphId[]) =>
    change({ selectedNodeIds: ids, selectedEdgeIds: [] })
  const selectedNodes = new Set(selectedNodeIds.map(String))

  if (target.type === 'canvas') {
    const others = nodes.filter(({ key }) => !selectedNodes.has(key))
    const all = {
      label: labels.all ?? 'Select all',
      onSelect: () => selectNodes(nodes.map(({ id }) => id))
    }
    const invert = {
      label: labels.invert ?? 'Invert selection',
      onSelect: () => selectNodes(others.map(({ id }) => id))
    }
    return [
      others.length > 0 && all,
      others.length > 0 && others.length < nodes.length && invert
    ].filter((entry) => entry !== false)
  }

  if (target.type === 'edge') {
    const edges = skips
      ? snapshot.edges.filter(({ key }) => !skips('edge', key))
      : snapshot.edges
    const selected = new Set(selectedEdgeIds.map(String))
    const start = selected.has(target.edge.key)
      ? edges.filter(({ key }) => selected.has(key))
      : [target.edge]
    const { mergedEdges } = snapshot
    // A merged line stands for its edges.
    const membersOf = (edge: GraphEdge<EdgeData>) =>
      mergedEdges?.get(edge.key)?.edges ?? [edge]
    return findSimilar(
      start,
      edges,
      membersOf,
      fields?.flatMap(({ label, edgeValue, formatValue }) =>
        edgeValue ? { label, valueOf: edgeValue, formatValue, isOwn: true } : []
      ) ?? [
        { label: 'Label', valueOf: ({ label }) => label },
        ...fieldsOfData(start.flatMap(membersOf))
      ],
      labels,
      (ids) => change({ selectedNodeIds: [], selectedEdgeIds: ids })
    )
  }

  const start = selectedNodes.has(target.node.key)
    ? nodes.filter(({ key }) => selectedNodes.has(key))
    : [target.node]
  const single = (node: GraphNode<NodeData>) =>
    isGroupViewNode(node.key) ? [] : [node]
  const keys = new Set(start.map(({ key }) => key))
  const isNew = (key: string) => !keys.has(key) && !skips?.('node', key)
  const hasNeighbors = snapshot.edges.some(
    ({ sourceKey, targetKey }) =>
      (keys.has(sourceKey) && isNew(targetKey)) ||
      (keys.has(targetKey) && isNew(sourceKey))
  )
  return [
    ...(hasNeighbors
      ? [
          {
            label: labels.neighbors ?? 'Select with neighbors',
            onSelect() {
              const near = new Set(keys)
              for (const { sourceKey, targetKey } of snapshot.edges)
                if (keys.has(sourceKey)) near.add(targetKey)
                else if (keys.has(targetKey)) near.add(sourceKey)
              selectNodes(
                nodes.filter(({ key }) => near.has(key)).map(({ id }) => id)
              )
            }
          }
        ]
      : []),
    ...findSimilar(
      start,
      nodes,
      single,
      fields?.flatMap(({ label, nodeValue, formatValue }) =>
        nodeValue ? { label, valueOf: nodeValue, formatValue, isOwn: true } : []
      ) ?? fieldsOfData(start.flatMap(single)),
      labels,
      selectNodes
    )
  ]
}
