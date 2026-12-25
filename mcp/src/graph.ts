/** The graph that the assistant, the server and the view share. */
export const LAYOUTS = ['force', 'layers', 'rings', 'circle', 'grid'] as const
export const DIRECTIONS = ['TB', 'BT', 'LR', 'RL'] as const
const MAX_LISTED = 80
export const LIMITS = { nodes: 2_000, edges: 6_000 }

export type LayoutName = (typeof LAYOUTS)[number]
export type Direction = (typeof DIRECTIONS)[number]
export type Positions = Record<string, readonly [number, number]>

export interface GraphNode {
  id: string
  label?: string
  group?: string
  size?: number
  details?: string
}

export interface GraphEdge {
  source: string
  target: string
  label?: string
  group?: string
  weight?: number
}

export interface Graph {
  title: string
  layout: LayoutName
  direction: Direction
  directed: boolean
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** IDs of nodes that are selected when the graph appears. */
  highlight: string[]
}

/** What the server hands to the view, as the hidden part of a tool result. */
export interface Payload {
  id: string
  graph: Graph
  positions?: Positions
}

/** Key in `_meta` of a tool result. Hosts pass it to the view, not the model. */
export const META_KEY = 'graphspotlight.dev/graph'

export interface Changes {
  title?: string | undefined
  layout?: LayoutName | undefined
  direction?: Direction | undefined
  set_nodes?: unknown
  add_edges?: unknown
  remove_nodes?: unknown
  remove_edges?: unknown
  highlight?: unknown
}

type Row = Record<string, unknown>

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string | undefined => {
  const result =
    typeof value === 'string'
      ? value.trim()
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : ''
  return result || undefined
}
const number = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined

function oneOf<T extends string>(
  values: readonly T[],
  value: unknown,
  fallback: T
): T {
  return values.includes(value as T) ? (value as T) : fallback
}

function defined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as T
}

function readNode(value: unknown): GraphNode | undefined {
  if (!isRow(value)) return undefined
  const id = text(value.id)
  if (!id) return undefined
  return defined({
    id,
    label: text(value.label),
    group: text(value.group),
    size: number(value.size),
    details: text(value.details)
  }) as GraphNode
}

function readEdge(value: unknown): GraphEdge | undefined {
  if (!isRow(value)) return undefined
  const source = text(value.source)
  const target = text(value.target)
  if (!source || !target) return undefined
  return defined({
    source,
    target,
    label: text(value.label),
    group: text(value.group),
    weight: number(value.weight)
  }) as GraphEdge
}

const present = <T>(value: T | undefined): value is T => value !== undefined
const ids = (value: unknown) => list(value).map(text).filter(present)

/** Later entries complete earlier ones, and edges create missing nodes. */
function collect(nodes: Iterable<GraphNode>, edges: readonly GraphEdge[]) {
  const known = new Map<string, GraphNode>()
  for (const node of nodes)
    known.set(node.id, { ...known.get(node.id), ...node })
  for (const { source, target } of edges)
    for (const id of [source, target]) if (!known.has(id)) known.set(id, { id })
  return [...known.values()]
}

/**
 * Reads the arguments of `show_graph`. Never throws, because the view also
 * reads arguments that the assistant is still writing.
 */
export function readGraph(input: unknown): Graph {
  const value = isRow(input) ? input : {}
  const edges = list(value.edges).map(readEdge).filter(present)
  const nodes = collect(list(value.nodes).map(readNode).filter(present), edges)
  const known = new Set(nodes.map(({ id }) => id))
  return {
    title: text(value.title) ?? 'Graph',
    layout: oneOf(LAYOUTS, value.layout, 'force'),
    direction: oneOf(DIRECTIONS, value.direction, 'TB'),
    directed: value.directed !== false,
    nodes,
    edges,
    highlight: ids(value.highlight).filter((id) => known.has(id))
  }
}

