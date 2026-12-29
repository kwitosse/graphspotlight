import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import { invalid, positiveInteger } from './paths-and-flows.js'
import { runAtOnce, runInSlices, STEPS_IN_ONE_GO, type Work } from './slices.js'
import { readTopologyInTurns, type Topology } from './topology.js'

/** One node of a pattern. A different node of the graph takes each place. */
export interface GraphPatternNode<NodeData = unknown> {
  /** Names the node for the edges of the pattern. */
  readonly id: string
  /** Which nodes fit. Without it, all do. */
  readonly where?: (node: GraphNode<NodeData>) => boolean
}

/** An edge between two nodes of a pattern. */
export interface GraphPatternEdge<EdgeData = unknown> {
  readonly source: string
  readonly target: string
  /**
   * `false` also takes edges from the target to the source. Defaults to true.
   * Edges of the graph without a direction always fit both ways.
   */
  readonly directed?: boolean
  /** Which edges fit. Without it, all do. */
  readonly where?: (edge: GraphEdge<EdgeData>) => boolean
  /** Only places without such an edge count. */
  readonly absent?: boolean
}

/**
 * A small graph with conditions, for example two people and an address that both
 * live at. Its nodes must be connected.
 */
export interface GraphPattern<NodeData = unknown, EdgeData = unknown> {
  readonly nodes: readonly GraphPatternNode<NodeData>[]
  readonly edges: readonly GraphPatternEdge<EdgeData>[]
}

export interface FindPatternOptions {
  /** Most places to return. Defaults to 1000. */
  readonly maxMatches?: number
  /**
   * Work to spend, in looks at a node or an edge. Defaults to 20000000, about a
   * second.
   */
  readonly maxSteps?: number
}

/** A place in the graph that fits a pattern. */
export interface PatternMatch {
  /** One node for each node of the pattern, in the same order. */
  readonly nodeIds: readonly GraphId[]
  /** All edges that fit an edge of the pattern between these nodes. */
  readonly edgeIds: readonly GraphId[]
}

export interface FindPatternResult {
  readonly matches: readonly PatternMatch[]
  /**
   * `complete`: these are all places. `matches`: there are more than
   * `maxMatches`. `steps`: the work ended the search, and there can be more.
   */
  readonly status: 'complete' | 'matches' | 'steps'
  /** Looks at a node or an edge. */
  readonly steps: number
}

/** Larger patterns take long and are hard to read. */
const MAX_PATTERN_NODES = 16

/**
 * Finds all places in a graph that fit a small pattern, for example two people
 * who share an address and an account. More edges than in the pattern do no harm.
 *
 * The same set of nodes counts once, also when it fits in several ways. An
 * invalid pattern throws, for example one in two separate parts. A long search
 * keeps the page busy. Use `findPatternInSlices` there, or a worker.
 */
export function findPattern<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  pattern: GraphPattern<N, E>,
  options: FindPatternOptions = {}
): FindPatternResult {
  return runAtOnce(searchPattern(graph, pattern, options))
}

/**
 * The same places as `findPattern`, found in short slices. The page reacts to
 * input and draws in between. An aborted `signal` rejects with its reason.
 */
export async function findPatternInSlices<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  pattern: GraphPattern<N, E>,
  options: FindPatternOptions & {
    readonly signal?: AbortSignal | undefined
  } = {}
): Promise<FindPatternResult> {
  return runInSlices(searchPattern(graph, pattern, options), options.signal)
}

/** An edge of the pattern, seen from the node that is placed later. */
interface Link {
  /** The other end, which has its place already. */
  readonly other: number
  readonly edges: readonly {
    /** Whether an edge from the later node to the other one fits. */
    readonly out: boolean
    readonly in: boolean
    readonly fits: ((edge: number) => boolean) | null
  }[]
}

/** Neighbors of every node by their position, so that a pair is found fast. */
interface Rows {
  readonly offsets: Int32Array
  readonly targets: Int32Array
  readonly edges: Int32Array
}

