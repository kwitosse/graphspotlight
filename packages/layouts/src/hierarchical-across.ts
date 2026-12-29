import { tighten } from './hierarchical-tighten.js'
import { isDue, type Work } from './slices.js'

/** A node with its place in a rank. */
export interface PlacedNode {
  readonly width: number
  /** The place in its rank, counted from zero. */
  readonly order: number
  /** Stands for an edge that passes the rank. */
  readonly isDummy: boolean
  x: number
}

/** Leads from one rank to the next. */
export interface PlacedEdge<Node> {
  readonly source: Node
  readonly target: Node
}

export interface AcrossOptions {
  readonly nodeGap: number
  readonly edgeGap: number
}

/** Neighbors of all nodes in the rank before or after, in compressed rows. */
interface Neighbors {
  readonly offsets: Int32Array
  readonly nodes: Int32Array
  readonly edges: Int32Array
}

/**
 * Sets `x` of all nodes, so that long edges run straight and nodes are in the
 * middle of their neighbors where the order allows it.
 *
 * "Fast and Simple Horizontal Coordinate Assignment" by Brandes and Köpf, with
 * the changes that Dagre makes: it finds four pictures, each pushed to another
 * corner, and takes the middle of the inner two for every node. Where that
 * leaves long edges, their total length is made as small as possible instead.
 */
export function* placeAcross<Node extends PlacedNode>(
  ranks: readonly (readonly Node[])[],
  links: readonly PlacedEdge<Node>[],
  { nodeGap, edgeGap }: AcrossOptions
): Work {
  const nodes = ranks.flat()
  const count = nodes.length
  const indexes = new Map(nodes.map((node, index) => [node, index]))
  const from = Int32Array.from(links, ({ source }) => indexes.get(source)!)
  const to = Int32Array.from(links, ({ target }) => indexes.get(target)!)
  const above = groupBy(count, to, from)
  const below = groupBy(count, from, to)
  if (isDue()) yield
  const isDummy = Uint8Array.from(nodes, (node) => Number(node.isDummy))
  const half = Float64Array.from(nodes, ({ width }) => width / 2)
  const halfGap = Float64Array.from(
    nodes,
    ({ isDummy }) => (isDummy ? edgeGap : nodeGap) / 2
  )
  const order = Int32Array.from(nodes, (node) => node.order)
  let next = 0
  const rows = ranks.map((rank) => Int32Array.from(rank, () => next++))
  const blocked = findBlockedEdges(rows, above, order, isDummy)

  const pictures: Float64Array[] = []
  for (const downward of [true, false]) {
    const sorted = downward ? rows : [...rows].reverse()
    for (const leftward of [true, false]) {
      if (isDue()) yield
      const ordered = leftward
        ? sorted
        : sorted.map((row) => row.slice().reverse())
      const root = alignBlocks(ordered, downward ? above : below, blocked)
      const x = compact(ordered, root, half, halfGap)
      if (!leftward) for (let i = 0; i < count; i += 1) x[i] = -x[i]
      pictures.push(x)
    }
  }
  alignPictures(pictures, half)
  if (isDue()) yield

  const [a, b, c, d] = pictures
  nodes.forEach((node, index) => {
    // Without the least and the greatest of the four values.
    const low = Math.max(
      Math.min(a[index], b[index]),
      Math.min(c[index], d[index])
    )
    const high = Math.min(
      Math.max(a[index], b[index]),
      Math.max(c[index], d[index])
    )
    node.x = (low + high) / 2
  })
  yield* shorten(nodes, rows, from, to, half, halfGap)
}

/** How much an edge resists a bend: at a node, next to one, and in between. */
export const STRAIGHTNESS = [1, 2, 6]

/**
 * The middle of four pictures looks calm, but gets wide in a graph with many
 * edges. The shortest edges replace it where they are at most this long.
 */
export const WORTH_IT = 2 / 3

/** Moves the nodes closer together when that makes the edges much shorter. */
function* shorten(
  nodes: readonly PlacedNode[],
  rows: readonly Int32Array[],
  from: Int32Array,
  to: Int32Array,
  half: Float64Array,
  halfGap: Float64Array
): Work {
  const x = Float64Array.from(nodes, (node) => node.x)
  const links = Array.from(from, (a, index) => {
    const b = to[index]
    const inner = Number(nodes[a].isDummy) + Number(nodes[b].isDummy)
    return { a, b, weight: STRAIGHTNESS[inner] }
  })
  const length = () => {
    let sum = 0
    for (const { a, b, weight } of links) sum += weight * Math.abs(x[a] - x[b])
    return sum
  }
  const before = length()
  if (isDue()) yield
  yield* tighten(
    {
      count: nodes.length,
      links,
      gaps: rows.flatMap((row) =>
        Array.from(row.subarray(1), (right, at) => {
          const left = row[at]
          const distance =
            half[left] + halfGap[left] + halfGap[right] + half[right]
          return { left, right, distance }
        })
      )
    },
    x
  )
  if (length() >= WORTH_IT * before) return
  nodes.forEach((node, index) => (node.x = x[index]))
}

function groupBy(count: number, by: Int32Array, nodes: Int32Array): Neighbors {
  const offsets = new Int32Array(count + 1)
  for (const node of by) offsets[node + 1] += 1
  for (let i = 0; i < count; i += 1) offsets[i + 1] += offsets[i]
  const cursor = offsets.slice(0, count)
  const result = new Int32Array(by.length)
  const edges = new Int32Array(by.length)
  by.forEach((node, edge) => {
    const slot = cursor[node]++
    result[slot] = nodes[edge]
    edges[slot] = edge
  })
  return { offsets, nodes: result, edges }
}

/**
 * Marks the edges that cross the straight part of a longer edge. They must not
 * pull their nodes into one line.
 */
