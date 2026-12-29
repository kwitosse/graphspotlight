import { createRandom, type Neighbors } from './distance-positions.js'
import { applyFlatForces } from './flat-forces.js'
import type { LayoutSize } from './types.js'

/** In larger parts, the distances to this many nodes stand in for all. */
const PIVOT_COUNT = 256
/** How often every node looks for a better place. */
const ROUNDS = 7
/** In how many directions it looks, besides the place that distances ask for. */
const DIRECTIONS = 6
/** Even pictures grow a little. This makes up for it, so nodes stay large. */
const SCALE = 0.92
/**
 * A picture with groups keeps its distances and so much of the difference
 * between its links. Groups run into each other without the longer links
 * between them.
 */
const KEPT_DIFFERENCE = 0.5
/** With groups, more than this share of neighbors are linked to each other. */
const GROUPED = 0.06
/** In larger parts with groups, people look at the groups, not at links. */
const MOST_GROUPED_NODES = 100
/** How much more the length of a link counts than other distances. */
const LINK_WEIGHT = 8
/** Nodes that belong elsewhere should not be closer than this many links. */
const STRANGER_REACH = 1.5
/** Keeps groups apart. With less, they run into each other. */
const STRANGER_WEIGHT = 4
/** More links than this between two nodes make no difference to that. */
const MOST_STEPS = 6
const CROWDING_WEIGHT = 10
/** How much an overlap counts, as missing room. */
const OVERLAP = 200
/**
 * How much of the room between two nodes may be missing. The rest keeps them
 * apart at any angle, because a picture is turned later to fit its view.
 */
const MOST_MISSING = 14
/** Room between a line and the box of a node. */
const LINE_GAP = 3
/** With more links per node than this, no place is better than others. */
const MOST_LINKS = 8
/** The same for crossings per link. */
const MOST_CROSSINGS = 6
/** Nodes that are too close push until no more room than this is missing. */
const PUSHED_MISSING = 8
const PUSH_TICKS = 20
/** Where many large nodes meet, one push is not enough. */
const MOST_PUSHES = 8
/** How many searches to run before the caller may pause the work. */
const SEARCHES_PER_TURN = 16

/** A connected part of a picture, with everything needed to judge a place. */
class Part {
  readonly count: number
  readonly x: Float64Array
  readonly y: Float64Array
  readonly linksOf: number[][]
  /** The two ends of every link. */
  readonly ends: Uint32Array
  readonly linkCount: number
  /** Where the ends of every link are, side by side. */
  private readonly lines: Float64Array

  /** How far each node should be from each pivot, node by node. */
  private readonly wanted: Float32Array
  /** The same for its links, as a share of the mean length. */
  private readonly lengths: number[][]
  /** How much a distance counts, by the number of links. */
  private readonly weights: Float64Array
  /** The length of one link that fits all distances best. */
  readonly unit: number

  private readonly cell: number
  private readonly columns: number
  private readonly left: number
  private readonly top: number
  private readonly right: number
  private readonly bottom: number
  private readonly linkCells: number[][]
  private readonly nodeCells: number[][]
  /** The nodes whose middle lies in each cell. */
  private readonly centers: number[][]
  private readonly seenLinks: Uint32Array
  private readonly seenNodes: Uint32Array
  private round = 0
  private readonly path: number[] = []

  private readonly widest: number
  private readonly halfWidth: Float64Array
  private readonly halfHeight: Float64Array

  /** How long a link should be, as a multiple of `unit`. */
  link = 1
  /** What `tangle` found, and what each of it costs. */
  crossings = 0
  covered = 0
  perCrossing = 1
  perCovered = 1
  /** What `pull` found. */
  toX = 0
  toY = 0