export function* searchPattern<N, E>(
  graph: GraphSnapshot<N, E>,
  pattern: GraphPattern<N, E>,
  options: FindPatternOptions
): Work<FindPatternResult> {
  const maxMatches = positiveInteger(options.maxMatches, 1_000, 'maxMatches')
  const maxSteps = positiveInteger(options.maxSteps, 20_000_000, 'maxSteps')
  const places = readPattern(pattern)
  const topology = yield* readTopologyInTurns(graph)
  const rows = yield* sortRows(topology)
  const { size, sources, targets } = topology
  const count = pattern.nodes.length
  let steps = 0

  // ---- Which nodes can take which place ----

  /** Most places have the same condition, so each is asked once for a node. */
  const fitting = new Map<unknown, Uint8Array>()
  for (const { where } of pattern.nodes) {
    if (fitting.has(where)) continue
    const fits = new Uint8Array(size)
    fitting.set(where, fits)
    for (let node = 0; node < size; node += 1) {
      if (node % STEPS_IN_ONE_GO === 0) yield
      if (!where || where(graph.nodes[node])) fits[node] = 1
    }
    if (where) steps += size
  }
  const fitsNode = pattern.nodes.map(({ where }) => fitting.get(where)!)
  const candidates = fitsNode.map((fits) =>
    fits.reduce((sum, value) => sum + value, 0)
  )

  /** 0: not asked yet, 1: fits, 2: does not. */
  const asked = new Map<unknown, Uint8Array>()
  const fitsEdge = ({ where }: GraphPatternEdge<E>) => {
    if (!where) return null
    let answers = asked.get(where)
    if (!answers) asked.set(where, (answers = new Uint8Array(sources.length)))
    const known = answers
    return (edge: number) =>
      (known[edge] ||= where(graph.edges[edge]) ? 1 : 2) === 1
  }

  // ---- The order of the places ----

  const order = orderPlaces(pattern, places, candidates)
  const rank = order.map((_, place) => order.indexOf(place))
  const linksOf = (absent: boolean) =>
    order.map((place, depth): readonly Link[] => {
      const byOther = new Map<number, Link['edges'][number][]>()
      for (const edge of pattern.edges) {
        if ((edge.absent === true) !== absent) continue
        const [source, target] = [
          places.get(edge.source)!,
          places.get(edge.target)!
        ]
        if (source !== place && target !== place) continue
        const other = source === place ? target : source
        if (rank[other] > depth) continue
        const isFree = edge.directed === false
        const list = byOther.get(other) ?? []
        byOther.set(other, list)
        list.push({
          out: isFree || source === place,
          in: isFree || target === place,
          fits: fitsEdge(edge)
        })
      }
      return [...byOther].map(([other, edges]) => ({ other, edges }))
    })
  const links = linksOf(false)
  const gaps = linksOf(true)
  /** In a pattern that looks the same turned around, one way is enough. */
  const smaller = findSymmetry(pattern, places, order)

  // ---- The search ----

  /** The node at each place of the pattern. */
  const taken = new Int32Array(count).fill(-1)

  const find = (list: Int32Array, value: number, from: number, to: number) => {
    let low = from
    let high = to
    while (low < high) {
      const middle = (low + high) >> 1
      if (list[middle] < value) low = middle + 1
      else high = middle
    }
    return low
  }
  /** The edges between two nodes, from the shorter of both rows. */
  function between(a: number, b: number): readonly number[] {
    const { offsets } = rows
    const isShort = offsets[a + 1] - offsets[a] <= offsets[b + 1] - offsets[b]
    const from = isShort ? a : b
    const to = isShort ? b : a
    const end = offsets[from + 1]
    const found: number[] = []
    let at = find(rows.targets, to, offsets[from], end)
    for (; at < end && rows.targets[at] === to; at += 1)
      found.push(rows.edges[at])
    steps += 1 + found.length
    return found
  }
  const fitsLink = (
    edge: number,
    node: number,
    link: Link['edges'][number]
  ) => {
    const isLoop = sources[edge] === targets[edge]
    const way = sources[edge] === node ? link.out : link.in
    return (
      (way || isLoop || !graph.edges[edge].directed) &&
      (link.fits === null || link.fits(edge))
    )
  }
  /** Whether each edge of the pattern finds an edge of its own. */
  function connects(node: number, { other, edges }: Link): boolean {
    const found = between(node, taken[other])
    if (found.length < edges.length) return false
    if (edges.length === 1)
      return found.some((edge) => fitsLink(edge, node, edges[0]))
    const owner = new Map<number, number>()
    const assign = (link: number, tried: Set<number>): boolean =>
      found.some((edge) => {
        if (tried.has(edge) || !fitsLink(edge, node, edges[link])) return false
        tried.add(edge)
        const before = owner.get(edge)
        if (before !== undefined && !assign(before, tried)) return false
        owner.set(edge, link)
        return true
      })
    return edges.every((_, link) => assign(link, new Set()))
  }
  function fits(node: number, depth: number): boolean {
    const place = order[depth]
    if (fitsNode[place][node] === 0) return false
    for (let i = 0; i < depth; i += 1)
      if (taken[order[i]] === node) return false
    for (const other of smaller[depth]) if (taken[other] > node) return false
    taken[place] = node
    return (
      links[depth].every((link) => connects(node, link)) &&
      gaps[depth].every(
        ({ other, edges }) =>
          !between(node, taken[other]).some((edge) =>
            edges.some((link) => fitsLink(edge, node, link))
          )
      )
    )
  }

  const matches: PatternMatch[] = []
  const known = new Set<string>()
  function toMatch(): PatternMatch {
    const edges = new Set<number>()
    links.forEach((list, depth) => {
      const node = taken[order[depth]]
      for (const { other, edges: own } of list)
        for (const edge of between(node, taken[other]))
          if (own.some((link) => fitsLink(edge, node, link))) edges.add(edge)
    })
    return Object.freeze({
      nodeIds: Object.freeze(Array.from(taken, (node) => graph.nodes[node].id)),
      edgeIds: Object.freeze(
        [...edges].sort((a, b) => a - b).map((edge) => graph.edges[edge].id)
      )
    })
  }

  // Each place goes through all nodes, or through the neighbors of one that is
  // there already.
  const starts = new Int32Array(count)
  const cursors = new Int32Array(count)
  const ends = new Int32Array(count)
  function enter(depth: number): void {
    if (depth === 0) {
      cursors[0] = 0
      ends[0] = size
      return
    }
    let fewest = Infinity
    for (const { other } of links[depth]) {
      if (other === order[depth]) continue
      const node = taken[other]
      const length = rows.offsets[node + 1] - rows.offsets[node]
      if (length >= fewest) continue
      fewest = length
      starts[depth] = cursors[depth] = rows.offsets[node]
      ends[depth] = rows.offsets[node + 1]
    }
  }

  let status: FindPatternResult['status'] = 'complete'
  let depth = 0
  enter(0)
  for (let turn = 0; depth >= 0; turn += 1) {
    if (turn % STEPS_IN_ONE_GO === 0) yield
    if (steps >= maxSteps) {
      status = 'steps'
      break
    }
    const at = cursors[depth]
    if (at >= ends[depth]) {
      depth -= 1
      continue
    }
    cursors[depth] += 1
    steps += 1
    const node = depth === 0 ? at : rows.targets[at]
    // Edges side by side lead to the same node.
    if (depth > 0 && at > starts[depth] && rows.targets[at - 1] === node)
      continue
    if (!fits(node, depth)) continue
    if (depth + 1 < count) {
      depth += 1
      enter(depth)
      continue
    }
    const key = Array.from(taken)
      .sort((a, b) => a - b)
      .join()
    if (known.has(key)) continue
    if (matches.length === maxMatches) {
      status = 'matches'
      break
    }
    known.add(key)
    matches.push(toMatch())
  }
  return Object.freeze({ matches: Object.freeze(matches), status, steps })
}

