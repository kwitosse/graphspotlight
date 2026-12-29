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
export function* rankInTurns(
  graph: graphlib.Graph,
  rules?: RankRules,
  /** Ranks that keep all edges long enough, for a graph with cycles. */
  start?: (key: string) => number
): Work {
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

  const rank = start ? Float64Array.from(keys, start) : longestPaths()
  const slack = (edge: number): number =>
    rank[to[edge]] - rank[from[edge]] - minLength[edge]

  // The spanning tree. All its edges have no slack.
  const treeEdgesOf = keys.map((): number[] => [])
  yield* growTree()

  const edgeToParent = new Int32Array(count).fill(-1)
  const parent = new Int32Array(count).fill(-1)
  // The children of a node, linked to each other.
  const firstChild = new Int32Array(count).fill(-1)
  const nextChild = new Int32Array(count).fill(-1)
  const previousChild = new Int32Array(count).fill(-1)
  // The edges that begin or end at a node, all in one list.
  const starting = listEdges(count, from)
  const ending = listEdges(count, to)
  /** What flows out of the subtree of a node. */
  const outflow = new Float64Array(count)
  /** Marks the subtree of the current step. */
  const mark = new Int32Array(count)
  const subtree = new Int32Array(count)
  // The steepest step of each block of nodes. Few blocks change in a step.
  const best = new Int32Array(Math.ceil(count / BLOCK))
  const bestGain = new Float64Array(best.length)
  const isStale = new Uint8Array(best.length)
  hangUp()
  let idleSteps = 0
  for (let step = 1; ; step++) {
    if (isDue()) yield
    // Sums of fractions drift a little when they only change step by step.
    if (step % FRESH_SUMS_AFTER === 0) sumUp()
    // The steepest step usually needs the fewest steps. After many steps that
    // move nothing, only the first one is sure not to run in a circle.
    const careful = idleSteps > count
    let child = -1
    let steepest = 0
    if (careful) {
      for (let node = 0; node < count; node++)
        if (
          gainOf(node) > 0 &&
          (child < 0 || edgeToParent[node] < edgeToParent[child])
        )
          child = node
    } else
      for (let block = 0; block < best.length; block++) {
        if (isStale[block]) readBlock(block)
        if (bestGain[block] <= steepest) continue
        steepest = bestGain[block]
        child = best[block]
      }
    if (child < 0) break

    const leaving = edgeToParent[child]
    const upward = from[leaving] === child
    // It has to connect both sides in the opposite direction.
    const [near, far] = upward ? [to, from] : [from, to]
    let size = 0
    mark[child] = step
    subtree[size++] = child
    for (let at = 0; at < size; at++)
      for (
        let below = firstChild[subtree[at]];
        below >= 0;
        below = nextChild[below]
      ) {
        mark[below] = step
        subtree[size++] = below
      }
    const { offsets, edges } = upward ? ending : starting
    let entering = -1
    let smallest = Infinity
    for (let at = 0; at < size; at++) {
      const node = subtree[at]
      for (let place = offsets[node]; place < offsets[node + 1]; place++) {
        const edge = edges[place]
        if (mark[far[edge]] === step) continue
        const room = slack(edge)
        if (room < smallest || (room === smallest && edge < entering)) {
          smallest = room
          entering = edge
        }
      }
    }
    if (entering < 0) break
    idleSteps = smallest > 0 ? 0 : idleSteps + 1
    if (smallest > 0)
      for (let at = 0; at < size; at++)
        rank[subtree[at]] += upward ? -smallest : smallest
    hangElsewhere(child, near[entering], far[entering], entering)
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
    /** Edges that leave the tree and edges that enter it, by their slack. */
    const leaves = createEdgeQueue(from.length)
    const enters = createEdgeQueue(from.length)
    // The whole tree moves at once: the ranks of its nodes are without `moved`.
    let moved = 0
    let size = 0
    const add = (first: number): void => {
      reached[first] = 1
      const open = [first]
      while (open.length > 0) {
        const node = open.pop()!
        size++
        for (const edge of edgesOf[node]) {
          const isSource = from[edge] === node
          const other = isSource ? to[edge] : from[edge]
          if (reached[other]) continue
          // Both nodes still have their real rank.
          const room = slack(edge)
          if (room !== 0) {
            if (isSource) leaves.add(edge, room + moved)
            else enters.add(edge, room - moved)
            continue
          }
          reached[other] = 1
          treeEdgesOf[node].push(edge)
          treeEdgesOf[other].push(edge)
          open.push(other)
        }
        rank[node] -= moved
      }
    }
    const isInside = (edge: number): boolean =>
      reached[from[edge]] === 1 && reached[to[edge]] === 1
    add(0)
    while (size < count) {
      if (isDue()) yield
      while (leaves.size() > 0 && isInside(leaves.first())) leaves.removeFirst()
      while (enters.size() > 0 && isInside(enters.first())) enters.removeFirst()
      const ahead = leaves.size() > 0 ? leaves.least() - moved : Infinity
      const behind = enters.size() > 0 ? enters.least() + moved : Infinity
      if (ahead === Infinity && behind === Infinity)
        throw new Error('The graph to rank is not connected.')
      const isAhead =
        ahead < behind || (ahead === behind && leaves.first() < enters.first())
      const closest = isAhead ? leaves.first() : enters.first()
      moved += isAhead ? ahead : -behind
      treeEdgesOf[from[closest]].push(closest)
      treeEdgesOf[to[closest]].push(closest)
      add(isAhead ? to[closest] : from[closest])
    }
    for (let node = 0; node < count; node++) rank[node] += moved
  }

  /** How much shorter all edges get when the subtree of a node moves. */
  function gainOf(node: number): number {
    const edge = edgeToParent[node]
    if (edge < 0) return 0
    return from[edge] === node ? -outflow[node] : outflow[node]
  }

  function readBlock(block: number): void {
    isStale[block] = 0
    bestGain[block] = 0
    const last = Math.min(count, (block + 1) * BLOCK)
    for (let node = block * BLOCK; node < last; node++) {
      const gain = gainOf(node)
      if (gain <= bestGain[block]) continue
      bestGain[block] = gain
      best[block] = node
    }
  }

  /** Hangs the whole tree on the first node. */
  function hangUp(): void {
    subtree[0] = 0
    let visited = 1
    for (let at = 0; at < count; at++) {
      const node = subtree[at]
      for (const edge of treeEdgesOf[node]) {
        if (edge === edgeToParent[node]) continue
        const child = from[edge] === node ? to[edge] : from[edge]
        edgeToParent[child] = edge
        attach(child, node)
        subtree[visited++] = child
      }
    }
    sumUp()
  }

  /** Sums up the flow of every subtree. */
  function sumUp(): void {
    subtree[0] = 0
    let visited = 1
    for (let at = 0; at < visited; at++)
      for (
        let child = firstChild[subtree[at]];
        child >= 0;
        child = nextChild[child]
      )
        subtree[visited++] = child
    isStale.fill(1)
    outflow.set(flow)
    for (let at = count - 1; at > 0; at--) {
      const node = subtree[at]
      outflow[parent[node]] += outflow[node]
    }
  }

  function change(node: number, value: number): void {
    outflow[node] = value
    isStale[(node / BLOCK) | 0] = 1
  }

  function attach(node: number, above: number): void {
    const next = firstChild[above]
    parent[node] = above
    previousChild[node] = -1
    nextChild[node] = next
    if (next >= 0) previousChild[next] = node
    firstChild[above] = node
  }

  function detach(node: number): void {
    const before = previousChild[node]
    const after = nextChild[node]
    if (before >= 0) nextChild[before] = after
    else firstChild[parent[node]] = after
    if (after >= 0) previousChild[after] = before
  }

  /**
   * Takes a subtree off its parent and hangs it on another node, by its node
   * `inner`. Only the way between both places changes.
   */
  function hangElsewhere(
    top: number,
    inner: number,
    outer: number,
    edge: number
  ): void {
    const all = outflow[top]
    for (let node = parent[top]; node >= 0; node = parent[node])
      change(node, outflow[node] - all)
    for (let node = outer; node >= 0; node = parent[node])
      change(node, outflow[node] + all)
    // Between the two nodes, parents become children.
    let node = inner
    let above = outer
    let way = edge
    let below = 0
    for (;;) {
      const next = parent[node]
      const old = edgeToParent[node]
      const own = outflow[node]
      detach(node)
      attach(node, above)
      edgeToParent[node] = way
      change(node, all - below)
      if (node === top) break
      above = node
      way = old
      below = own
      node = next
    }
  }
}

