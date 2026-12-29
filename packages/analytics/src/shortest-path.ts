import type { TraversalDirection } from './index.js'
import type { Topology } from './topology.js'

const OPPOSITE = { out: 'in', in: 'out', both: 'both' } as const

interface Notes {
  /**
   * The node before, plus one. Negative when the search from the target came
   * here. Zero for all nodes between two searches.
   */
  readonly before: Int32Array
  /** Nodes seen from the source at the front, from the target at the end. */
  readonly queue: Int32Array
}

/** New arrays for every question would take longer than most searches. */
const cache = new WeakMap<Topology, Notes>()

/**
 * Searches from both ends, always where fewer edges lead on. The two searches
 * meet long before one of them alone would have reached the other end.
 */
export function findShortestPath(
  topology: Topology,
  source: number,
  target: number,
  direction: TraversalDirection
): number[] | null {
  if (source === target) return [source]
  const { size } = topology
  let notes = cache.get(topology)
  if (notes === undefined) {
    notes = { before: new Int32Array(size), queue: new Int32Array(size) }
    cache.set(topology, notes)
  }
  const { before, queue } = notes
  const ahead = topology.arcs(direction)
  const back = topology.arcs(OPPOSITE[direction])
  const degree = ({ offsets }: { offsets: Int32Array }, node: number) =>
    offsets[node + 1] - offsets[node]

  queue[0] = source
  queue[size - 1] = target
  before[source] = source + 1
  before[target] = -target - 1
  // Where the last finished step of each search starts and ends in the queue.
  let front = 0
  let frontEnd = 1
  let rear = size - 1
  let rearEnd = size - 2
  let frontEdges = degree(ahead, source)
  let rearEdges = degree(back, target)
  // The edge at which the searches meet.
  let left = -1
  let right = -1

  while (left === -1 && frontEdges > 0 && rearEdges > 0) {
    if (frontEdges <= rearEdges) {
      const { offsets, targets } = ahead
      const stop = frontEnd
      frontEdges = 0
      for (; front < stop && left === -1; front += 1) {
        const node = queue[front]
        for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
          const next = targets[i]
          if (before[next] > 0) continue
          if (before[next] < 0) {
            left = node
            right = next
            break
          }
          before[next] = node + 1
          queue[frontEnd++] = next
          frontEdges += degree(ahead, next)
        }
      }
    } else {
      const { offsets, targets } = back
      const stop = rearEnd
      rearEdges = 0
      for (; rear > stop && left === -1; rear -= 1) {
        const node = queue[rear]
        for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
          const next = targets[i]
          if (before[next] < 0) continue
          if (before[next] > 0) {
            left = next
            right = node
            break
          }
          before[next] = -node - 1
          queue[rearEnd--] = next
          rearEdges += degree(back, next)
        }
      }
    }
  }

  let path: number[] | null = null
  if (left !== -1) {
    path = [left]
    for (let node = left; node !== source; path.push(node))
      node = before[node] - 1
    path.reverse().push(right)
    for (let node = right; node !== target; path.push(node))
      node = -before[node] - 1
  }
  for (let i = 0; i < frontEnd; i += 1) before[queue[i]] = 0
  for (let i = size - 1; i > rearEnd; i -= 1) before[queue[i]] = 0
  return path
}
