import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { readTopology } from './topology.js'
import type { TraversalPath } from './neighborhood.js'

export interface WeightedPathOptions<EdgeData = unknown> {
  readonly direction?: TraversalDirection
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
}

export interface WeightedPath extends TraversalPath {
  readonly totalWeight: number
}

type Arc = { target: string; edgeId: GraphId; weight: number }

function invalid(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}

function validateDirection(direction: TraversalDirection): void {
  if (!['out', 'in', 'both'].includes(direction))
    invalid('direction', 'Invalid traversal direction.')
}

function validWeight(cost: number): number {
  if (!Number.isFinite(cost) || cost < 0)
    invalid('weight', 'Edge weights must be finite and nonnegative.')
  return cost
}

function adjacency<N, E>(
  graph: GraphSnapshot<N, E>,
  direction: TraversalDirection,
  weight: (edge: GraphEdge<E>) => number
) {
  validateDirection(direction)
  const result = new Map<string, Arc[]>(
    graph.nodes.map((node) => [node.key, []])
  )
  for (const edge of graph.edges) {
    const cost = validWeight(weight(edge))
    if (!result.has(edge.sourceKey) || !result.has(edge.targetKey)) continue
    if (direction !== 'in' || !edge.directed)
      result
        .get(edge.sourceKey)!
        .push({ target: edge.targetKey, edgeId: edge.id, weight: cost })
    if (direction !== 'out' || !edge.directed)
      result
        .get(edge.targetKey)!
        .push({ target: edge.sourceKey, edgeId: edge.id, weight: cost })
  }
  return result
}

/** Exact-edge minimum-cost route; all weights are validated, including unreachable edges. */
export function weightedShortestPath<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  sourceId: GraphId,
  targetId: GraphId,
  options: WeightedPathOptions<E> = {}
): WeightedPath | null {
  const { direction = 'out', weight = () => 1 } = options
  validateDirection(direction)
  const weights = Float64Array.from(graph.edges, (edge) =>
    validWeight(weight(edge))
  )
  const { size, positions, arcs } = readTopology(graph)
  const { offsets, targets, edges } = arcs(direction)
  const source = positions.get(String(sourceId))
  const target = positions.get(String(targetId))
  if (source === undefined || target === undefined) return null
  const distances = new Float64Array(size).fill(Infinity)
  distances[source] = 0
  const parentNodes = new Int32Array(size)
  const parentEdges = new Int32Array(size)
  const overflowTargets = new Set<number>()
  const heap: { node: number; cost: number; order: number }[] = []
  let sequence = 0
  const less = (a: (typeof heap)[number], b: (typeof heap)[number]) =>
    a.cost < b.cost || (a.cost === b.cost && a.order < b.order)
  const push = (node: number, cost: number) => {
    const entry = { node, cost, order: sequence++ }
    heap.push(entry)
    let i = heap.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!less(entry, heap[parent])) break
      heap[i] = heap[parent]
      i = parent
    }
    heap[i] = entry
  }
  const pop = () => {
    const first = heap[0],
      last = heap.pop()!
    if (heap.length) {
      let i = 0
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1
        if (child + 1 < heap.length && less(heap[child + 1], heap[child]))
          child++
        if (!less(heap[child], last)) break
        heap[i] = heap[child]
        i = child
      }
      heap[i] = last
    }
    return first
  }
  push(source, 0)
  while (heap.length) {
    const current = pop()
    if (current.cost !== distances[current.node]) continue
    if (current.node === target) {
      const nodeIds: GraphId[] = [],
        edgeIds: GraphId[] = []
      let node = target
      while (node !== source) {
        nodeIds.push(graph.nodes[node].id)
        edgeIds.push(graph.edges[parentEdges[node]].id)
        node = parentNodes[node]
      }
      nodeIds.push(graph.nodes[source].id)
      return Object.freeze({
        nodeIds: Object.freeze(nodeIds.reverse()),
        edgeIds: Object.freeze(edgeIds.reverse()),
        totalWeight: current.cost
      })
    }
    for (let i = offsets[current.node]; i < offsets[current.node + 1]; i++) {
      const next = targets[i]
      const cost = current.cost + weights[edges[i]]
      if (!Number.isFinite(cost)) {
        overflowTargets.add(next)
        continue
      }
      if (cost >= distances[next]) continue
      distances[next] = cost
      parentNodes[next] = current.node
      parentEdges[next] = edges[i]
      push(next, cost)
    }
  }
  // Ignore irrelevant overflow branches; distinguish overflow-only routes from
  // genuinely disconnected targets with one finite iterative reachability walk.
  // A set also visits the members that are added on the way.
  for (const node of overflowTargets) {
    if (node === target)
      invalid('weight', 'Shortest path weight exceeds finite numeric range.')
    for (let i = offsets[node]; i < offsets[node + 1]; i++)
      overflowTargets.add(targets[i])
  }
  return null
}