/** Names marks that lead nowhere, so that the assistant can correct them. */
export function unknownMarks(graph: Graph, highlight: unknown): string[] {
  const known = new Set(graph.nodes.map(({ id }) => id))
  const missing = ids(highlight).filter((id) => !known.has(id))
  return missing.length > 0
    ? [`Not marked, because there is no such node: ${names(missing)}.`]
    : []
}

/** The last entry of an unfinished list can still be cut off. */
export function readPartialGraph(input: unknown): Graph {
  const value = isRow(input) ? { ...input } : {}
  delete value.highlight
  if (list(value.edges).length > 0) value.edges = list(value.edges).slice(0, -1)
  else value.nodes = list(value.nodes).slice(0, -1)
  return readGraph(value)
}

/** Applies the arguments of `update_graph` and names what was not found. */
export function changeGraph(
  graph: Graph,
  changes: Changes
): { graph: Graph; notes: string[] } {
  const notes: string[] = []
  const known = new Set(graph.nodes.map(({ id }) => id))
  const removed = new Set(ids(changes.remove_nodes))
  const unknown = [...removed].filter((id) => !known.has(id))
  if (unknown.length > 0)
    notes.push(`Not removed, because there is no such node: ${names(unknown)}.`)

  let edges = graph.edges.filter(
    ({ source, target }) => !removed.has(source) && !removed.has(target)
  )
  for (const edge of list(changes.remove_edges).map(readEdge).filter(present)) {
    const rest = edges.filter(
      ({ source, target, label }) =>
        source !== edge.source ||
        target !== edge.target ||
        (edge.label !== undefined && label !== edge.label)
    )
    if (rest.length === edges.length)
      notes.push(
        `Not removed, because there is no such edge: ${edge.source} to ${edge.target}.`
      )
    edges = rest
  }
  edges = [...edges, ...list(changes.add_edges).map(readEdge).filter(present)]
  const nodes = collect(
    [
      ...graph.nodes.filter(({ id }) => !removed.has(id)),
      ...list(changes.set_nodes).map(readNode).filter(present)
    ],
    edges
  )
  const now = new Set(nodes.map(({ id }) => id))
  const highlight = Array.isArray(changes.highlight)
    ? ids(changes.highlight).filter((id) => now.has(id))
    : // What is new is what the user looks for.
      nodes.map(({ id }) => id).filter((id) => !known.has(id))
  const next = {
    ...graph,
    title: text(changes.title) ?? graph.title,
    layout: oneOf(LAYOUTS, changes.layout, graph.layout),
    direction: oneOf(DIRECTIONS, changes.direction, graph.direction),
    nodes,
    edges,
    highlight
  }
  return {
    graph: next,
    notes: [...notes, ...unknownMarks(next, changes.highlight)]
  }
}

export type Follow = 'outgoing' | 'incoming' | 'both'

/** Answers what depends on what, also for graphs the assistant never read. */
export function followEdges(
  graph: Graph,
  start: string,
  { follow, steps, to }: { follow: Follow; steps: number; to?: string }
): string {
  const from = findNode(graph, start)
  const goal = to === undefined ? undefined : findNode(graph, to)
  const next = new Map<string, string[]>()
  const connect = (a: string, b: string) => {
    const others = next.get(a)
    if (others) others.push(b)
    else next.set(a, [b])
  }
  for (const { source, target } of graph.edges) {
    if (follow !== 'incoming') connect(source, target)
    if (follow !== 'outgoing') connect(target, source)
  }
  const before = new Map<string, string | undefined>([[from.id, undefined]])
  const levels: string[][] = []
  let level = [from.id]
  while (
    level.length > 0 &&
    levels.length < steps &&
    !before.has(goal?.id ?? '')
  ) {
    const reached: string[] = []
    for (const id of level)
      for (const other of next.get(id) ?? [])
        if (!before.has(other)) {
          before.set(other, id)
          reached.push(other)
        }
    if (reached.length > 0) levels.push(reached)
    level = reached
  }
  const words =
    follow === 'both' ? 'edges in both directions' : `${follow} edges`
  if (goal) {
    if (!before.has(goal.id))
      return `No path from ${from.id} to ${goal.id} along ${words}.`
    const path: string[] = []
    let id: string | undefined = goal.id
    while (id !== undefined) {
      path.unshift(id)
      id = before.get(id)
    }
    return `Shortest path along ${words}: ${path.join(' > ')}`
  }
  if (levels.length === 0) return `${from.id} has no ${words}.`
  return [
    `From ${from.id} along ${words} (node IDs, for example for highlight):`,
    ...levels.map(
      (reached, index) =>
        `${count(index + 1, 'step')} (${reached.length}): ${names(reached, 100)}`
    )
  ].join('\n')
}

