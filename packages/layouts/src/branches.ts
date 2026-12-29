import { buildNeighbors, type Neighbors } from './distance-positions.js'
import { TakenPlaces } from './local-update.js'
import { untangle } from './untangle.js'

/** Larger branches rarely find a better place as a whole. */
const LARGEST_BRANCH = 40
/** In how many directions a branch may point, round by round. */
const TURNS = [24, 48]

/**
 * Places a connected part without circles so that no links cross. Every node
 * gets a slice of the directions around it, as wide as its share of the leaves,
 * and each branch stays within its slice (the equal-angle method of Felsenstein).
 *
 * Returns false and changes nothing when the part has a circle.
 */
export function placeTree(
  nodes: readonly number[],
  { offsets, targets }: Neighbors,
  linkLength: number,
  x: Float64Array,
  y: Float64Array
): boolean {
  let ends = 0
  for (const node of nodes) ends += offsets[node + 1]! - offsets[node]!
  if (ends !== 2 * (nodes.length - 1)) return false
  const parents = new Int32Array(offsets.length - 1)
  /** Visits every node after its parent. */
  const visitFrom = (root: number): number[] => {
    const order = [root]
    parents[root] = -1
    for (const node of order)
      for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
        const next = targets[at]!
        if (next === parents[node]) continue
        parents[next] = node
        order.push(next)
      }
    return order
  }
  // The middle is the node from which no branch has more than half of the nodes.
  const sizes = new Uint32Array(parents.length).fill(1)
  const anyOrder = visitFrom(nodes[0]!)
  let root = nodes[0]!
  for (const node of [...anyOrder].reverse())
    if (parents[node]! >= 0) sizes[parents[node]!]! += sizes[node]!
  for (const node of anyOrder) if (sizes[node]! * 2 >= nodes.length) root = node

  const order = visitFrom(root)
  const leaves = new Uint32Array(parents.length)
  for (const node of [...order].reverse()) {
    leaves[node] ||= 1
    if (parents[node]! >= 0) leaves[parents[node]!]! += leaves[node]!
  }
  /** Where the next free slice of each node begins, and its whole width. */
  const next = new Float64Array(parents.length)
  const widths = new Float64Array(parents.length)
  widths[root] = 2 * Math.PI
  x[root] = 0
  y[root] = 0
  for (const node of order.slice(1)) {
    const parent = parents[node]!
    const width = (widths[parent]! * leaves[node]!) / leaves[parent]!
    const from = next[parent]!
    next[parent] = from + width
    next[node] = from
    widths[node] = width
    x[node] = x[parent]! + Math.cos(from + width / 2) * linkLength
    y[node] = y[parent]! + Math.sin(from + width / 2) * linkLength
  }
  return true
}

/**
 * Forces leave some branches crossed. Turns branches of a new picture to where
 * their links cross fewer others, without putting nodes on top of each other.
 */
export function* turnBranches(
  links: readonly (readonly [number, number])[],
  radii: readonly number[],
  /** A usual link length. */
  usual: number,
  x: Float64Array,
  y: Float64Array,
  /** Whether no node may touch another one afterwards. */
  keepsApart: boolean
): Generator<void, void> {
  const count = x.length
  const taken = new TakenPlaces(x, y, radii, 2 * usual)
  for (let node = 0; node < count; node++) taken.add(node)
  const neighbors = buildNeighbors(count, links)
  yield
  for (const turns of TURNS) {
    const isDone = yield* untangle({
      neighbors,
      links,
      x,
      y,
      usual,
      most: count,
      taken,
      mobility: new Float64Array(count).fill(1),
      branches: { largest: LARGEST_BRANCH, turns, keepsApart }
    })
    if (isDone) break
  }
}