/** Checks the pattern and gives the position of each of its nodes. */
function readPattern({
  nodes,
  edges
}: GraphPattern<never, never>): ReadonlyMap<string, number> {
  const fail = (message: string) => invalid('pattern', message)
  if (nodes.length === 0) fail('A pattern needs at least one node.')
  if (nodes.length > MAX_PATTERN_NODES)
    fail(`A pattern can have up to ${MAX_PATTERN_NODES} nodes.`)
  const places = new Map<string, number>()
  nodes.forEach(({ id }, place) => {
    if (places.has(id)) fail(`Two nodes of the pattern have the ID "${id}".`)
    places.set(id, place)
  })
  for (const { source, target } of edges)
    for (const end of [source, target])
      if (!places.has(end))
        fail(
          `An edge of the pattern leads to "${end}", which is no node of it.`
        )
  const reached = new Set([nodes[0].id])
  for (const id of reached)
    for (const { source, target, absent } of edges)
      if (!absent)
        if (source === id) reached.add(target)
        else if (target === id) reached.add(source)
  const missing = nodes.find(({ id }) => !reached.has(id))
  if (missing)
    fail(
      `Nothing connects "${missing.id}" with "${nodes[0].id}" in the pattern. Search for separate parts one by one.`
    )
  return places
}

/**
 * Begins with the place that the fewest nodes can take. Then always comes the
 * one with the most edges to those before it, because it rules out the most.
 */
function orderPlaces(
  { edges }: GraphPattern<never, never>,
  places: ReadonlyMap<string, number>,
  candidates: readonly number[]
): readonly number[] {
  const neighbors = candidates.map(() => new Set<number>())
  for (const { source, target, absent } of edges) {
    if (absent) continue
    neighbors[places.get(source)!].add(places.get(target)!)
    neighbors[places.get(target)!].add(places.get(source)!)
  }
  const order: number[] = []
  const open = new Set(candidates.keys())
  while (open.size > 0) {
    let best = -1
    let mostLinks = -1
    for (const place of open) {
      const links = order.filter((other) => neighbors[place].has(other)).length
      if (order.length > 0 && links === 0) continue
      const isBetter =
        links !== mostLinks
          ? links > mostLinks
          : candidates[place] !== candidates[best]
            ? candidates[place] < candidates[best]
            : neighbors[place].size > neighbors[best].size
      if (!isBetter) continue
      best = place
      mostLinks = links
    }
    order.push(best)
    open.delete(best)
  }
  return order
}

