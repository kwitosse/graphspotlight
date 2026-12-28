import type { GraphEdge, GraphNode } from '@graphspotlight/core'

import type { GraphNeighborhoodDirection } from './graph-neighborhood.js'

export interface PathSearch<EdgeData> {
  readonly nodes: readonly Pick<GraphNode, 'key'>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
  /** Keys of the nodes where a path may begin. Several stand for a group. */
  readonly starts: readonly string[]
  readonly ends: readonly string[]
  readonly direction: GraphNeighborhoodDirection
  /** Without it, every step costs 1. */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  readonly maxSteps: number
  readonly maxPaths: number
}

export interface FoundPath {
  readonly nodeKeys: readonly string[]
  /**
   * The edges of each step. Edges side by side that cost the same all belong to
   * it, and more expensive ones do not.
   */
  readonly steps: readonly (readonly string[])[]
  readonly weight: number
}

export interface PathSearchResult {
  /** The least weight first, then the fewest steps. */
  readonly paths: readonly FoundPath[]
  /** The fewest steps of any path, also beyond `maxSteps`. Null without one. */
  readonly fewestSteps: number | null
}

interface Arc {
  readonly to: number
  readonly cost: number
  readonly edgeKeys: readonly string[]
}

/** One way to reach a node. */
interface Label {
  readonly node: number
  readonly cost: number
  readonly steps: number
  readonly parent: Label | null
  readonly arc: Arc | null
}

interface Route {
  readonly nodes: readonly number[]
  readonly arcs: readonly Arc[]
  readonly cost: number
}

/** Keeps the search for alternatives short in a dense graph. */
const MAX_VISITS = 1_000_000

/**
 * Finds the best paths between two nodes, none of which visits a node twice.
 * Paths over other edges between the same nodes count as one path. Looks for
 * alternatives only as long as `MAX_VISITS` allows.
 */
