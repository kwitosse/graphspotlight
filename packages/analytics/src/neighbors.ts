import type { GraphSnapshot } from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { readTopology, type Arcs } from './topology.js'

/** The distinct neighbors of every node, without the node itself. */
export function readNeighbors(
  graph: GraphSnapshot,
  direction: TraversalDirection
): Omit<Arcs, 'edges'> {
  const { size, arcs } = readTopology(graph)
  const all = arcs(direction)
  const offsets = new Int32Array(size + 1)
  const targets = new Int32Array(all.targets.length)
  const seen = new Int32Array(size).fill(-1)
  let end = 0
  for (let node = 0; node < size; node += 1) {
    seen[node] = node
    for (let i = all.offsets[node]; i < all.offsets[node + 1]; i += 1) {
      const target = all.targets[i]
      if (seen[target] === node) continue
      seen[target] = node
      targets[end++] = target
    }
    offsets[node + 1] = end
  }
  return { offsets, targets }
}