  constructor(
    nodes: readonly number[],
    /** Every other node that a node is linked to, once. */
    readonly near: readonly (readonly number[])[],
    private readonly pivots: Uint32Array,
    /** How many links each node is away from each pivot, node by node. */
    private readonly hops: Uint16Array,
    /** How many links lie between every two nodes, node by node. */
    private readonly steps: Uint8Array,
    readonly radius: Float64Array,
    sizes: readonly LayoutSize[],
    allX: Float64Array,
    allY: Float64Array,
    hasGroups: boolean
  ) {
    const count = nodes.length
    this.count = count
    const x = (this.x = Float64Array.from(nodes, (node) => allX[node]!))
    const y = (this.y = Float64Array.from(nodes, (node) => allY[node]!))
    this.linksOf = nodes.map(() => [])
    const ends: number[] = []
    for (const [node, others] of this.near.entries())
      for (const other of others)
        if (other > node) {
          this.linksOf[node]!.push(ends.length / 2)
          this.linksOf[other]!.push(ends.length / 2)
          ends.push(node, other)
        }
    this.ends = Uint32Array.from(ends)
    this.linkCount = ends.length / 2
    this.lines = new Float64Array(4 * this.linkCount)
    const share = count / this.pivots.length
    this.weights = Float64Array.from({ length: count }, (_, hop) =>
      hop < 2 ? 0 : share / (hop * hop)
    )
    this.unit = this.findUnit()

    this.halfWidth = Float64Array.from(
      nodes,
      (node) => sizes[node]!.width / 2 + LINE_GAP
    )
    this.halfHeight = Float64Array.from(
      nodes,
      (node) => sizes[node]!.height / 2 + LINE_GAP
    )
    this.wanted = Float32Array.from(hops)
    this.widest = radius.reduce((a, b) => Math.max(a, b), 0)
    let length = 0
    for (let link = 0; link < this.linkCount; link++) {
      const a = ends[2 * link]!
      const b = ends[2 * link + 1]!
      length += Math.hypot(x[a]! - x[b]!, y[a]! - y[b]!) / this.linkCount
    }
    this.lengths = near.map((others, node) =>
      others.map((other) => {
        const drawn = Math.hypot(x[node]! - x[other]!, y[node]! - y[other]!)
        return hasGroups ? 1 + KEPT_DIFFERENCE * (drawn / length - 1) : 1
      })
    )
    const pad = 2 * length + 2 * this.widest
    this.left = x.reduce((a, b) => Math.min(a, b)) - pad
    this.right = x.reduce((a, b) => Math.max(a, b)) + pad
    this.top = y.reduce((a, b) => Math.min(a, b)) - pad
    this.bottom = y.reduce((a, b) => Math.max(a, b)) + pad
    const width = this.right - this.left
    const height = this.bottom - this.top
    this.cell = Math.max(0.7 * length, Math.sqrt((width * height) / 40_000))
    this.columns = Math.ceil(width / this.cell) + 1
    const cells = this.columns * (Math.ceil(height / this.cell) + 1)
    this.linkCells = Array.from({ length: cells }, () => [])
    this.nodeCells = Array.from({ length: cells }, () => [])
    this.centers = Array.from({ length: cells }, () => [])
    this.seenLinks = new Uint32Array(this.linkCount)
    this.seenNodes = new Uint32Array(count)
    this.fillCells()
  }

  private findUnit(): number {
    const { count, pivots, hops, x, y, near, weights } = this
    const pivotCount = pivots.length
    let drawn = 0
    let wanted = 0
    // A simple loop, because this runs in one go.
    for (let node = 0; node < count; node++) {
      const row = node * pivotCount
      for (let pivot = 0; pivot < pivotCount; pivot++) {
        const hop = hops[row + pivot]!
        const other = pivots[pivot]!
        const dx = x[node]! - x[other]!
        const dy = y[node]! - y[other]!
        const share = weights[hop]! * hop
        drawn += share * Math.sqrt(dx * dx + dy * dy)
        wanted += share * hop
      }
      for (const other of near[node]!) {
        drawn +=
          LINK_WEIGHT * Math.hypot(x[node]! - x[other]!, y[node]! - y[other]!)
        wanted += LINK_WEIGHT
      }
    }
    return (SCALE * drawn) / wanted
  }

  /** The picture as it is shows which nodes belong together, so keep it. */
  keepDistances(): void {
    const { count, pivots, x, y, wanted, unit } = this
    const pivotCount = pivots.length
    for (let node = 0; node < count; node++)
      for (let pivot = 0; pivot < pivotCount; pivot++) {
        const dx = x[node]! - x[pivots[pivot]!]!
        const dy = y[node]! - y[pivots[pivot]!]!
        wanted[node * pivotCount + pivot] =
          (SCALE * Math.sqrt(dx * dx + dy * dy)) / unit
      }
  }

