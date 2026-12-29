import type { Point } from '@graphspotlight/core'

import type { Neighbors } from './distance-positions.js'
import type { TakenPlaces } from './local-update.js'

/** A piece with more nodes than this stays where it is. */
const LARGEST_PIECE = 16
/** A single node with more links than this stays, too. */
const MOST_TIES = 8
/** Many tangled pieces have no better place. */
const TRIES_PER_MOVE = 2
/** How far a small separate part may move, in usual link lengths. */
const FARTHEST = 12
const TURNS = 24
const REACHES = [1, 1.5, 2.2]
/** How much work to do before the caller may pause it. */
const ITEMS_PER_TURN = 8192
const PIECES_PER_TURN = 256
const TRIES_PER_TURN = 8

/** Counts what a straight link would cross, without looking at all links. */
export class LinkGrid {
  private readonly cells = new Map<number, number[]>()
  private readonly seen: Uint32Array
  private round = 0

  constructor(
    private readonly links: readonly (readonly [number, number])[],
    private readonly x: Float64Array,
    private readonly y: Float64Array,
    private readonly cell: number
  ) {
    this.seen = new Uint32Array(links.length)
  }

  add(link: number): void {
    this.along(link, (key) => {
      const list = this.cells.get(key)
      if (list) list.push(link)
      else this.cells.set(key, [link])
    })
  }

  remove(link: number): void {
    this.along(link, (key) => {
      const list = this.cells.get(key)!
      list[list.indexOf(link)] = list.at(-1)!
      list.pop()
    })
  }

  /** The links that cross a line. Links that share an end do not count. */
  crossings(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    a: number,
    b: number
  ) {
    let count = 0
    const { links, x, y, seen } = this
    const round = ++this.round
    this.walk(ax, ay, bx, by, (key) => {
      for (const link of this.cells.get(key) ?? []) {
        if (seen[link] === round) continue
        seen[link] = round
        const [c, d] = links[link]!
        if (c === a || c === b || d === a || d === b) continue
        const cx = x[c]!
        const cy = y[c]!
        const dx = x[d]!
        const dy = y[d]!
        if (
          (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0 !==
            (bx - ax) * (dy - ay) - (by - ay) * (dx - ax) > 0 &&
          (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx) > 0 !==
            (dx - cx) * (by - cy) - (dy - cy) * (bx - cx) > 0
        )
          count++
      }
    })
    return count
  }

  crossingsOf(link: number): number {
    const [a, b] = this.links[link]!
    const { x, y } = this
    return this.crossings(x[a]!, y[a]!, x[b]!, y[b]!, a, b)
  }

  private along(link: number, visit: (key: number) => void): void {
    const [a, b] = this.links[link]!
    const { x, y } = this
    this.walk(x[a]!, y[a]!, x[b]!, y[b]!, visit)
  }

  /** Visits every cell that a line touches, column by column. */
  private walk(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    visit: (key: number) => void
  ): void {
    const { cell } = this
    if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay]
    const first = Math.floor(ax / cell)
    const last = Math.floor(bx / cell)
    const slope = bx > ax ? (by - ay) / (bx - ax) : 0
    for (let column = first; column <= last; column++) {
      const from = column === first ? ay : ay + (column * cell - ax) * slope
      const to = column === last ? by : ay + ((column + 1) * cell - ax) * slope
      const top = Math.floor(Math.min(from, to) / cell)
      const bottom = Math.floor(Math.max(from, to) / cell)
      for (let row = top; row <= bottom; row++) visit(column * 1e6 + row)
    }
  }
}

interface Piece {
  readonly nodes: readonly number[]
  readonly links: readonly number[]
  /** The node that the piece hangs on, or -1 for a part of its own. */
  readonly anchor: number
  readonly root: number
  /** The neighbors of a single node with several links. */
  readonly ties?: readonly number[]
  crossings: number
}

export interface BranchOptions {
  /** How many nodes a piece may have. */
  readonly largest: number
  /** In how many directions it may point. */
  readonly turns: number
  /** No node may touch another one afterwards that did not before. */
  readonly keepsApart: boolean
}

/**
 * Moves pieces that hang on one node, and small separate parts, to places
 * where their links cross fewer others. The worst pieces come first. Returns
 * whether another round would find nothing to do.
 */