export interface DependencyAnalysis {
  readonly components: readonly (readonly GraphId[])[]
  readonly cyclicComponents: readonly (readonly GraphId[])[]
  readonly cyclicEdgeIds: readonly GraphId[]
  readonly topologicalOrder: readonly GraphId[]
  readonly blockedNodeIds: readonly GraphId[]
  readonly acyclic: boolean
}

/** Iterative SCC and topological diagnostics. Undirected edges become reciprocal arcs. */
export function analyzeDependencies<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>
): DependencyAnalysis {
  const out = adjacency(graph, 'out', () => 1)
  const reverse = new Map<string, string[]>(graph.nodes.map((n) => [n.key, []]))
  for (const [key, arcs] of out)
    for (const arc of arcs) reverse.get(arc.target)!.push(key)
  const seen = new Set<string>(),
    finish: string[] = []
  for (const node of graph.nodes) {
    if (seen.has(node.key)) continue
    seen.add(node.key)
    const stack = [{ key: node.key, cursor: 0 }]
    while (stack.length) {
      const frame = stack[stack.length - 1],
        arcs = out.get(frame.key)!
      if (frame.cursor === arcs.length) {
        finish.push(frame.key)
        stack.pop()
        continue
      }
      const next = arcs[frame.cursor++].target
      if (!seen.has(next)) {
        seen.add(next)
        stack.push({ key: next, cursor: 0 })
      }
    }
  }
  const componentOf = new Map<string, number>()
  let count = 0
  for (let i = finish.length - 1; i >= 0; i--) {
    const root = finish[i]
    if (componentOf.has(root)) continue
    const stack = [root]
    componentOf.set(root, count)
    while (stack.length)
      for (const next of reverse.get(stack.pop()!)!) {
        if (!componentOf.has(next)) {
          componentOf.set(next, count)
          stack.push(next)
        }
      }
    count++
  }
  const grouped = new Map<number, GraphId[]>()
  for (const node of graph.nodes) {
    const id = componentOf.get(node.key)!
    if (!grouped.has(id)) grouped.set(id, [])
    grouped.get(id)!.push(node.id)
  }
  const cyclic = new Set<number>()
  for (const [id, nodes] of grouped) if (nodes.length > 1) cyclic.add(id)
  for (const edge of graph.edges)
    if (edge.sourceKey === edge.targetKey && componentOf.has(edge.sourceKey))
      cyclic.add(componentOf.get(edge.sourceKey)!)
  const indegree = new Map(graph.nodes.map((n) => [n.key, 0]))
  for (const arcs of out.values())
    for (const arc of arcs)
      indegree.set(arc.target, indegree.get(arc.target)! + 1)
  const queue = graph.nodes
    .filter((n) => indegree.get(n.key) === 0)
    .map((n) => n.key)
  const ids = new Map(graph.nodes.map((n) => [n.key, n.id]))
  for (let i = 0; i < queue.length; i++)
    for (const arc of out.get(queue[i])!) {
      const degree = indegree.get(arc.target)! - 1
      indegree.set(arc.target, degree)
      if (degree === 0) queue.push(arc.target)
    }
  const frozen = new Map(
    [...grouped].map(([id, nodes]) => [id, Object.freeze(nodes)])
  )
  return Object.freeze({
    components: Object.freeze([...frozen.values()]),
    cyclicComponents: Object.freeze(
      [...frozen].filter(([id]) => cyclic.has(id)).map(([, nodes]) => nodes)
    ),
    cyclicEdgeIds: Object.freeze(
      graph.edges
        .filter(
          (e) =>
            componentOf.get(e.sourceKey) === componentOf.get(e.targetKey) &&
            cyclic.has(componentOf.get(e.sourceKey)!)
        )
        .map((e) => e.id)
    ),
    topologicalOrder: Object.freeze(queue.map((key) => ids.get(key)!)),
    blockedNodeIds: Object.freeze(
      graph.nodes.filter((n) => indegree.get(n.key)! > 0).map((n) => n.id)
    ),
    acyclic: cyclic.size === 0
  })
}