  private fillCells(): void {
    for (const list of this.linkCells) list.length = 0
    for (const list of this.nodeCells) list.length = 0
    for (const list of this.centers) list.length = 0
    for (let node = 0; node < this.count; node++) this.addNode(node)
    for (let link = 0; link < this.linkCount; link++) this.addLink(link)
  }

  isInside(x: number, y: number): boolean {
    const { widest } = this
    return (
      x > this.left + widest &&
      x < this.right - widest &&
      y > this.top + widest &&
      y < this.bottom - widest
    )
  }

  moveTo(node: number, x: number, y: number): void {
    for (const link of this.linksOf[node]!) {
      const at = 4 * link
      const { lines } = this
      this.walk(lines[at]!, lines[at + 1]!, lines[at + 2]!, lines[at + 3]!)
      for (const cell of this.path) take(this.linkCells[cell]!, link)
    }
    this.surround(this.x[node]!, this.y[node]!, this.radius[node]!)
    for (const cell of this.path) take(this.nodeCells[cell]!, node)
    take(this.centers[this.cellAt(this.x[node]!, this.y[node]!)]!, node)
    this.x[node] = x
    this.y[node] = y
    this.addNode(node)
    for (const link of this.linksOf[node]!) this.addLink(link)
  }

  private addNode(node: number): void {
    this.surround(this.x[node]!, this.y[node]!, this.radius[node]!)
    for (const cell of this.path) this.nodeCells[cell]!.push(node)
    this.centers[this.cellAt(this.x[node]!, this.y[node]!)]!.push(node)
  }

  private cellAt(x: number, y: number): number {
    return (
      Math.floor((y - this.top) / this.cell) * this.columns +
      Math.floor((x - this.left) / this.cell)
    )
  }

  /** How close a place is to nodes that belong elsewhere. */
  strangeness(node: number, atX: number, atY: number): number {
    const { x, y, steps, count, centers, cell, columns } = this
    const reach = STRANGER_REACH * this.unit
    const first = Math.max(0, Math.floor((atX - reach - this.left) / cell))
    const last = Math.min(
      columns - 1,
      Math.floor((atX + reach - this.left) / cell)
    )
    const low = Math.max(0, Math.floor((atY - reach - this.top) / cell))
    const high = Math.min(
      centers.length / columns - 1,
      Math.floor((atY + reach - this.top) / cell)
    )
    let sum = 0
    for (let row = low; row <= high; row++)
      for (let column = first; column <= last; column++)
        for (const other of centers[row * columns + column]!) {
          const step = steps[node * count + other]!
          if (step < 3) continue
          const dx = atX - x[other]!
          const dy = atY - y[other]!
          const far = Math.sqrt(dx * dx + dy * dy) / reach
          if (far < 1) sum += (step - 2) * (1 - far)
        }
    return STRANGER_WEIGHT * sum
  }

  private addLink(link: number): void {
    const { x, y, ends, lines } = this
    const a = ends[2 * link]!
    const b = ends[2 * link + 1]!
    const at = 4 * link
    this.walk(
      (lines[at] = x[a]!),
      (lines[at + 1] = y[a]!),
      (lines[at + 2] = x[b]!),
      (lines[at + 3] = y[b]!)
    )
    for (const cell of this.path) this.linkCells[cell]!.push(link)
  }

  /** Collects the cells that a line touches. */
  private walk(ax: number, ay: number, bx: number, by: number): void {
    const { cell, left, top, columns, path } = this
    path.length = 0
    if (ax > bx) {
      let swap = ax
      ax = bx
      bx = swap
      swap = ay
      ay = by
      by = swap
    }
    const first = Math.floor((ax - left) / cell)
    const last = Math.floor((bx - left) / cell)
    const slope = bx > ax ? (by - ay) / (bx - ax) : 0
    for (let column = first; column <= last; column++) {
      const start =
        column === first ? ay : ay + (left + column * cell - ax) * slope
      const end =
        column === last ? by : ay + (left + (column + 1) * cell - ax) * slope
      const low = Math.floor((Math.min(start, end) - top) / cell)
      const high = Math.floor((Math.max(start, end) - top) / cell)
      for (let row = low; row <= high; row++) path.push(row * columns + column)
    }
  }