export function* untangle({
  neighbors: { offsets, targets },
  links,
  x,
  y,
  usual,
  most,
  taken,
  mobility,
  branches
}: {
  readonly neighbors: Neighbors
  readonly links: readonly (readonly [number, number])[]
  readonly x: Float64Array
  readonly y: Float64Array
  /** A usual link length. */
  readonly usual: number
  /** How many nodes may move. */
  readonly most: number
  readonly taken: TakenPlaces
  /** Pieces with a node that rests (0) stay. Moved nodes get 1. */
  readonly mobility: Float64Array
  /** Moves only pieces that hang on a node. */
  readonly branches?: BranchOptions
}): Generator<void, boolean> {
  const pieces = yield* findPieces(offsets, targets, links, mobility, branches)
  if (pieces.length === 0) return true
  yield
  // No piece gets farther than this from the nodes that may move.
  const margin = FARTHEST * usual
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (let node = 0; node < x.length; node++) {
    if (mobility[node] === 0) continue
    left = Math.min(left, x[node]! - margin)
    right = Math.max(right, x[node]! + margin)
    top = Math.min(top, y[node]! - margin)
    bottom = Math.max(bottom, y[node]! + margin)
  }
  const grid = new LinkGrid(links, x, y, usual)
  for (const [link, [a, b]] of links.entries()) {
    if (link % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
    if (
      Math.max(x[a]!, x[b]!) < left ||
      Math.min(x[a]!, x[b]!) > right ||
      Math.max(y[a]!, y[b]!) < top ||
      Math.min(y[a]!, y[b]!) > bottom
    )
      continue
    grid.add(link)
  }
  for (const [index, piece] of pieces.entries()) {
    if (index % PIECES_PER_TURN === PIECES_PER_TURN - 1) yield
    for (const link of piece.links) piece.crossings += grid.crossingsOf(link)
  }
  yield
  pieces.sort(
    (a, b) => b.crossings / b.nodes.length - a.crossings / a.nodes.length
  )
  const turns = branches?.turns ?? TURNS
  const moved = new Set<number>()
  let room = most
  let tries = TRIES_PER_MOVE * most
  for (const piece of pieces) {
    if (piece.crossings === 0 || room <= 0 || tries <= 0) break
    if (piece.nodes.some((node) => moved.has(node))) continue
    tries--
    if (branches || tries % TRIES_PER_TURN === 0) yield
    const { nodes, anchor, root } = piece
    for (const link of piece.links) grid.remove(link)
    // Otherwise a branch would make way for its own earlier place.
    if (branches) for (const node of nodes) taken.remove(node)
    const placeOf =
      (cos: number, sin: number, toX: number, toY: number) =>
      (node: number): Point => {
        if (node === anchor) return { x: x[node]!, y: y[node]! }
        const dx = x[node]! - x[root]!
        const dy = y[node]! - y[root]!
        return { x: toX + dx * cos - dy * sin, y: toY + dx * sin + dy * cos }
      }
    const cost = (place: (node: number) => Point) => {
      let sum = 0
      for (const link of piece.links) {
        const [a, b] = links[link]!
        const from = place(a)
        const to = place(b)
        sum += grid.crossings(from.x, from.y, to.x, to.y, a, b)
      }
      let crowd = 0
      for (const node of nodes) {
        const { x: atX, y: atY } = place(node)
        crowd += taken.crowding(node, atX, atY)
      }
      return sum + (0.3 * crowd) / nodes.length
    }
    const before = cost(placeOf(1, 0, x[root]!, y[root]!))
    let lowest = before
    let best: { cos: number; sin: number; x: number; y: number } | undefined
    const attempt = (cos: number, sin: number, toX: number, toY: number) => {
      const place = placeOf(cos, sin, toX, toY)
      const next = cost(place)
      if (next >= lowest) return
      if (
        branches?.keepsApart &&
        nodes.some((node) => {
          const { x: atX, y: atY } = place(node)
          return taken.isTouching(node, atX, atY)
        })
      )
        return
      lowest = next
      best = { cos, sin, x: toX, y: toY }
    }
    if (anchor >= 0) {
      const dx = x[root]! - x[anchor]!
      const dy = y[root]! - y[anchor]!
      const length = Math.hypot(dx, dy) || 1
      for (const reach of REACHES)
        for (let turn = 0; turn < turns; turn++) {
          const angle = (turn / turns) * 2 * Math.PI
          const cos = Math.cos(angle)
          const sin = Math.sin(angle)
          const share = (reach * Math.min(length, usual * 1.2)) / length
          attempt(
            cos,
            sin,
            x[anchor]! + (dx * cos - dy * sin) * share,
            y[anchor]! + (dx * sin + dy * cos) * share
          )
        }
    } else if (piece.ties) {
      let middleX = 0
      let middleY = 0
      for (const tie of piece.ties) {
        middleX += x[tie]! / piece.ties.length
        middleY += y[tie]! / piece.ties.length
      }
      for (const reach of [0, 0.5, 1, 1.5])
        for (let turn = 0; turn < (reach === 0 ? 1 : 12); turn++) {
          const angle = (turn / 12) * 2 * Math.PI
          attempt(
            1,
            0,
            middleX + Math.cos(angle) * reach * usual,
            middleY + Math.sin(angle) * reach * usual
          )
        }
    } else
      for (let ring = 1; ring <= FARTHEST; ring++)
        for (let turn = 0; turn < 12; turn++) {
          const angle = ((turn + ring / 2) / 12) * 2 * Math.PI
          attempt(
            1,
            0,
            x[root]! + Math.cos(angle) * ring * usual,
            y[root]! + Math.sin(angle) * ring * usual
          )
        }
    if (best && lowest < before - 0.5) {
      const { cos, sin, x: toX, y: toY } = best
      const fromX = x[root]!
      const fromY = y[root]!
      for (const node of nodes) {
        const dx = x[node]! - fromX
        const dy = y[node]! - fromY
        if (!branches) taken.remove(node)
        x[node] = toX + dx * cos - dy * sin
        y[node] = toY + dx * sin + dy * cos
        if (!branches) taken.add(node)
        mobility[node] = 1
        moved.add(node)
      }
      room -= nodes.length
    }
    if (branches) for (const node of nodes) taken.add(node)
    for (const link of piece.links) grid.add(link)
  }
  return moved.size === 0
}

/** Finds the pieces of which all nodes may move. */
function* findPieces(
  offsets: Uint32Array,
  targets: Uint32Array,
  links: readonly (readonly [number, number])[],
  mobility: Float64Array,
  branches: BranchOptions | undefined
): Generator<void, Piece[]> {
  const largest = branches?.largest ?? LARGEST_PIECE
  const count = mobility.length
  const at = new Map<number, number[]>()
  for (const [link, ends] of links.entries()) {
    if (link % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
    for (const end of ends) {
      if (mobility[end] === 0) continue
      const list = at.get(end)
      if (list) list.push(link)
      else at.set(end, [link])
    }
  }
  const linksOf = (nodes: readonly number[]) => [
    ...new Set(nodes.flatMap((node) => at.get(node) ?? []))
  ]
  // Taking away the leaves again and again leaves only the parts with circles.
  const degree = new Int32Array(count)
  const order: number[] = []
  for (let node = 0; node < count; node++) {
    degree[node] = offsets[node + 1]! - offsets[node]!
    if (degree[node] === 1) order.push(node)
  }
  yield
  const taken = new Uint8Array(count)
  /** The nodes that hang on each node, or false for too many of them. */
  const hanging = new Map<number, readonly number[] | false>()
  const pieces: Piece[] = []
  let steps = 0
  for (const root of order) {
    if (++steps % ITEMS_PER_TURN === 0) yield
    if (taken[root]) continue
    let anchor = -1
    for (let edge = offsets[root]!; edge < offsets[root + 1]!; edge++)
      if (!taken[targets[edge]!]) anchor = targets[edge]!
    if (anchor < 0) continue
    taken[root] = 1
    if (--degree[anchor]! === 1) order.push(anchor)
    const below = hanging.get(root) ?? []
    const nodes =
      below && below.length < largest && mobility[root]! > 0
        ? [root, ...below]
        : false
    if (nodes)
      pieces.push({ nodes, links: linksOf(nodes), anchor, root, crossings: 0 })
    const others = hanging.get(anchor) ?? []
    hanging.set(anchor, nodes && others && [...others, ...nodes])
  }
  if (branches) return pieces
  const visited = new Uint8Array(count)
  for (const node of at.keys()) {
    if (++steps % ITEMS_PER_TURN === 0) yield
    const ties = targets.subarray(offsets[node]!, offsets[node + 1]!)
    if (!taken[node] && ties.length >= 2 && ties.length <= MOST_TIES)
      pieces.push({
        nodes: [node],
        links: linksOf([node]),
        anchor: -1,
        root: node,
        ties: [...ties],
        crossings: 0
      })
    if (visited[node]) continue
    const part = smallPart(node, offsets, targets, visited)
    if (
      part &&
      part.length < count / 2 &&
      part.every((member) => mobility[member]! > 0)
    )
      pieces.push({
        nodes: part,
        links: linksOf(part),
        anchor: -1,
        root: node,
        crossings: 0
      })
  }
  return pieces
}

/** All nodes connected to one, or undefined when there are many. */
function smallPart(
  first: number,
  offsets: Uint32Array,
  targets: Uint32Array,
  visited: Uint8Array
): number[] | undefined {
  const nodes = [first]
  const known = new Set(nodes)
  for (const node of nodes) {
    // Every node here leads to the same part, so one of them is enough.
    visited[node] = 1
    for (let edge = offsets[node]!; edge < offsets[node + 1]!; edge++) {
      const next = targets[edge]!
      if (known.has(next)) continue
      if (known.size === LARGEST_PIECE) return undefined
      known.add(next)
      nodes.push(next)
    }
  }
  return nodes
}
