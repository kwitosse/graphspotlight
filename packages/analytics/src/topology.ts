import type { GraphSnapshot } from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { runAtOnce, STEPS_IN_ONE_GO, type Work } from './slices.js'

/** Neighbors of all nodes in compressed rows, each row in edge order. */
export interface Arcs {
  /** Node `i` owns the entries from `offsets[i]` up to `offsets[i + 1]`. */
  readonly offsets: Int32Array
  readonly targets: Int32Array
  /** Positions in the edges of the snapshot. */
  readonly edges: Int32Array
}

/** A snapshot as numbers. Nodes and edges are addressed by their position. */
export interface Topology {
  readonly size: number
  /** Positions of the nodes by key. */
  readonly positions: ReadonlyMap<string, number>
  /** End nodes per edge. An edge with a missing end has -1 at both. */
  readonly sources: Int32Array
  readonly targets: Int32Array
  arcs(direction: TraversalDirection): Arcs
}

type TopologyInput = Pick<GraphSnapshot, 'nodes' | 'edges'>

const cache = new WeakMap<
  TopologyInput['edges'],
  { nodes: TopologyInput['nodes']; topology: Topology }
>()

/**
 * Reads the topology once per snapshot. Repeated questions about the same graph
 * then only pay for the search. The lists of a store snapshot are frozen; other
 * lists could change unnoticed, so they are read every time.
 */
export function readTopology(input: TopologyInput): Topology {
  return runAtOnce(readTopologyInTurns(input))
}

export function* readTopologyInTurns({
  nodes,
  edges
}: TopologyInput): Work<Topology> {
  const known = cache.get(edges)
  if (known?.nodes === nodes) return known.topology
  const topology = yield* createTopology({ nodes, edges })
  if (Object.isFrozen(nodes) && Object.isFrozen(edges))
    cache.set(edges, { nodes, topology })
  return topology
}

/** Fills the cache in turns, so that `readTopology` finds it there. */
export function* prepareTopology(input: TopologyInput): Work {
  if (!Object.isFrozen(input.nodes) || !Object.isFrozen(input.edges)) return
  yield* readTopologyInTurns(input)
  yield
}

function* createTopology({ nodes, edges }: TopologyInput): Work<Topology> {
  const size = nodes.length
  const positions = new Map<string, number>()
  for (let i = 0; i < size; i += 1) {
    if (i % STEPS_IN_ONE_GO === 0) yield
    positions.set(nodes[i].key, i)
  }
  const sources = new Int32Array(edges.length)
  const targets = new Int32Array(edges.length)
  for (let i = 0; i < edges.length; i += 1) {
    if (i % STEPS_IN_ONE_GO === 0) yield
    const source = positions.get(edges[i].sourceKey) ?? -1
    const target = positions.get(edges[i].targetKey) ?? -1
    const complete = source !== -1 && target !== -1
    sources[i] = complete ? source : -1
    targets[i] = complete ? target : -1
  }

  const rows = new Map<TraversalDirection, Arcs>()
  return {
    size,
    positions,
    sources,
    targets,
    arcs(direction) {
      let arcs = rows.get(direction)
      if (arcs === undefined) {
        arcs = createArcs(size, sources, targets, (edge) => ({
          forward: direction !== 'in' || !edges[edge].directed,
          backward: direction !== 'out' || !edges[edge].directed
        }))
        rows.set(direction, arcs)
      }
      return arcs
    }
  }
}

function createArcs(
  size: number,
  sources: Int32Array,
  targets: Int32Array,
  usable: (edge: number) => { forward: boolean; backward: boolean }
): Arcs {
  // 1: from source to target, 2: back, 3: both. A loop needs one entry only.
  const ways = new Uint8Array(sources.length)
  const offsets = new Int32Array(size + 1)
  for (let edge = 0; edge < sources.length; edge += 1) {
    const source = sources[edge]
    if (source === -1) continue
    const { forward, backward } = usable(edge)
    if (source === targets[edge]) ways[edge] = 1
    else ways[edge] = (forward ? 1 : 0) + (backward ? 2 : 0)
    if (ways[edge] & 1) offsets[source + 1] += 1
    if (ways[edge] & 2) offsets[targets[edge] + 1] += 1
  }
  for (let node = 0; node < size; node += 1) offsets[node + 1] += offsets[node]

  const cursor = offsets.slice(0, size)
  const arcTargets = new Int32Array(offsets[size])
  const arcEdges = new Int32Array(offsets[size])
  for (let edge = 0; edge < sources.length; edge += 1) {
    if (ways[edge] & 1) {
      const slot = cursor[sources[edge]]++
      arcTargets[slot] = targets[edge]
      arcEdges[slot] = edge
    }
    if (ways[edge] & 2) {
      const slot = cursor[targets[edge]]++
      arcTargets[slot] = sources[edge]
      arcEdges[slot] = edge
    }
  }
  return { offsets, targets: arcTargets, edges: arcEdges }
}