  /** Collects the cells around a place. */
  private surround(x: number, y: number, reach: number): void {
    const { cell, left, top, columns, path } = this
    path.length = 0
    const first = Math.floor((x - reach - left) / cell)
    const last = Math.floor((x + reach - left) / cell)
    const low = Math.floor((y - reach - top) / cell)
    const high = Math.floor((y + reach - top) / cell)
    for (let row = low; row <= high; row++)
      for (let column = first; column <= last; column++)
        path.push(row * columns + column)
  }

  /** How badly the distances to other nodes fit at a place. */
  strain(node: number, atX: number, atY: number): number {
    const { x, y, hops, pivots, weights, wanted, unit } = this
    const pivotCount = pivots.length
    const row = node * pivotCount
    let sum = 0
    for (let pivot = 0; pivot < pivotCount; pivot++) {
      const hop = hops[row + pivot]!
      const other = pivots[pivot]!
      const dx = atX - x[other]!
      const dy = atY - y[other]!
      const miss = Math.sqrt(dx * dx + dy * dy) / unit - wanted[row + pivot]!
      sum += weights[hop]! * miss * miss
    }
    const lengths = this.lengths[node]!
    for (const [link, other] of this.near[node]!.entries()) {
      const dx = atX - x[other]!
      const dy = atY - y[other]!
      const miss =
        Math.sqrt(dx * dx + dy * dy) / unit - this.link * lengths[link]!
      sum += LINK_WEIGHT * miss * miss
    }
    return sum
  }

  /** Finds the place that the distances to other nodes ask for. */
  pull(node: number): void {
    const { x, y, hops, pivots, weights, wanted, unit } = this
    const pivotCount = pivots.length
    const row = node * pivotCount
    const atX = x[node]!
    const atY = y[node]!
    let sumX = 0
    let sumY = 0
    let sum = 0
    for (let pivot = 0; pivot < pivotCount; pivot++) {
      const hop = hops[row + pivot]!
      const weight = weights[hop]!
      if (weight === 0) continue
      const other = pivots[pivot]!
      const dx = atX - x[other]!
      const dy = atY - y[other]!
      const stretch =
        (wanted[row + pivot]! * unit) / (Math.sqrt(dx * dx + dy * dy) || 1e-9)
      sumX += weight * (x[other]! + dx * stretch)
      sumY += weight * (y[other]! + dy * stretch)
      sum += weight
    }
    const lengths = this.lengths[node]!
    for (const [link, other] of this.near[node]!.entries()) {
      const dx = atX - x[other]!
      const dy = atY - y[other]!
      const stretch =
        (unit * this.link * lengths[link]!) /
        (Math.sqrt(dx * dx + dy * dy) || 1e-9)
      sumX += LINK_WEIGHT * (x[other]! + dx * stretch)
      sumY += LINK_WEIGHT * (y[other]! + dy * stretch)
      sum += LINK_WEIGHT
    }
    this.toX = sumX / sum
    this.toY = sumY / sum
  }

  /** How much room a node lacks at a place. Too little counts most. */
  crowding(node: number, atX: number, atY: number): number {
    const { x, y, radius, seenNodes } = this
    const own = radius[node]!
    this.surround(atX, atY, own)
    const round = ++this.round
    let sum = 0
    for (const cell of this.path)
      for (const other of this.nodeCells[cell]!) {
        if (seenNodes[other] === round || other === node) continue
        seenNodes[other] = round
        const dx = atX - x[other]!
        const dy = atY - y[other]!
        const room = own + radius[other]!
        const squared = dx * dx + dy * dy
        if (squared >= room * room) continue
        const missing = room - Math.sqrt(squared)
        sum += missing
        if (missing > MOST_MISSING) {
          sum += OVERLAP + 100 * (missing - MOST_MISSING)
        }
      }
    return (CROWDING_WEIGHT * sum) / this.unit
  }

