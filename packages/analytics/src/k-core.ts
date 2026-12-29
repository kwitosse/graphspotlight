import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import { runAtOnce, STEPS_IN_ONE_GO, type Work } from './slices.js'

/** Limits and projection for {@link analyzeKCore}. */
export interface KCoreOptions {
  /** Treat every connection as undirected, regardless of its source direction. */
  readonly projection: 'undirected'
  /** Maximum input nodes. Default 10,000; hard ceiling 100,000. */
  readonly maxNodes?: number
  /** Maximum input edges, including loops and parallel edges. Default 50,000; hard ceiling 500,000. */
  readonly maxEdges?: number
}

export interface KCoreNode {
  readonly nodeId: GraphId
  /** Largest integer k for which the node belongs to the k-core. */
  readonly core: number
}

export interface KCoreResult {
  readonly sourceVersion: number
  /** Highest core number, or zero for an empty snapshot. */
  readonly maxCore: number
  /** One immutable record per node in snapshot order. */
  readonly nodes: readonly KCoreNode[]
}

function invalid(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}

/**
 * Decomposes a snapshot into k-cores of its simple undirected projection.
 * Loops are ignored and parallel or reciprocal edges between two distinct
 * nodes count as one neighbor. A k-core contains the nodes with core >= k.
 *
 * Input limits are checked before building adjacency. Invalid input or an
 * exceeded limit throws a GraphError. A successful result is always complete.
 * The implementation uses O(V + E) space and expected O(V + E) time.
 */
export function analyzeKCore<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: KCoreOptions
): KCoreResult {
  return runAtOnce(analyzeKCoreInTurns(graph, options))
}

export function* analyzeKCoreInTurns<N, E>(
  graph: GraphSnapshot<N, E>,
  options: KCoreOptions
): Work<KCoreResult> {
  if (options?.projection !== 'undirected')
    invalid('projection', 'An explicit undirected projection is required.')
  const maxNodes = options.maxNodes ?? 10_000
  const maxEdges = options.maxEdges ?? 50_000
  for (const [field, value, ceiling] of [
    ['maxNodes', maxNodes, 100_000],
    ['maxEdges', maxEdges, 500_000]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0 || value > ceiling)
      invalid(
        field,
        `Expected a nonnegative integer no greater than ${ceiling}.`
      )
  }
  if (graph.nodes.length > maxNodes || graph.edges.length > maxEdges)
    invalid('budget', 'Graph exceeds the configured k-core input budget.')

  const index = new Map<string, number>()
  const neighbors = graph.nodes.map((node, i) => {
    if (String(node.id) !== node.key || index.has(node.key))
      invalid('nodes', 'Inconsistent or duplicate node key.')
    index.set(node.key, i)
    return new Set<number>()
  })
  let steps = 0
  for (const edge of graph.edges) {
    if (++steps % STEPS_IN_ONE_GO === 0) yield
    const source = index.get(edge.sourceKey)
    const target = index.get(edge.targetKey)
    if (
      source === undefined ||
      target === undefined ||
      String(edge.source) !== edge.sourceKey ||
      String(edge.target) !== edge.targetKey
    )
      invalid('edges', 'Edge endpoints do not match the captured nodes.')
    if (source === target) continue
    neighbors[source].add(target)
    neighbors[target].add(source)
  }

  const degrees = neighbors.map((list) => list.size)
  const bucketStarts = new Int32Array(degrees.length + 1)
  for (const degree of degrees) bucketStarts[degree + 1]++
  for (let degree = 1; degree < bucketStarts.length; degree++)
    bucketStarts[degree] += bucketStarts[degree - 1]
  const nextSlot = bucketStarts.slice()
  const order = new Int32Array(degrees.length)
  const position = new Int32Array(degrees.length)
  for (const [node, degree] of degrees.entries()) {
    const slot = nextSlot[degree]++
    order[slot] = node
    position[node] = slot
  }

  // Peel in degree order. A higher-degree neighbor moves to the front of its
  // current bucket, which becomes the last slot of the next lower bucket.
  let maxCore = 0
  /** Not in the generator itself, because engines run those much slower. */
  const peel = (node: number): void => {
    const core = degrees[node]
    maxCore = core
    for (const neighbor of neighbors[node]) {
      const degree = degrees[neighbor]
      if (degree <= core) continue
      const first = bucketStarts[degree]++
      const displaced = order[first]
      const slot = position[neighbor]
      order[slot] = displaced
      position[displaced] = slot
      order[first] = neighbor
      position[neighbor] = first
      degrees[neighbor]--
    }
  }
  for (let from = 0; from < order.length; from += STEPS_IN_ONE_GO) {
    const end = Math.min(order.length, from + STEPS_IN_ONE_GO)
    for (let place = from; place < end; place += 1) peel(order[place])
    yield
  }

  return Object.freeze({
    sourceVersion: graph.version,
    maxCore,
    nodes: Object.freeze(
      graph.nodes.map((node, i) =>
        Object.freeze({ nodeId: node.id, core: degrees[i] })
      )
    )
  })
}
