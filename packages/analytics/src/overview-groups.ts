import {
  GraphError,
  type GraphId,
  type GraphNode,
  type GraphSnapshot
} from '@graphspotlight/core'
import { findGroups } from './modularity.js'
import { readTopology, type Arcs } from './topology.js'

export interface OverviewGroupsOptions<NodeData = unknown> {
  /**
   * Names the group of a node, from the outer level to the inner one, for
   * example by department and then by team. Nodes without a name go to "Other".
   * Without it, and inside groups that are still too large, nodes with many
   * edges between them form a group.
   */
  readonly groupBy?: readonly ((
    node: GraphNode<NodeData>
  ) => string | null | undefined)[]
  /** Groups side by side at each level. From 2, defaults to 24. */
  readonly maxGroups?: number
  /**
   * Larger groups get groups inside. A graph up to this size gets none at all.
   * From 1, defaults to 200.
   */
  readonly maxGroupSize?: number
  /** The names of groups that `groupBy` does not name, for other languages. */
  readonly labels?: {
    /** Gets the node with the most edges in the group. Defaults to "Around …". */
    readonly around?: (node: GraphNode<NodeData>) => string
    /** For small groups and nodes that fit nowhere. Defaults to "Other". */
    readonly other?: string
  }
}

export interface OverviewGroup {
  readonly id: string
  readonly parentId?: string
  readonly label: string
  /** The nodes directly in this group. Nodes of inner groups are only there. */
  readonly nodeIds: readonly GraphId[]
  readonly showAmount: true
}

/** The names fit the props of the `Graph` components, so it can be spread. */
export interface OverviewGroups {
  /** Outer groups come before the groups inside them. */
  readonly groups: readonly OverviewGroup[]
  /** All of them, so that the graph starts with the outer groups. */
  readonly defaultCollapsedGroupIds: readonly string[]
}

/** A closed group of fewer nodes hides more than it saves. */
const MIN_SIZE = 4

/** One group before it has a name. Without `kind` it is what is left over. */
interface Part {
  readonly nodes: readonly number[]
  readonly name?: string
  readonly parts?: readonly Part[]
  readonly rest?: boolean
}

/**
 * Groups for a graph that is too large to read at once. Every level has few
 * groups, and opening one shows the groups or nodes inside. The same graph
 * always gets the same groups, whose ids stay the same as long as their names
 * or their most connected nodes do. Takes one to two seconds for 100,000 nodes and
 * can run in a worker.
 */
export function createOverviewGroups<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: OverviewGroupsOptions<N> = {}
): OverviewGroups {
  const { groupBy = [], maxGroups = 24, maxGroupSize = 200, labels } = options
  if (
    !Array.isArray(groupBy) ||
    groupBy.some((read) => typeof read !== 'function')
  )
    invalid('groupBy')
  if (!Number.isSafeInteger(maxGroups) || maxGroups < 2) invalid('maxGroups')
  if (!Number.isSafeInteger(maxGroupSize) || maxGroupSize < 1)
    invalid('maxGroupSize')

  const { nodes } = graph
  const arcs = readTopology(graph).arcs('both')
  const groups: OverviewGroup[] = []
  const other = labels?.other ?? 'Other'
  const around =
    labels?.around ?? ((node) => `Around ${node.label ?? String(node.id)}`)

  /** Adds the parts of a group. Returns whether there were several. */
  const divide = (
    members: readonly number[],
    level: number,
    path: readonly unknown[],
    hubs: ReadonlySet<number>
  ): boolean => {
    if (members.length <= maxGroupSize) return false
    const read = groupBy[level]
    const parts = read
      ? divideByName(members, (index) => read(nodes[index]), maxGroups)
      : divideByEdges(members, arcs, maxGroups)
    if (parts.length < 2)
      return read ? divide(members, level + 1, path, hubs) : false
    for (const part of parts) add(part, level, path, hubs)
    return true
  }
  const add = (
    part: Part,
    level: number,
    path: readonly unknown[],
    hubs: ReadonlySet<number>
  ): void => {
    const hub =
      part.name === undefined && !part.rest
        ? findHub(part.nodes, arcs, hubs)
        : undefined
    const own = [
      ...path,
      hub !== undefined
        ? { around: nodes[hub].id }
        : part.rest
          ? null
          : part.name
    ]
    const position = groups.length
    const group: OverviewGroup = {
      id: JSON.stringify(own),
      ...(path.length > 0 && { parentId: JSON.stringify(path) }),
      label: hub !== undefined ? around(nodes[hub]) : (part.name ?? other),
      nodeIds: [],
      showAmount: true
    }
    groups.push(group)
    let divided = part.parts !== undefined
    for (const inner of part.parts ?? []) add(inner, level, own, hubs)
    // Thousands of small leftovers would otherwise nest without end.
    const deepest = own.length > 2 && own.slice(-3).every((id) => id === null)
    if (!divided && !deepest)
      divided = divide(
        part.nodes,
        level + 1,
        own,
        hub === undefined ? hubs : new Set(hubs).add(hub)
      )
    groups[position] = Object.freeze({
      ...group,
      nodeIds: Object.freeze(
        divided ? [] : part.nodes.map((index) => nodes[index].id)
      )
    })
  }
  divide(
    nodes.map((_, index) => index),
    0,
    [],
    new Set()
  )
  return Object.freeze({
    groups: Object.freeze(groups),
    defaultCollapsedGroupIds: Object.freeze(groups.map(({ id }) => id))
  })
}