export interface UndirectedConnectivity {
  readonly projection: 'undirected'
  readonly bridgeEdgeIds: readonly GraphId[]
  readonly articulationNodeIds: readonly GraphId[]
}

/** Bridges/articulation points after explicitly ignoring all edge directions. */
export function analyzeUndirectedConnectivity<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: { readonly projection: 'undirected' }
): UndirectedConnectivity {
  if (options?.projection !== 'undirected')
    invalid('projection', 'Explicit undirected projection is required.')
  const arcs = adjacency(graph, 'both', () => 1)
  const discovery = new Map<string, number>(),
    low = new Map<string, number>()
  const bridges = new Set<GraphId>(),
    cuts = new Set<string>()
  let time = 0
  type Frame = {
    key: string
    parent: Frame | null
    edge: GraphId | null
    cursor: number
    children: number
  }
  for (const node of graph.nodes) {
    if (discovery.has(node.key)) continue
    const root: Frame = {
      key: node.key,
      parent: null,
      edge: null,
      cursor: 0,
      children: 0
    }
    discovery.set(root.key, time)
    low.set(root.key, time++)
    const stack = [root]
    while (stack.length) {
      const current = stack[stack.length - 1],
        neighbors = arcs.get(current.key)!
      if (current.cursor < neighbors.length) {
        const arc = neighbors[current.cursor++]
        if (arc.edgeId === current.edge) continue
        if (!discovery.has(arc.target)) {
          current.children++
          discovery.set(arc.target, time)
          low.set(arc.target, time++)
          stack.push({
            key: arc.target,
            parent: current,
            edge: arc.edgeId,
            cursor: 0,
            children: 0
          })
        } else
          low.set(
            current.key,
            Math.min(low.get(current.key)!, discovery.get(arc.target)!)
          )
      } else {
        stack.pop()
        const parent = current.parent
        if (!parent) {
          if (current.children > 1) cuts.add(current.key)
          continue
        }
        low.set(
          parent.key,
          Math.min(low.get(parent.key)!, low.get(current.key)!)
        )
        if (low.get(current.key)! > discovery.get(parent.key)!)
          bridges.add(current.edge!)
        if (
          parent.parent &&
          low.get(current.key)! >= discovery.get(parent.key)!
        )
          cuts.add(parent.key)
      }
    }
  }
  return Object.freeze({
    projection: 'undirected',
    bridgeEdgeIds: Object.freeze(
      graph.edges.filter((e) => bridges.has(e.id)).map((e) => e.id)
    ),
    articulationNodeIds: Object.freeze(
      graph.nodes.filter((n) => cuts.has(n.key)).map((n) => n.id)
    )
  })
}
