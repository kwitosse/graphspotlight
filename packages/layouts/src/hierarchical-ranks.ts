import type { graphlib } from '@dagrejs/dagre'

import { isDue, runAtOnce, type Work } from './slices.js'

/** What the rank of a node depends on besides its edges. */
export interface RankRules {
  /** Whether a key belongs to the graph itself. Dagre adds more nodes. */
  readonly isNode: (key: string) => boolean
  readonly layerOf: (key: string) => string
  readonly first: string | undefined
  readonly last: string | undefined
}

/**
 * Gives every node of a connected graph without cycles a rank, so that edges
 * have at least their `minlen` and are as short as possible by weight.
 *
 * Dagre finds the same with the same method, network simplex. It computes all
 * values of its spanning tree again after every step, by looking up edges in
 * objects. With groups, that takes many seconds for 1,000 nodes. Here one walk
 * over the nodes is enough for a step.
 */
export function* rankInTurns(graph: graphlib.Graph, rules?: RankRules): Work {
  /** Nodes that have to share a rank count as one. */
  const keyOf = (key: string): string =>
    rules?.isNode(key) ? rules.layerOf(key) : key
  const allKeys: readonly string[] = graph.nodes()
  const keys = [...new Set(allKeys.map(keyOf))]
  const count = keys.length
  const indexes = new Map(keys.map((key, index) => [key, index]))
  const from: number[] = []
  const to: number[] = []
  const minLength: number[] = []
  /** Weight that leaves a node minus weight that enters it. */
  const flow = new Float64Array(count)
  const edgesOf = keys.map((): number[] => [])
  for (const key of graph.edges()) {
    const { weight, minlen }: { weight: number; minlen: number } =
      graph.edge(key)
    connect(
      indexes.get(keyOf(key.v))!,
      indexes.get(keyOf(key.w))!,
      weight,
      minlen
    )
  }
  if (rules !== undefined) {
    const first = indexes.get(rules.first ?? '')
    const last = indexes.get(rules.last ?? '')
    keys.forEach((key, index) => {
      if (!rules.isNode(key)) return
      if (first !== undefined && index !== first && index !== last)
        connect(first, index, 0, 0)
      if (last !== undefined && index !== last && index !== first)
        connect(index, last, 0, 0)
    })
    // Dagre doubles all lengths, and groups multiply them once more.
    if (first !== undefined && last !== undefined)
      connect(first, last, 0, 2 * (graph.graph().nodeRankFactor ?? 1))
  }

  function connect(
    source: number,
    target: number,
    weight: number,
    minlen: number
  ): void {
    const edge = from.length
    from.push(source)
    to.push(target)
    minLength.push(minlen)
    flow[source] += weight
    flow[target] -= weight
    edgesOf[source].push(edge)
    edgesOf[target].push(edge)
  }

  const rank = longestPaths()
  const slack = (edge: number): number =>
    rank[to[edge]] - rank[from[edge]] - minLength[edge]

  // The spanning tree. All its edges have no slack.
  const treeEdgesOf = keys.map((): number[] => [])
  yield* growTree()

  const walk = new Int32Array(count)
  /** Place of a node in the walk. Its subtree follows, up to its end. */
  const start = new Int32Array(count)
  const end = new Int32Array(count)
  const edgeToParent = new Int32Array(count)
  const outflow = new Float64Array(count)
  let idleSteps = 0
  for (;;) {
    if (isDue()) yield
    walkTree()
    // The steepest step usually needs the fewest steps. After many steps that
    // move nothing, only the first one is sure not to run in a circle.
    const careful = idleSteps > count
    let child = -1
    let steepest = 0
    for (let node = 0; node < count; node++) {
      const edge = edgeToParent[node]
      if (edge < 0) continue
      const gain = from[edge] === node ? -outflow[node] : outflow[node]
      if (careful) {
        if (gain > 0 && (child < 0 || edge < edgeToParent[child])) child = node
      } else if (gain > steepest) {
        steepest = gain
        child = node
      }
    }
    if (child < 0) break

    const leaving = edgeToParent[child]
    const upward = from[leaving] === child
    const inside = (node: number): boolean =>
      start[node] >= start[child] && start[node] < end[child]
    let entering = -1
    let smallest = Infinity
    for (let edge = 0; edge < from.length; edge++) {
      // It has to connect both sides in the opposite direction.
      const [near, far] = upward ? [to, from] : [from, to]
      if (!inside(near[edge]) || inside(far[edge])) continue
      const room = slack(edge)
      if (room < smallest) {
        smallest = room
        entering = edge
      }
    }
    if (entering < 0) break
    idleSteps = smallest > 0 ? 0 : idleSteps + 1
    for (let at = start[child]; at < end[child]; at++)
      rank[walk[at]] += upward ? -smallest : smallest
    for (const node of [from[leaving], to[leaving]])
      treeEdgesOf[node].splice(treeEdgesOf[node].indexOf(leaving), 1)
    treeEdgesOf[from[entering]].push(entering)
    treeEdgesOf[to[entering]].push(entering)
  }
  for (const key of allKeys)
    graph.node(key).rank = rank[indexes.get(keyOf(key))!]

  /** Ranks that keep every edge long enough, counted back from the ends. */
  function longestPaths(): Float64Array {
    const ranks = new Float64Array(count)
    const waiting = new Int32Array(count)
    for (const source of from) waiting[source]++
    const ready = keys.map((_, index) => index).filter((node) => !waiting[node])
    for (const node of ready)
      for (const edge of edgesOf[node]) {
        const source = from[edge]
        if (source === node) continue
        ranks[source] = Math.min(ranks[source], ranks[node] - minLength[edge])
        if (--waiting[source] === 0) ready.push(source)
      }
    return ranks
  }

  /** Connects all nodes. Moves the tree so far to reach the closest node. */
  function* growTree(): Work {
    const reached = new Uint8Array(count)
    const members: number[] = []
    const add = (first: number): void => {
      reached[first] = 1
      const open = [first]
      while (open.length > 0) {
        const node = open.pop()!
        members.push(node)
        for (const edge of edgesOf[node]) {
          const other = from[edge] === node ? to[edge] : from[edge]
          if (reached[other] || slack(edge) !== 0) continue
          reached[other] = 1
          treeEdgesOf[node].push(edge)
          treeEdgesOf[other].push(edge)
          open.push(other)
        }
      }
    }
    add(0)
    while (members.length < count) {
      if (isDue()) yield
      let closest = -1
      for (let edge = 0; edge < from.length; edge++)
        if (
          reached[from[edge]] !== reached[to[edge]] &&
          (closest < 0 || slack(edge) < slack(closest))
        )
          closest = edge
      if (closest < 0) throw new Error('The graph to rank is not connected.')
      const sourceReached = reached[from[closest]] === 1
      const by = sourceReached ? slack(closest) : -slack(closest)
      for (const node of members) rank[node] += by
      treeEdgesOf[from[closest]].push(closest)
      treeEdgesOf[to[closest]].push(closest)
      add(sourceReached ? to[closest] : from[closest])
    }
  }

  /** Visits the tree from its root and sums up the flow of every subtree. */
  function walkTree(): void {
    edgeToParent[0] = -1
    const open = [0]
    let visited = 0
    while (open.length > 0) {
      const node = open.pop()!
      start[node] = visited
      walk[visited++] = node
      for (const edge of treeEdgesOf[node]) {
        if (edge === edgeToParent[node]) continue
        const child = from[edge] === node ? to[edge] : from[edge]
        edgeToParent[child] = edge
        open.push(child)
      }
    }
    outflow.set(flow)
    end.fill(0)
    for (let at = count - 1; at >= 0; at--) {
      const node = walk[at]
      end[node] = Math.max(end[node], at + 1)
      const edge = edgeToParent[node]
      if (edge < 0) continue
      const parent = from[edge] === node ? to[edge] : from[edge]
      outflow[parent] += outflow[node]
      end[parent] = Math.max(end[parent], end[node])
    }
  }
}

/** Gives the nodes their ranks without a break, as Dagre needs it. */
export function rankNodes(graph: graphlib.Graph, rules?: RankRules): void {
  runAtOnce(rankInTurns(graph, rules))
}