function invalid(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid overview ${field}.`
    }
  ])
}

/** The node with the most edges inside, unless a group around has its name. */
function findHub(
  members: readonly number[],
  { offsets, targets }: Arcs,
  used: ReadonlySet<number>
): number {
  const inside = new Set(members)
  let hub = members[0]
  let most = -1
  for (const node of members) {
    if (used.has(node)) continue
    let count = 0
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1)
      if (inside.has(targets[i])) count += 1
    if (count > most) {
      hub = node
      most = count
    }
  }
  return hub
}

/** The largest groups, and the others together in one. */
function divideByName(
  members: readonly number[],
  read: (index: number) => string | null | undefined,
  maxGroups: number
): Part[] {
  const named = new Map<string, number[]>()
  const nameless: number[] = []
  for (const index of members) {
    const name = read(index)
    const list = name ? named.get(name) : nameless
    if (list) list.push(index)
    else named.set(name!, [index])
  }
  const parts: Part[] = [...named]
    .map(([name, nodes]) => ({ name, nodes }))
    .sort((a, b) => b.nodes.length - a.nodes.length)
  const fits = parts.length + (nameless.length > 0 ? 1 : 0) <= maxGroups
  if (fits)
    return nameless.length > 0
      ? [...parts, { rest: true, nodes: nameless }]
      : parts
  const rest = parts.splice(maxGroups - 1)
  const smallest = rest.splice(maxGroups - 1)
  const last = [...smallest.flatMap(({ nodes }) => nodes), ...nameless]
  return [
    ...parts,
    {
      rest: true,
      nodes: [],
      parts: last.length > 0 ? [...rest, { rest: true, nodes: last }] : rest
    }
  ]
}

/** Groups with many edges inside. Small ones join the one they belong to most. */
function divideByEdges(
  members: readonly number[],
  { offsets, targets }: Arcs,
  maxGroups: number
): Part[] {
  const local = new Map(members.map((node, index) => [node, index]))
  const ends: number[] = []
  members.forEach((node, index) => {
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
      const target = local.get(targets[i])
      // Both directions are listed. A loop connects nothing.
      if (target !== undefined && target > index) ends.push(index, target)
    }
  })
  const found = findGroups(members.length, ends)
  const lists: number[][] = []
  const numbers = new Map<number, number>()
  members.forEach((node, index) => {
    const number = numbers.get(found[index])
    if (number !== undefined) lists[number].push(node)
    else {
      numbers.set(found[index], lists.length)
      lists.push([node])
    }
  })
  const links = lists.map(() => new Map<number, number>())
  const degrees = new Float64Array(lists.length)
  for (let i = 0; i < ends.length; i += 2) {
    const a = numbers.get(found[ends[i]])!
    const b = numbers.get(found[ends[i + 1]])!
    degrees[a] += 1
    degrees[b] += 1
    if (a === b) continue
    links[a].set(b, (links[a].get(b) ?? 0) + 1)
    links[b].set(a, (links[b].get(a) ?? 0) + 1)
  }

  const rest: number[] = []
  // Buckets by size give the smallest group without a search through all.
  const bySize = new Map<number, number[]>()
  const file = (group: number) => {
    const size = lists[group].length
    const bucket = bySize.get(size)
    if (bucket) bucket.push(group)
    else bySize.set(size, [group])
  }
  lists.forEach((_, group) => file(group))
  let left = lists.length
  const fits = () => left + (rest.length > 0 ? 1 : 0) <= maxGroups
  for (let size = 1; size < MIN_SIZE || !fits(); size += 1) {
    for (const group of bySize.get(size) ?? []) {
      if (lists[group].length !== size) continue
      if (size >= MIN_SIZE && fits()) break
      let best = -1
      let most = -Infinity
      // A large group has many edges to everything. What counts is how many
      // more there are than chance would give, or it would swallow the rest.
      for (const [neighbor, count] of links[group]) {
        const chance = (degrees[group] * degrees[neighbor]) / ends.length
        if (count - chance <= most) continue
        best = neighbor
        most = count - chance
      }
      const target = best === -1 ? rest : lists[best]
      for (const node of lists[group]) target.push(node)
      lists[group] = []
      left -= 1
      if (best === -1) continue
      degrees[best] += degrees[group]
      for (const [neighbor, count] of links[group]) {
        links[neighbor].delete(group)
        if (neighbor === best) continue
        const sum = (links[best].get(neighbor) ?? 0) + count
        links[best].set(neighbor, sum)
        links[neighbor].set(best, sum)
      }
      file(best)
    }
  }
  const parts: Part[] = lists
    .filter((nodes) => nodes.length > 0)
    // Sorting is stable, so equal sizes keep the order of the graph.
    .sort((a, b) => b.length - a.length)
    .map((nodes) => ({ nodes }))
  return rest.length > 0 ? [...parts, { rest: true, nodes: rest }] : parts
}