  /**
   * What the links of a node cross at a place, and which nodes and links lie on
   * each other. Gives up beyond `most`.
   */
  tangle(node: number, atX: number, atY: number, most: number): number {
    const { x, y, ends, lines, seenLinks, seenNodes } = this
    const { linkCells, nodeCells, perCrossing, perCovered, path } = this
    let crossings = 0
    let covered = 0
    for (const link of this.linksOf[node]!) {
      const first = ends[2 * link]!
      const other = first === node ? ends[2 * link + 1]! : first
      const dx = x[other]! - atX
      const dy = y[other]! - atY
      this.walk(atX, atY, x[other]!, y[other]!)
      const round = ++this.round
      for (const cell of path) {
        const crossed = linkCells[cell]!
        for (let at = 0; at < crossed.length; at++) {
          const next = crossed[at]!
          if (seenLinks[next] === round) continue
          seenLinks[next] = round
          const line = 4 * next
          const ax = lines[line]! - atX
          const ay = lines[line + 1]! - atY
          const bx = lines[line + 2]! - atX
          const by = lines[line + 3]! - atY
          if (dx * ay - dy * ax > 0 === dx * by - dy * bx > 0) continue
          // The same for the ends of the first link, seen from the other one.
          const side = by * ax - bx * ay
          if (side > 0 === side + (bx - ax) * dy - (by - ay) * dx > 0) continue
          const a = ends[2 * next]!
          const b = ends[2 * next + 1]!
          if (a !== node && a !== other && b !== node && b !== other)
            crossings++
        }
        for (const next of nodeCells[cell]!) {
          if (seenNodes[next] === round) continue
          seenNodes[next] = round
          if (
            next !== node &&
            next !== other &&
            this.covers(
              next,
              x[next]!,
              y[next]!,
              atX,
              atY,
              x[other]!,
              y[other]!
            )
          )
            covered++
        }
      }
      if (crossings * perCrossing + covered * perCovered >= most)
        return Infinity
    }
    this.surround(atX, atY, this.radius[node]!)
    const round = ++this.round
    for (const cell of path)
      for (const next of linkCells[cell]!) {
        if (seenLinks[next] === round) continue
        seenLinks[next] = round
        const line = 4 * next
        if (
          ends[2 * next] !== node &&
          ends[2 * next + 1] !== node &&
          this.covers(
            node,
            atX,
            atY,
            lines[line]!,
            lines[line + 1]!,
            lines[line + 2]!,
            lines[line + 3]!
          )
        )
          covered++
      }
    this.crossings = crossings
    this.covered = covered
    return crossings * perCrossing + covered * perCovered
  }

  /** Whether a line runs through the box of a node. */
  private covers(
    node: number,
    atX: number,
    atY: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ): boolean {
    const width = this.halfWidth[node]!
    const height = this.halfHeight[node]!
    ax -= atX
    bx -= atX
    if ((ax > width && bx > width) || (ax < -width && bx < -width)) return false
    ay -= atY
    by -= atY
    if ((ay > height && by > height) || (ay < -height && by < -height))
      return false
    const dx = bx - ax
    const dy = by - ay
    return (
      Math.abs(dx * ay - dy * ax) < width * Math.abs(dy) + height * Math.abs(dx)
    )
  }

  /** Links should become as long as they are now on average. */
  measureLinks(): void {
    const { lines, linkCount } = this
    let length = 0
    for (let link = 0; link < linkCount; link++)
      length += Math.hypot(
        lines[4 * link]! - lines[4 * link + 2]!,
        lines[4 * link + 1]! - lines[4 * link + 3]!
      )
    this.link = length / linkCount / this.unit
  }
}

/** Whether `evenOut` improves such a part, wherever its nodes are. */
export function canEvenOut(
  nodes: readonly number[],
  neighbors: Neighbors
): boolean {
  const count = nodes.length
  if (countLinks(nodes, neighbors) > count * MOST_LINKS) return false
  const near = findNear(nodes, neighbors)
  // In a tree, leaves around their parent are clearer than equal distances.
  const ends = near.reduce((sum, others) => sum + others.length, 0)
  if (ends / 2 < count) return false
  return count <= MOST_GROUPED_NODES || shareOfTriangles(near) <= GROUPED
}

/**
 * Improves a connected part of a picture node by node. Every node tries a few
 * places and takes the best one: where distances match the number of links and
 * links are equally long, where links cross less and run through fewer nodes,
 * where it has room, and away from nodes that belong elsewhere. A step that
 * makes the picture worse by this measure is not taken.
 *
 * For parts that pass `canEvenOut`. Leaves those with very many crossings as
 * they are and returns false.
 */