/** Edges by the node at one of their ends. */
function listEdges(count: number, ends: readonly number[]) {
  const offsets = new Int32Array(count + 1)
  for (const node of ends) offsets[node + 1]++
  for (let node = 0; node < count; node++) offsets[node + 1] += offsets[node]
  const next = offsets.slice(0, count)
  const edges = new Int32Array(ends.length)
  ends.forEach((node, edge) => {
    edges[next[node]++] = edge
  })
  return { offsets, edges }
}

/** Nodes whose steepest step is found together. */
const BLOCK = 128

/** Steps after which the flows are summed up again. */
const FRESH_SUMS_AFTER = 4_096

/** Edges by a value, then by their number. The least one is first. */
function createEdgeQueue(room: number) {
  const values = new Float64Array(room)
  const heap: number[] = []
  const isBefore = (a: number, b: number) =>
    values[a] < values[b] || (values[a] === values[b] && a < b)
  return {
    size: () => heap.length,
    first: () => heap[0],
    least: () => values[heap[0]],
    add(edge: number, value: number): void {
      values[edge] = value
      let at = heap.length
      while (at > 0) {
        const parent = (at - 1) >> 1
        if (!isBefore(edge, heap[parent])) break
        heap[at] = heap[parent]
        at = parent
      }
      heap[at] = edge
    },
    removeFirst(): void {
      const edge = heap.pop()!
      if (heap.length === 0) return
      let at = 0
      for (;;) {
        let child = 2 * at + 1
        if (child >= heap.length) break
        if (child + 1 < heap.length && isBefore(heap[child + 1], heap[child]))
          child++
        if (!isBefore(heap[child], edge)) break
        heap[at] = heap[child]
        at = child
      }
      heap[at] = edge
    }
  }
}

/** Gives the nodes their ranks without a break, as Dagre needs it. */
export function rankNodes(graph: graphlib.Graph, rules?: RankRules): void {
  runAtOnce(rankInTurns(graph, rules))
}
