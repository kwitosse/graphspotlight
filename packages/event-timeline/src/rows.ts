import type { GraphId } from '@graphspotlight/core'

import type { Events } from './events.js'

/** How the rows are ordered. */
export type GraphEventTimelineSort = 'first' | 'last' | 'name' | 'events'

/** A node of the view that has a row. */
export interface RowNode {
  /** Place in the view. */
  readonly place: number
  readonly key: string
  readonly id: GraphId
  readonly name: string
  /** ID of its group, or null. */
  readonly group: string | null
}

export interface Row {
  /** Unique, also between nodes and groups. */
  readonly key: string
  /** Null for the heading of a group. */
  readonly node: RowNode | null
  /** The group that this is the heading of, or null. */
  readonly group: string | null
  readonly name: string
  /** All nodes whose events belong here. */
  readonly members: readonly RowNode[]
  /** Number of events. */
  readonly count: number
  readonly pinned: boolean
  /** Only for the heading of a group. */
  readonly open: boolean
  readonly inGroup: boolean
}

interface Totals {
  readonly count: number
  readonly first: number
  readonly last: number
}

const names = /* @__PURE__ */ new Intl.Collator(undefined, { numeric: true })

/** Number of events, the first and the last one of each node of the view. */
export function countEvents(events: Events, nodes: number) {
  const counts = new Uint32Array(nodes)
  const firsts = new Float64Array(nodes).fill(Infinity)
  const lasts = new Float64Array(nodes).fill(-Infinity)
  for (let index = 0; index < events.count; index++) {
    const source = events.sources[index]!
    const target = events.targets[index]!
    const start = events.starts[index]!
    counts[source]!++
    firsts[source] = Math.min(firsts[source]!, start)
    lasts[source] = Math.max(lasts[source]!, start)
    if (target === source) continue
    counts[target]!++
    firsts[target] = Math.min(firsts[target]!, start)
    lasts[target] = Math.max(lasts[target]!, start)
  }
  return { counts, firsts, lasts }
}

/** An event between two of the nodes counts once. */
function countBetween(
  { count, sources, targets }: Events,
  members: readonly RowNode[],
  nodes: number,
  counts: Uint32Array
): number {
  let sum = members.reduce((total, { place }) => total + counts[place]!, 0)
  if (members.length < 2) return sum
  const isMember = new Uint8Array(nodes)
  for (const { place } of members) isMember[place] = 1
  for (let index = 0; index < count; index++) {
    const source = sources[index]!
    const target = targets[index]!
    if (source !== target && isMember[source]! & isMember[target]!) sum--
  }
  return sum
}

function compare(
  sort: GraphEventTimelineSort,
  a: Totals & { readonly name: string },
  b: Totals & { readonly name: string }
): number {
  if (sort === 'first') return a.first - b.first
  if (sort === 'last') return b.last - a.last
  if (sort === 'events') return b.count - a.count
  return names.compare(a.name, b.name)
}

/** Pinned rows first, in the order in which people pinned them. */
export function arrangeRows(
  events: Events,
  nodes: readonly RowNode[],
  { counts, firsts, lasts }: ReturnType<typeof countEvents>,
  sort: GraphEventTimelineSort,
  pinned: ReadonlySet<string>,
  closed: ReadonlySet<string>,
  groupNames: ReadonlyMap<string, string>
): readonly Row[] {
  const totals = (members: readonly RowNode[]): Totals => ({
    count: countBetween(events, members, nodes.length, counts),
    first: Math.min(...members.map(({ place }) => firsts[place]!)),
    last: Math.max(...members.map(({ place }) => lasts[place]!))
  })
  const toRow = (node: RowNode, isPinned: boolean): Row => ({
    key: `node ${node.key}`,
    node,
    group: null,
    name: node.name,
    members: [node],
    count: counts[node.place]!,
    pinned: isPinned,
    open: false,
    inGroup: !isPinned && node.group !== null
  })
  const used = nodes.filter(({ place }) => counts[place]! > 0)
  const byKey = new Map(used.map((node) => [node.key, node]))
  const rows: Row[] = []
  for (const key of pinned) {
    const node = byKey.get(key)
    if (node) rows.push(toRow(node, true))
  }

  const rest = used
    .filter(({ key }) => !pinned.has(key))
    .map((node) => ({ node, name: node.name, ...totals([node]) }))
    .sort((a, b) => compare(sort, a, b) || a.node.place - b.node.place)
  const groups = new Map<string, RowNode[]>()
  for (const { node } of rest) {
    if (node.group === null) continue
    const members = groups.get(node.group)
    if (members) members.push(node)
    else groups.set(node.group, [node])
  }
  const blocks = [...groups]
    .map(([id, members]) => ({
      id,
      name: groupNames.get(id) ?? id,
      members,
      ...totals(members)
    }))
    .sort((a, b) => compare(sort, a, b))
  for (const { id, name, members, count } of blocks) {
    const open = !closed.has(id)
    rows.push({
      key: `group ${id}`,
      node: null,
      group: id,
      name,
      members,
      count,
      pinned: false,
      open,
      inGroup: false
    })
    if (open) rows.push(...members.map((node) => toRow(node, false)))
  }
  // Nodes without a group come after the groups, like in a list of files.
  for (const { node } of rest)
    if (node.group === null) rows.push(toRow(node, false))
  return rows
}