export function* evenOut(
  nodes: readonly number[],
  neighbors: Neighbors,
  radii: readonly number[],
  sizes: readonly LayoutSize[],
  allX: Float64Array,
  allY: Float64Array
): Generator<void, boolean> {
  const count = nodes.length
  const near = findNear(nodes, neighbors)
  const hasGroups = shareOfTriangles(near) > GROUPED
  yield
  const pivots = choosePivots(count)
  const part = new Part(
    nodes,
    near,
    pivots,
    yield* measureHops(near, pivots),
    yield* measureSteps(near),
    Float64Array.from(nodes, (node) => radii[node]!),
    sizes,
    allX,
    allY,
    hasGroups
  )
  yield
  const { x, y, unit } = part
  if (!(unit > 0)) return false
  if (hasGroups) part.keepDistances()
  yield
  let strain = 0
  let crossings = 0
  let covered = 0
  for (let node = 0; node < count; node++) {
    strain += part.strain(node, x[node]!, y[node]!) / 2
    part.tangle(node, x[node]!, y[node]!, Infinity)
    // Both ends of both lines find a crossing. The third is the node itself.
    crossings += part.crossings / 4
    covered += part.covered / 3
    if (crossings > MOST_CROSSINGS * part.linkCount) return false
    yield
  }
  // One crossing less is worth a lot among few and little among many.
  part.perCrossing = strain / (crossings + 2.5)
  part.perCovered = (0.2 * strain) / (covered + 3)
  const random = createRandom()
  const rests = new Uint8Array(count)
  for (let round = 0; round < ROUNDS; round++) {
    part.measureLinks()
    const reach = unit * (1 - round / ROUNDS)
    for (let node = 0; node < count; node++) {
      yield
      if (rests[node]! > 0) {
        rests[node]!--
        continue
      }
      const fromX = x[node]!
      const fromY = y[node]!
      let lowest =
        part.strain(node, fromX, fromY) +
        part.crowding(node, fromX, fromY) +
        part.strangeness(node, fromX, fromY) +
        part.tangle(node, fromX, fromY, Infinity) -
        1e-9
      let bestX = fromX
      let bestY = fromY
      const attempt = (atX: number, atY: number) => {
        if (!part.isInside(atX, atY)) return
        let cost = part.strain(node, atX, atY)
        if (cost >= lowest) return
        cost += part.crowding(node, atX, atY)
        if (cost >= lowest) return
        cost += part.strangeness(node, atX, atY)
        if (cost >= lowest) return
        cost += part.tangle(node, atX, atY, lowest - cost)
        if (cost >= lowest) return
        lowest = cost
        bestX = atX
        bestY = atY
      }
      part.pull(node)
      const { toX, toY } = part
      for (const share of [1, 0.5, 0.25])
        attempt(fromX + (toX - fromX) * share, fromY + (toY - fromY) * share)
      const start = random()
      for (let turn = 0; turn < DIRECTIONS; turn++) {
        const angle = (start + turn / DIRECTIONS) * 2 * Math.PI
        const far = turn % 2 === 0 ? reach / 2 : reach
        attempt(toX + Math.cos(angle) * far, toY + Math.sin(angle) * far)
      }
      if (bestX === fromX && bestY === fromY) rests[node] = 1
      else part.moveTo(node, bestX, bestY)
    }
    yield
  }
  for (let push = 0; push < MOST_PUSHES; push++) {
    if (!isCrowded(x, y, part.radius)) break
    yield* pushApart(x, y, part.radius)
  }
  for (const [place, node] of nodes.entries()) {
    allX[node] = x[place]!
    allY[node] = y[place]!
  }
  return true
}

/** Whether any two nodes are too close. */
function isCrowded(
  x: Float64Array,
  y: Float64Array,
  radius: Float64Array
): boolean {
  const widest = radius.reduce((a, b) => Math.max(a, b), 0)
  const order = Uint32Array.from(x.keys()).sort((a, b) => x[a]! - x[b]!)
  for (const [at, node] of order.entries())
    for (let next = at + 1; next < order.length; next++) {
      const other = order[next]!
      const dx = x[other]! - x[node]!
      if (dx >= radius[node]! + widest) break
      const least = radius[node]! + radius[other]! - MOST_MISSING
      if (Math.hypot(dx, y[other]! - y[node]!) < least) return true
    }
  return false
}