/**
 * Finds places that can swap without a change of the pattern, such as the three
 * corners of a triangle. For each step of the order, these places must hold a
 * node that comes earlier in the graph. Each way around is then found once
 * (the method of Grochow and Kellis).
 */
function findSymmetry(
  { nodes, edges }: GraphPattern<never, never>,
  places: ReadonlyMap<string, number>,
  order: readonly number[]
): readonly (readonly number[])[] {
  const conditions = new Map<unknown, number>()
  const numberOf = (condition: unknown) => {
    if (!conditions.has(condition)) conditions.set(condition, conditions.size)
    return conditions.get(condition)!
  }
  const kinds = nodes.map(({ where }) => numberOf(where))
  /** All edges from one place to another, as a text. */
  const lines = nodes.map(() => nodes.map((): string[] => []))
  for (const { source, target, directed, where, absent } of edges) {
    const from = places.get(source)!
    const to = places.get(target)!
    const line = `${numberOf(where)}${absent ? '-' : '+'}`
    lines[from][to].push(line + (directed === false ? '=' : '>'))
    lines[to][from].push(line + (directed === false ? '=' : '<'))
  }
  const texts = lines.map((row) => row.map((list) => list.sort().join()))

  /** Whether the pattern looks the same with these places in the others. */
  const canTurn = (image: number[], used: Set<number>): boolean => {
    const step = image.length
    if (step === order.length) return true
    return order.some((place) => {
      if (used.has(place) || !matchesSoFar(image, place)) return false
      used.add(place)
      image.push(place)
      const isPossible = canTurn(image, used)
      image.pop()
      used.delete(place)
      return isPossible
    })
  }
  const matchesSoFar = (image: readonly number[], place: number) => {
    const own = order[image.length]
    return (
      kinds[own] === kinds[place] &&
      texts[own][own] === texts[place][place] &&
      image.every(
        (other, step) => texts[own][order[step]] === texts[place][other]
      )
    )
  }

  const smaller: number[][] = order.map(() => [])
  for (let step = 0; step < order.length; step += 1) {
    // Those before stay where they are.
    const image = order.slice(0, step)
    for (let later = step + 1; later < order.length; later += 1) {
      const place = order[later]
      if (!matchesSoFar(image, place)) continue
      if (canTurn([...image, place], new Set([...image, place])))
        smaller[later].push(order[step])
    }
  }
  return smaller
}

/** Every edge at both of its ends, and each row in the order of the nodes. */
function* sortRows({ size, sources, targets }: Topology): Work<Rows> {
  const offsets = new Int32Array(size + 1)
  for (let edge = 0; edge < sources.length; edge += 1) {
    if (edge % STEPS_IN_ONE_GO === 0) yield
    if (sources[edge] === -1) continue
    offsets[sources[edge] + 1] += 1
    if (sources[edge] !== targets[edge]) offsets[targets[edge] + 1] += 1
  }
  for (let node = 0; node < size; node += 1) offsets[node + 1] += offsets[node]
  const fill = function* (
    each: (put: (node: number, target: number, edge: number) => void) => Work
  ): Work<Rows> {
    const cursor = offsets.slice(0, size)
    const rowTargets = new Int32Array(offsets[size])
    const rowEdges = new Int32Array(offsets[size])
    yield* each((node, target, edge) => {
      const slot = cursor[node]++
      rowTargets[slot] = target
      rowEdges[slot] = edge
    })
    return { offsets, targets: rowTargets, edges: rowEdges }
  }
  const unsorted = yield* fill(function* (put) {
    for (let edge = 0; edge < sources.length; edge += 1) {
      if (edge % STEPS_IN_ONE_GO === 0) yield
      if (sources[edge] === -1) continue
      put(sources[edge], targets[edge], edge)
      if (sources[edge] !== targets[edge])
        put(targets[edge], sources[edge], edge)
    }
  })
  // Going through the nodes in order puts each into the rows of its neighbors.
  return yield* fill(function* (put) {
    for (let node = 0; node < size; node += 1) {
      if (node % STEPS_IN_ONE_GO === 0) yield
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1)
        put(unsorted.targets[i], node, unsorted.edges[i])
    }
  })
}
