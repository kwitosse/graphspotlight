import type { GraphId, GraphNode } from '@graphspotlight/core'

import type { GraphGroupField, GraphGroupingChoice } from './graph-grouping.js'
import type { GraphViewGroup } from './grouped-view.js'
import { fieldId } from './menu-row.js'

/** Signs that separate the parts of an ID. */
const escape = (text: string) =>
  text.replace(/[%/=]/g, (sign) => `%${sign.charCodeAt(0).toString(16)}`)

/** A group for each value, and inside it one for each value of the next field. */
export function groupByFields<NodeData>(
  nodes: readonly GraphNode<NodeData>[],
  fields: readonly GraphGroupField<NodeData>[]
): readonly GraphViewGroup[] {
  if (fields.length === 0) return []
  const groups = new Map<
    string,
    { id: string; parentId?: string; label: string; nodeIds: GraphId[] }
  >()
  for (const node of nodes) {
    let parentId: string | undefined
    for (const field of fields) {
      const value = field.nodeValue!(node)
      const read =
        value instanceof Date
          ? Number.isNaN(value.getTime())
            ? ''
            : value.toISOString().slice(0, 10)
          : value
      // Inner fields still count, as in a table with an empty cell.
      if (read === null || read === undefined || read === '') continue
      const step = `${escape(fieldId(field))}=${escape(String(read))}`
      const id: string = parentId === undefined ? step : `${parentId}/${step}`
      if (!groups.has(id))
        groups.set(id, {
          id,
          ...(parentId !== undefined && { parentId }),
          label:
            field.formatValue?.(
              typeof read === 'boolean' ? String(read) : read
            ) ?? String(read),
          nodeIds: []
        })
      parentId = id
    }
    if (parentId !== undefined) groups.get(parentId)!.nodeIds.push(node.id)
  }
  // The order of the values must not depend on the order of the nodes.
  return [...groups.values()].sort((a, b) =>
    a.id.localeCompare(b.id, undefined, { numeric: true })
  )
}

type Draft = { -readonly [Key in keyof GraphViewGroup]: GraphViewGroup[Key] }

/**
 * Takes groups apart, renames them and puts the groups from selections in. Such
 * a group lies inside the innermost group that holds all of its nodes, and
 * groups that it holds as a whole move into it.
 */
export function addOwnGroups(
  base: readonly GraphViewGroup[],
  { ownGroups, ungrouped, names }: GraphGroupingChoice,
  /** The IDs of the nodes in the data by their key. */
  known: ReadonlyMap<string, GraphId>
): readonly GraphViewGroup[] {
  const groups = new Map<string, Draft>()
  /** The group of each node, by its key. */
  const owner = new Map<string, string>()
  for (const { id, nodeIds = [], ...group } of base) {
    const label = Object.hasOwn(names, id) ? names[id] : group.label
    groups.set(id, { ...group, id, ...(label !== undefined && { label }) })
    for (const nodeId of nodeIds) owner.set(String(nodeId), id)
  }
  for (const id of ungrouped) {
    const parentId = groups.get(id)?.parentId
    if (!groups.delete(id)) continue
    for (const group of groups.values())
      if (group.parentId === id) setParent(group, parentId)
    for (const [key, at] of owner)
      if (at === id) {
        if (parentId === undefined) owner.delete(key)
        else owner.set(key, parentId)
      }
  }
  /** The group and those around it, from the inside out. */
  const chainOf = (id: string | undefined): string[] => {
    const chain: string[] = []
    while (id !== undefined && !chain.includes(id)) {
      chain.push(id)
      id = groups.get(id)?.parentId
    }
    return chain
  }
  for (const { id, label, nodeIds } of ownGroups) {
    const members = new Set(nodeIds.map(String).filter((key) => known.has(key)))
    // An app can use the same ID for a group of its own.
    if (members.size === 0 || groups.has(id)) continue
    const counts = new Map<string, [inside: number, all: number]>()
    for (const [key, at] of owner) {
      if (!known.has(key)) continue
      for (const group of chainOf(at)) {
        const [inside, all] = counts.get(group) ?? [0, 0]
        counts.set(group, [inside + Number(members.has(key)), all + 1])
      }
    }
    const isWhole = (group: string | undefined) => {
      const [inside, all] = counts.get(group!) ?? [0, 1]
      return inside === all
    }
    const whole = [...groups.values()].filter(
      (group) => isWhole(group.id) && !isWhole(group.parentId)
    )
    const single = [...members].filter((key) => !isWhole(owner.get(key)))
    let around: string[] | undefined
    for (const place of [
      ...whole.map(({ parentId }) => parentId),
      ...new Set(single.map((key) => owner.get(key)))
    ]) {
      const chain = chainOf(place)
      around = around?.filter((group) => chain.includes(group)) ?? chain
    }
    const group: Draft = { id, label }
    setParent(group, around?.[0])
    groups.set(id, group)
    for (const inner of whole) inner.parentId = id
    for (const key of single) owner.set(key, id)
  }
  const nodeIds = new Map<string, GraphId[]>()
  for (const [key, at] of owner) {
    const id = known.get(key)
    if (id === undefined) continue
    const ids = nodeIds.get(at)
    if (ids) ids.push(id)
    else nodeIds.set(at, [id])
  }
  return [...groups.values()].map((group) => ({
    ...group,
    nodeIds: nodeIds.get(group.id) ?? []
  }))
}

function setParent(group: Draft, parentId: string | undefined): void {
  if (parentId === undefined) delete group.parentId
  else group.parentId = parentId
}

export const isSameGrouping = (
  a: GraphGroupingChoice,
  b: GraphGroupingChoice
): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)