function findBlockedEdges(
  rows: readonly Int32Array[],
  above: Neighbors,
  order: Int32Array,
  isDummy: Uint8Array
): Uint8Array {
  const blocked = new Uint8Array(above.edges.length)
  for (let rank = 1; rank < rows.length; rank += 1) {
    const row = rows[rank]
    let low = 0
    let scanned = 0
    for (let at = 0; at < row.length; at += 1) {
      const inner = innerNeighbor(row[at])
      if (inner === -1 && at < row.length - 1) continue
      const high = inner === -1 ? rows[rank - 1].length : order[inner]
      for (; scanned <= at; scanned += 1) {
        const node = row[scanned]
        for (let i = above.offsets[node]; i < above.offsets[node + 1]; i += 1) {
          const other = above.nodes[i]
          if (
            (order[other] < low || order[other] > high) &&
            !(isDummy[other] && isDummy[node])
          )
            blocked[above.edges[i]] = 1
        }
      }
      low = high
    }
  }
  return blocked

  /** The place of the same edge in the rank above, or -1. */
  function innerNeighbor(node: number): number {
    if (!isDummy[node]) return -1
    for (let i = above.offsets[node]; i < above.offsets[node + 1]; i += 1)
      if (isDummy[above.nodes[i]]) return above.nodes[i]
    return -1
  }
}

/** Puts nodes in line with a middle neighbor. Returns the first of each line. */
function alignBlocks(
  rows: readonly Int32Array[],
  { offsets, nodes, edges }: Neighbors,
  blocked: Uint8Array
): Int32Array {
  const count = offsets.length - 1
  const root = Int32Array.from({ length: count }, (_, index) => index)
  const place = new Int32Array(count)
  for (const row of rows) row.forEach((node, at) => (place[node] = at))
  const isTaken = new Uint8Array(count)
  /** The neighbors of one node by their place. */
  const slots: number[] = []
  for (const row of rows) {
    let last = -1
    for (const node of row) {
      const from = offsets[node]
      const size = offsets[node + 1] - from
      if (size === 0) continue
      slots.length = 0
      for (let slot = from; slot < from + size; slot += 1) slots.push(slot)
      if (size > 1) slots.sort((a, b) => place[nodes[a]] - place[nodes[b]])
      const middle = (size - 1) / 2
      for (let i = Math.floor(middle); i <= Math.ceil(middle); i += 1) {
        const other = nodes[slots[i]]
        if (isTaken[node] || last >= place[other] || blocked[edges[slots[i]]])
          continue
        isTaken[node] = 1
        root[node] = root[other]
        last = place[other]
      }
    }
  }
  return root
}

/**
 * Moves all lines as far to the left as their neighbors allow, and then back to
 * the right as far as that takes nobody's place.
 */
function compact(
  rows: readonly Int32Array[],
  root: Int32Array,
  half: Float64Array,
  halfGap: Float64Array
): Float64Array {
  const count = root.length
  // Pairs of neighbors in a rank, by the lines that they belong to.
  const left: number[] = []
  const right: number[] = []
  const distance: number[] = []
  for (const row of rows)
    for (let at = 1; at < row.length; at += 1) {
      const a = row[at - 1]
      const b = row[at]
      left.push(root[a])
      right.push(root[b])
      distance.push(half[b] + halfGap[b] + halfGap[a] + half[a])
    }
  const before = groupBy(count, Int32Array.from(right), Int32Array.from(left))
  const after = groupBy(count, Int32Array.from(left), Int32Array.from(right))

  // Every line comes after all lines on its left.
  const waiting = new Int32Array(count)
  for (const line of right) waiting[line] += 1
  const sorted: number[] = []
  for (let line = 0; line < count; line += 1)
    if (root[line] === line && waiting[line] === 0) sorted.push(line)
  const x = new Float64Array(count)
  for (const line of sorted) {
    for (let i = before.offsets[line]; i < before.offsets[line + 1]; i += 1)
      x[line] = Math.max(
        x[line],
        x[before.nodes[i]] + distance[before.edges[i]]
      )
    for (let i = after.offsets[line]; i < after.offsets[line + 1]; i += 1)
      if (--waiting[after.nodes[i]] === 0) sorted.push(after.nodes[i])
  }
  for (let at = sorted.length - 1; at >= 0; at -= 1) {
    const line = sorted[at]
    let most = Infinity
    for (let i = after.offsets[line]; i < after.offsets[line + 1]; i += 1)
      most = Math.min(most, x[after.nodes[i]] - distance[after.edges[i]])
    if (most !== Infinity) x[line] = Math.max(x[line], most)
  }
  for (let node = 0; node < count; node += 1) x[node] = x[root[node]]
  return x
}

/** Lines the pictures up with the narrowest one, each at its own side. */
function alignPictures(pictures: Float64Array[], half: Float64Array): void {
  let narrowest = pictures[0]
  let least = Infinity
  for (const x of pictures) {
    let low = Infinity
    let high = -Infinity
    for (let node = 0; node < x.length; node += 1) {
      low = Math.min(low, x[node] - half[node])
      high = Math.max(high, x[node] + half[node])
    }
    if (high - low >= least) continue
    least = high - low
    narrowest = x
  }
  const low = smallest(narrowest)
  const high = largest(narrowest)
  pictures.forEach((x, at) => {
    if (x === narrowest) return
    const by = at % 2 === 0 ? low - smallest(x) : high - largest(x)
    for (let node = 0; node < x.length; node += 1) x[node] += by
  })
}

function smallest(values: Float64Array): number {
  let least = Infinity
  for (const value of values) least = Math.min(least, value)
  return least
}

function largest(values: Float64Array): number {
  let most = -Infinity
  for (const value of values) most = Math.max(most, value)
  return most
}