export function searchPaths<EdgeData>({
  nodes,
  edges,
  starts,
  ends,
  direction,
  weight,
  maxSteps,
  maxPaths
}: PathSearch<EdgeData>): PathSearchResult {
  const count = nodes.length
  const places = new Map(nodes.map(({ key }, index) => [key, index]))
  const toPlaces = (keys: readonly string[]) =>
    new Set(keys.flatMap((key) => places.get(key) ?? []))
  const first = toPlaces(starts)
  const last = toPlaces(ends)
  // Two extra nodes lead to every start and away from every end.
  const source = count
  const target = count + 1
  const leaving = readArcs()
  const limit = maxSteps + 2

  const arriving: Arc[][] = leaving.map(() => [])
  leaving.forEach((arcs, from) => {
    for (const { to, cost, edgeKeys } of arcs)
      arriving[to]!.push({ to: from, cost, edgeKeys })
  })
  const rest = measure((arc) => arc.cost)
  // The two extra steps cost nothing, but they count.
  const hops = measure(() => 1)

  let visits = 0
  const routes: Route[] = []
  const candidates: Route[] = []
  const known = new Set<string>()
  const add = (route: Route | null) => {
    if (!route) return
    const key = route.nodes.join()
    if (known.has(key)) return
    known.add(key)
    candidates.push(route)
  }
  add(findRoute([source], [], new Set()))
  while (candidates.length > 0 && routes.length < maxPaths) {
    let best = 0
    candidates.forEach((route, index) => {
      const other = candidates[best]!
      if (
        route.cost < other.cost ||
        (route.cost === other.cost && route.nodes.length < other.nodes.length)
      )
        best = index
    })
    const [route] = candidates.splice(best, 1)
    routes.push(route!)
    if (routes.length === maxPaths) break
    // The next best path leaves a known one at some node.
    for (let at = 0; at < route!.arcs.length - 1; at++) {
      if (visits > MAX_VISITS) break
      const beginning = route!.nodes.slice(0, at + 1)
      const taken = new Set<number>()
      for (const { nodes } of routes)
        if (beginning.every((node, index) => nodes[index] === node))
          taken.add(nodes[at + 1]!)
      add(findRoute(beginning, route!.arcs.slice(0, at), taken))
    }
  }

  return {
    paths: routes.map(({ nodes: found, arcs, cost }) => ({
      nodeKeys: found.slice(1, -1).map((node) => nodes[node]!.key),
      steps: arcs.slice(1, -1).map(({ edgeKeys }) => edgeKeys),
      weight: cost
    })),
    fewestSteps: hops[source] === Infinity ? null : hops[source]! - 2
  }

  function readArcs(): readonly Arc[][] {
    const best: Map<number, { cost: number; edgeKeys: string[] }>[] =
      Array.from({ length: count + 2 }, () => new Map())
    const connect = (from: number, to: number, cost: number, key: string) => {
      // Within the group at either end, a path would only take a detour.
      if (first.has(to) || last.has(from)) return
      const arc = best[from]!.get(to)
      if (arc?.cost === cost) arc.edgeKeys.push(key)
      else if (!arc || cost < arc.cost)
        best[from]!.set(to, { cost, edgeKeys: [key] })
    }
    for (const edge of edges) {
      const from = places.get(edge.sourceKey)
      const to = places.get(edge.targetKey)
      if (from === undefined || to === undefined || from === to) continue
      const cost = weight ? weight(edge) : 1
      if (!(cost >= 0 && cost < Infinity))
        throw new TypeError('The weight of an edge must be a number from 0.')
      if (direction !== 'in' || !edge.directed)
        connect(from, to, cost, edge.key)
      if (direction !== 'out' || !edge.directed)
        connect(to, from, cost, edge.key)
    }
    for (const node of first) best[source]!.set(node, { cost: 0, edgeKeys: [] })
    for (const node of last) best[node]!.set(target, { cost: 0, edgeKeys: [] })
    return best.map((arcs) =>
      [...arcs].map(([to, { cost, edgeKeys }]) => ({ to, cost, edgeKeys }))
    )
  }

  /** What each node costs at least from there to the target. */
  function measure(costOf: (arc: Arc) => number): Float64Array {
    const costs = new Float64Array(count + 2).fill(Infinity)
    const queue = createQueue<readonly [cost: number, node: number]>(
      (a, b) => a[0] - b[0]
    )
    costs[target] = 0
    queue.push([0, target])
    for (let next; (next = queue.pop());) {
      const [cost, node] = next
      if (cost > costs[node]!) continue
      for (const arc of arriving[node]!) {
        const total = cost + costOf(arc)
        if (total >= costs[arc.to]!) continue
        costs[arc.to] = total
        queue.push([total, arc.to])
      }
    }
    return costs
  }

  /** The best path that begins like this and then goes on somewhere else. */
  function findRoute(
    beginning: readonly number[],
    arcs: readonly Arc[],
    taken: ReadonlySet<number>
  ): Route | null {
    const from = beginning.at(-1)!
    const passed = new Set(beginning)
    // The fewest steps with which a node was reached. A later way there costs
    // more, so it only helps when it is shorter.
    const reached = new Map<number, number>()
    const queue = createQueue<Label>(
      (a, b) =>
        a.cost + rest[a.node]! - b.cost - rest[b.node]! || a.steps - b.steps
    )
    queue.push({
      node: from,
      cost: arcs.reduce((sum, arc) => sum + arc.cost, 0),
      steps: arcs.length,
      parent: null,
      arc: null
    })
    for (let label; (label = queue.pop());) {
      const { node, cost, steps } = label
      if (node === target) return toRoute(beginning, arcs, label)
      const before = reached.get(node)
      if (before !== undefined && (limit === Infinity || steps >= before))
        continue
      reached.set(node, steps)
      for (const arc of leaving[node]!) {
        visits++
        if (
          passed.has(arc.to) ||
          (node === from && taken.has(arc.to)) ||
          !(steps + 1 + hops[arc.to]! <= limit) ||
          rest[arc.to] === Infinity
        )
          continue
        queue.push({
          node: arc.to,
          cost: cost + arc.cost,
          steps: steps + 1,
          parent: label,
          arc
        })
      }
    }
    return null
  }
}

function toRoute(
  beginning: readonly number[],
  arcs: readonly Arc[],
  end: Label
): Route {
  const nodes: number[] = []
  const own: Arc[] = []
  for (let label = end; label.parent; label = label.parent) {
    nodes.push(label.node)
    own.push(label.arc!)
  }
  return {
    nodes: [...beginning, ...nodes.reverse()],
    arcs: [...arcs, ...own.reverse()],
    cost: end.cost
  }
}

/** Returns the lowest item first, and equal ones in the order they came. */
function createQueue<Item>(compare: (a: Item, b: Item) => number) {
  const heap: { readonly item: Item; readonly order: number }[] = []
  let order = 0
  const isBefore = (a: number, b: number) =>
    (compare(heap[a]!.item, heap[b]!.item) || heap[a]!.order - heap[b]!.order) <
    0
  const swap = (a: number, b: number) => {
    ;[heap[a], heap[b]] = [heap[b]!, heap[a]!]
  }
  return {
    push(item: Item) {
      heap.push({ item, order: order++ })
      for (let at = heap.length - 1; at > 0;) {
        const parent = (at - 1) >> 1
        if (!isBefore(at, parent)) break
        swap(at, parent)
        at = parent
      }
    },
    pop(): Item | undefined {
      if (heap.length === 0) return undefined
      swap(0, heap.length - 1)
      const { item } = heap.pop()!
      for (let at = 0; ;) {
        let least = at
        for (const child of [2 * at + 1, 2 * at + 2])
          if (child < heap.length && isBefore(child, least)) least = child
        if (least === at) return item
        swap(at, least)
        at = least
      }
    }
  }
}