/** Nodes that still lie too close push each other apart. */
function* pushApart(
  x: Float64Array,
  y: Float64Array,
  radius: Float64Array
): Generator<void, void> {
  yield* applyFlatForces(
    {
      x,
      y,
      mass: new Float64Array(x.length).fill(1),
      radius: radius.map((room) => room - PUSHED_MISSING / 2)
    },
    {
      source: new Uint32Array(0),
      target: new Uint32Array(0),
      weight: new Float64Array(0),
      length: new Float64Array(0)
    },
    {
      ticks: PUSH_TICKS,
      startAlpha: 1,
      finalAlpha: 1,
      charge: 0,
      centerStrength: 0,
      collisionTicks: PUSH_TICKS
    }
  )
}

/** Several links between the same two nodes count more than once. */
function countLinks(nodes: readonly number[], { offsets }: Neighbors): number {
  return (
    nodes.reduce((sum, node) => sum + offsets[node + 1]! - offsets[node]!, 0) /
    2
  )
}

/** The other ends of the links of each node, each one once. */
function findNear(
  nodes: readonly number[],
  { offsets, targets }: Neighbors
): number[][] {
  const places = new Map(nodes.map((node, place) => [node, place]))
  return nodes.map((node) => [
    ...new Set(
      Array.from(
        targets.subarray(offsets[node]!, offsets[node + 1]!),
        (target) => places.get(target)!
      )
    )
  ])
}

/** How often two neighbors of a node are linked to each other as well. */
function shareOfTriangles(near: readonly (readonly number[])[]): number {
  const seen = new Int32Array(near.length).fill(-1)
  let pairs = 0
  let linked = 0
  for (const [node, others] of near.entries()) {
    pairs += others.length * (others.length - 1)
    for (const other of others) seen[other] = node
    for (const other of others)
      for (const next of near[other]!) if (seen[next] === node) linked++
  }
  return pairs > 0 ? linked / pairs : 0
}

function take(list: number[], value: number): void {
  const last = list.pop()!
  if (last !== value) list[list.indexOf(value)] = last
}

function choosePivots(count: number): Uint32Array {
  const order = Uint32Array.from({ length: count }, (_, node) => node)
  if (count <= PIVOT_COUNT) return order
  const random = createRandom()
  for (let at = 0; at < PIVOT_COUNT; at++) {
    const other = at + Math.floor(random() * (count - at))
    const node = order[at]!
    order[at] = order[other]!
    order[other] = node
  }
  return order.slice(0, PIVOT_COUNT)
}

/** The number of links between every two nodes, up to `MOST_STEPS`. */
function* measureSteps(
  near: readonly (readonly number[])[]
): Generator<void, Uint8Array> {
  const count = near.length
  const steps = new Uint8Array(count * count).fill(MOST_STEPS)
  for (let start = 0; start < count; start++) {
    const row = start * count
    steps[row + start] = 0
    let edge = [start]
    for (let step = 1; step < MOST_STEPS && edge.length > 0; step++) {
      const next: number[] = []
      for (const node of edge)
        for (const other of near[node]!)
          if (steps[row + other] === MOST_STEPS) {
            steps[row + other] = step
            next.push(other)
          }
      edge = next
    }
    if (start % SEARCHES_PER_TURN === 0) yield
  }
  return steps
}

/** The number of links from every node to every pivot, node by node. */
function* measureHops(
  near: readonly (readonly number[])[],
  pivots: Uint32Array
): Generator<void, Uint16Array> {
  const count = near.length
  const hops = new Uint16Array(count * pivots.length)
  const from = new Uint16Array(count)
  const queue = new Uint32Array(count)
  const seen = new Int32Array(count).fill(-1)
  for (const [pivot, start] of pivots.entries()) {
    queue[0] = start
    seen[start] = pivot
    from[start] = 0
    let size = 1
    for (let at = 0; at < size; at++) {
      const node = queue[at]!
      for (const other of near[node]!) {
        if (seen[other] === pivot) continue
        seen[other] = pivot
        from[other] = from[node]! + 1
        queue[size++] = other
      }
    }
    for (let node = 0; node < count; node++)
      hops[node * pivots.length + pivot] = from[node]!
    if (pivot % SEARCHES_PER_TURN === 0) yield
  }
  return hops
}