function findNode({ nodes }: Graph, name: string): GraphNode {
  const wanted = name.trim().toLowerCase()
  const node =
    nodes.find(({ id }) => id === name.trim()) ??
    nodes.find(
      (node) =>
        node.id.toLowerCase() === wanted ||
        labelOf(node).toLowerCase() === wanted
    )
  if (node) return node
  const similar = nodes
    .filter((node) =>
      `${node.id} ${labelOf(node)}`.toLowerCase().includes(wanted)
    )
    .map(({ id }) => id)
  throw new Error(
    `There is no node "${name}".${similar.length > 0 ? ` Similar: ${names(similar)}.` : ''}`
  )
}

export const labelOf = ({ id, label }: GraphNode): string => label ?? id

function names(values: readonly string[], most = 10): string {
  const shown = values.slice(0, most).join(', ')
  return values.length > most
    ? `${shown} and ${values.length - most} more`
    : shown
}

/** Small graphs in full, so that the assistant can answer at once. */
export function listEdges({ nodes, edges, directed }: Graph): string {
  if (edges.length > MAX_LISTED)
    return `Node IDs, for example: ${names(nodes.map(({ id }) => id))}. Use follow_edges for questions about connections.`
  const arrow = directed ? ' -> ' : ' - '
  return `Edges: ${edges
    .map(
      ({ source, target, label }) =>
        `${source}${arrow}${target}${label ? ` (${label})` : ''}`
    )
    .join('; ')}`
}

const count = (value: number, one: string) =>
  `${value} ${value === 1 ? one : `${one}s`}`

/** What the assistant learns about a graph that it did not write itself. */
export function describeGraph({ nodes, edges, highlight }: Graph): string {
  const lines = [
    `${count(nodes.length, 'node')}, ${count(edges.length, 'edge')}.`
  ]
  const groups = new Map<string, number>()
  for (const { group } of nodes)
    if (group) groups.set(group, (groups.get(group) ?? 0) + 1)
  if (groups.size > 0)
    lines.push(
      `Groups: ${names(
        [...groups]
          .sort((a, b) => b[1] - a[1])
          .map(([group, size]) => `${group} (${size})`)
      )}.`
    )
  if (highlight.length > 0) lines.push(`Marked: ${names(highlight)}.`)
  const degrees = new Map<string, number>()
  for (const { source, target } of edges)
    for (const id of new Set([source, target]))
      degrees.set(id, (degrees.get(id) ?? 0) + 1)
  const ranked = nodes
    .map((node) => ({ name: labelOf(node), degree: degrees.get(node.id) ?? 0 }))
    .sort((a, b) => b.degree - a.degree)
  if (nodes.length > 12 && ranked[0]!.degree > 1)
    lines.push(
      `Most connected: ${ranked
        .slice(0, 5)
        .map(({ name, degree }) => `${name} (${degree})`)
        .join(', ')}.`
    )
  const alone = ranked.filter(({ degree }) => degree === 0)
  if (alone.length > 0 && edges.length > 0)
    lines.push(`Without any edge: ${names(alone.map(({ name }) => name))}.`)
  return lines.join(' ')
}
