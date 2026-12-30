import { orderCircle } from './arrangements/circle-order.js'

const TAU = Math.PI * 2
/** Places on a ring that a node can move to. */
const PLACES = 36
/** Looked at pairs of lines, after which the picture is good enough. */
const MAX_WORK = 6_000_000
const MAX_PASSES = 12
/** An earlier picture stays unless a new one is this much better. */
const WORTH = { share: 1.5, amount: 6 } as const
/** Turns of the whole picture to choose from. */
const TURNS = 72
/** A name below a node is about this wide, seen from the node. */
const NAME_ANGLE = Math.PI / 4
/** What is worse than one crossing, and what is not as bad. */
const COST = { behind: 2, length: 0.25, crowded: 0.12 } as const

export interface LinkedRingOptions {
  /** Nodes by distance from the root. The first ring is the root alone. */
  readonly rings: readonly (readonly string[])[]
  readonly radii: readonly number[]
  /** Each pair of linked nodes once. */
  readonly links: readonly (readonly [string, string])[]
  /** Radius of the circle around a node with its padding. */
  readonly body: (key: string) => number
  readonly nodeGap: number
  /** The angles of an earlier picture with the same root. */
  readonly previous?: ReadonlyMap<string, number> | undefined
}

/**
 * Finds an angle for each node on its ring so that linked nodes are close, few
 * lines cross and no line runs behind a node. It never puts two nodes closer
 * together than `nodeGap`.
 *
 * After a small change, the nodes of an earlier picture stay where they are.
 */
export function placeByLinks(options: LinkedRingOptions): {
  readonly angles: ReadonlyMap<string, number>
  readonly isKept: boolean
} {
  const fresh = new Rings(options)
  fresh.start()
  fresh.improve()
  let rings = fresh
  if (options.previous) {
    const kept = new Rings(options)
    kept.improve(kept.startFrom(options.previous))
    if (kept.cost() <= WORTH.share * fresh.cost() + WORTH.amount) rings = kept
  }
  return {
    angles: new Map(rings.keys.map((key, node) => [key, rings.angles[node]!])),
    isKept: rings !== fresh
  }
}

/**
 * The turn of the picture that leaves the space below a node free, where its
 * name goes. The root counts most.
 */
export function turnForNames(
  points: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
  links: LinkedRingOptions['links'],
  /** How much the name below a node matters. */
  weight: (key: string) => number
): number {
  const ways = links.flatMap(([a, b]) => {
    const from = points.get(a)!
    const to = points.get(b)!
    const angle = Math.atan2(to.y - from.y, to.x - from.x)
    return [
      { angle, weight: weight(a) },
      { angle: angle + Math.PI, weight: weight(b) }
    ]
  })
  let best = 0
  let least = Infinity
  for (let step = 0; step < TURNS; step++) {
    const turn = (step / TURNS) * TAU
    let cost = 0
    for (const way of ways) {
      const off = Math.abs(between(Math.PI / 2, way.angle + turn))
      if (off < NAME_ANGLE) cost += way.weight * (1 - off / NAME_ANGLE)
    }
    if (cost < least - 1e-9) {
      least = cost
      best = turn
    }
  }
  return best
}

/** The way from one angle to another, at most half a turn. */
function between(from: number, to: number): number {
  const turn = (((to - from) % TAU) + TAU) % TAU
  return turn > Math.PI ? turn - TAU : turn
}

class Rings {
  readonly keys: readonly string[]
  readonly angles: Float64Array
  private readonly x: Float64Array
  private readonly y: Float64Array
  private readonly ringOf: Int32Array
  private readonly members: readonly (readonly number[])[]
  private readonly neighbors: readonly number[][]
  /** Both ends of each link. */
  private readonly sources: Int32Array
  private readonly targets: Int32Array
  private readonly linksOf: readonly number[][]
  private readonly clearance: Float64Array
  /** The smallest angle between two nodes of a ring. */
  private readonly gaps: readonly number[]
  private work = 0

  constructor(private readonly options: LinkedRingOptions) {
    const { rings, radii, body, nodeGap } = options
    this.keys = rings.flat()
    const numbers = new Map(this.keys.map((key, node) => [key, node]))
    this.members = rings.map((ring) => ring.map((key) => numbers.get(key)!))
    this.sources = Int32Array.from(options.links, ([a]) => numbers.get(a)!)
    this.targets = Int32Array.from(options.links, ([, b]) => numbers.get(b)!)
    this.neighbors = this.keys.map(() => [])
    this.linksOf = this.keys.map(() => [])
    this.sources.forEach((a, link) => {
      const b = this.targets[link]!
      this.neighbors[a]!.push(b)
      this.neighbors[b]!.push(a)
      this.linksOf[a]!.push(link)
      this.linksOf[b]!.push(link)
    })
    const count = this.keys.length
    this.angles = new Float64Array(count)
    this.x = new Float64Array(count)
    this.y = new Float64Array(count)
    this.ringOf = new Int32Array(count)
    this.members.forEach((ring, level) => {
      for (const node of ring) this.ringOf[node] = level
    })
    this.clearance = Float64Array.from(
      this.keys,
      (key) => body(key) + nodeGap / 4
    )
    this.gaps = rings.map((ring, level) => {
      if (ring.length < 2) return 0
      const widest = ring.reduce((most, key) => Math.max(most, body(key)), 0)
      const chord = (2 * widest + nodeGap) / (2 * radii[level]!)
      return Math.min(2 * Math.asin(Math.min(1, chord)), TAU / ring.length)
    })
  }

  /** Every ring takes its order from one circle with few crossings. */
  start(): void {
    const around = orderCircle(
      this.neighbors.map((own, node) =>
        node === 0 ? [] : own.filter((other) => other !== 0)
      )
    ).filter((node) => node !== 0)
    around.forEach((node, index) => {
      this.angles[node] = (index / around.length) * TAU
    })
    this.settle()
  }

  /** Starts from an earlier picture and returns the nodes that are new. */
  startFrom(previous: ReadonlyMap<string, number>): ReadonlySet<number> {
    const added = new Set<number>()
    this.keys.forEach((key, node) => {
      const angle = previous.get(key)
      if (angle !== undefined) this.angles[node] = angle
      else if (node > 0) added.add(node)
    })
    const waiting = new Set(added)
    this.settle(waiting)
    // From the inner ring outward, next to a neighbor that has a place.
    for (const node of added) {
      const wish =
        this.wayToNeighbors(node, (other) => !waiting.has(other)) ?? 0
      waiting.delete(node)
      const free = this.findFree(node, wish, waiting)
      this.put(node, free ?? wish)
      // Without a gap that is large enough, the others make room.
      if (free === undefined) this.settleRing(this.ringOf[node]!, waiting)
    }
    return added
  }

  /** The free place on the ring that is closest to an angle. */
  private findFree(
    node: number,
    wish: number,
    waiting: ReadonlySet<number>
  ): number | undefined {
    const level = this.ringOf[node]!
    const gap = this.gaps[level]!
    // The closest one touches a neighbor, if the wish itself is taken.
    return [
      wish,
      ...this.members[level]!.filter(
        (other) => other !== node && !waiting.has(other)
      ).flatMap((other) => [
        this.angles[other]! - gap,
        this.angles[other]! + gap
      ])
    ]
      .sort((a, b) => Math.abs(between(wish, a)) - Math.abs(between(wish, b)))
      .find((angle) => this.isFree(node, angle, waiting))
  }

  private settle(waiting?: ReadonlySet<number>): void {
    for (const level of this.members.keys()) this.settleRing(level, waiting)
  }

  /** Nodes that are still waiting for a place take no room. */
  private settleRing(level: number, waiting?: ReadonlySet<number>): void {
    if (level === 0) return
    const ring = this.members[level]!.filter((node) => !waiting?.has(node))
    if (ring.length > 0) this.separate(ring, this.gaps[level]!)
    for (const node of ring) this.put(node, this.angles[node]!)
  }

  /** The middle of the directions to the neighbors, except the root. */
  private wayToNeighbors(
    node: number,
    counts: (other: number) => boolean = () => true
  ): number | undefined {
    let [x, y] = [0, 0]
    for (const other of this.neighbors[node]!)
      if (other !== 0 && counts(other)) {
        x += Math.cos(this.angles[other]!)
        y += Math.sin(this.angles[other]!)
      }
    return Math.hypot(x, y) > 1e-6 ? Math.atan2(y, x) : undefined
  }

  /** What is wrong with the whole picture. */
  cost(): number {
    let sum = 0
    // The lines of the root count at their other end.
    for (let node = 1; node < this.keys.length; node++) sum += this.costOf(node)
    return sum
  }

  /** Moves nodes along their ring until they are at least `gap` apart. */
  private separate(ring: readonly number[], gap: number): void {
    for (const node of ring)
      this.angles[node] = ((this.angles[node]! % TAU) + TAU) % TAU
    const order = [...ring].sort((a, b) => this.angles[a]! - this.angles[b]!)
    // Cut the ring open where most room is.
    let cut = 0
    let widest = -1
    order.forEach((node, index) => {
      const before = order[(index || order.length) - 1]!
      const room =
        this.angles[node]! - this.angles[before]! + (index === 0 ? TAU : 0)
      if (room > widest) {
        widest = room
        cut = index
      }
    })
    const line = [...order.slice(cut), ...order.slice(0, cut)]
    // Nodes that touch form a block around the middle of their wishes.
    const blocks: { sum: number; size: number }[] = []
    line.forEach((node, index) => {
      const turned = index >= order.length - cut ? TAU : 0
      let block = { sum: this.angles[node]! + turned - index * gap, size: 1 }
      for (;;) {
        const last = blocks.at(-1)
        if (!last || last.sum / last.size <= block.sum / block.size) break
        blocks.pop()
        block = { sum: last.sum + block.sum, size: last.size + block.size }
      }
      blocks.push(block)
    })
    const placed = blocks.flatMap(({ sum, size }) =>
      Array.from({ length: size }, () => sum / size)
    )
    const span = placed.at(-1)! - placed[0]! + (line.length - 1) * gap
    const isFull = span > TAU - gap
    line.forEach((node, index) => {
      this.angles[node] = isFull
        ? placed[0]! + (index / line.length) * TAU
        : placed[index]! + index * gap
    })
  }

  private put(node: number, angle: number): void {
    const radius = this.options.radii[this.ringOf[node]!]!
    this.angles[node] = angle
    this.x[node] = Math.cos(angle) * radius
    this.y[node] = Math.sin(angle) * radius
  }

  /** Moves nodes to better places. With `only`, the others stay. */
  improve(only?: ReadonlySet<number>): void {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      let moved = false
      for (let level = 1; level < this.members.length; level++)
        for (const node of this.members[level]!) {
          if (this.work > MAX_WORK) return
          if (only) {
            if (only.has(node) && this.moveNode(node)) moved = true
          } else if (this.moveNode(node) || this.swapNode(node)) moved = true
        }
      if (!moved) return
    }
  }

  private moveNode(node: number): boolean {
    const from = this.angles[node]!
    const before = this.costOf(node)
    let best = from
    let least = before - 1e-6
    const places = Array.from(
      { length: PLACES },
      (_, index) => from + ((index + 1) / (PLACES + 1)) * TAU
    )
    const near = this.wayToNeighbors(node)
    if (near !== undefined) places.push(near)
    for (const step of [0.25, 0.5])
      places.push(from + (step / PLACES) * TAU, from - (step / PLACES) * TAU)
    for (const angle of places) {
      if (!this.isFree(node, angle)) continue
      this.put(node, angle)
      const cost = this.costOf(node, least)
      if (cost < least) {
        least = cost
        best = angle
      }
    }
    this.put(node, best)
    return best !== from
  }

  private swapNode(node: number): boolean {
    for (const other of this.members[this.ringOf[node]!]!) {
      if (other <= node || this.work > MAX_WORK) continue
      const [a, b] = [this.angles[node]!, this.angles[other]!]
      const before = this.costOf(node) + this.costOf(other)
      this.put(node, b)
      this.put(other, a)
      if (this.costOf(node) + this.costOf(other) < before - 1e-6) return true
      this.put(node, a)
      this.put(other, b)
    }
    return false
  }

  private isFree(
    node: number,
    angle: number,
    waiting?: ReadonlySet<number>
  ): boolean {
    const level = this.ringOf[node]!
    const gap = this.gaps[level]! - 1e-9
    return this.members[level]!.every(
      (other) =>
        other === node ||
        waiting?.has(other) ||
        Math.abs(between(this.angles[other]!, angle)) >= gap
    )
  }

  /** What is wrong with the lines of a node. Stops above the limit. */
  private costOf(node: number, limit = Infinity): number {
    const { x, y, sources, targets, clearance } = this
    const level = this.ringOf[node]!
    const ring = this.members[level]!
    const own = this.linksOf[node]!
    let cost = 0
    const even = TAU / ring.length
    for (const other of ring)
      if (other !== node) {
        const room = Math.abs(between(this.angles[other]!, this.angles[node]!))
        if (room < even) cost += COST.crowded * (even / room - 1)
      }
    const nodeX = x[node]!
    const nodeY = y[node]!
    const radius = this.options.radii[level]!
    for (const link of own) {
      const other = sources[link]! + targets[link]! - node
      const length = Math.hypot(x[other]! - nodeX, y[other]! - nodeY)
      cost += (COST.length * length) / radius
    }
    for (const link of own) {
      if (cost >= limit) return cost
      const end = sources[link]! + targets[link]! - node
      const dx = x[end]! - nodeX
      const dy = y[end]! - nodeY
      this.work += sources.length + x.length
      for (let index = 0; index < sources.length; index++) {
        const a = sources[index]!
        const b = targets[index]!
        if (a === node || b === node || a === end || b === end) continue
        const ax = x[a]! - nodeX
        const ay = y[a]! - nodeY
        const bx = x[b]! - nodeX
        const by = y[b]! - nodeY
        // Both ends lie on different sides of the other line, in both directions.
        if ((dx * ay - dy * ax) * (dx * by - dy * bx) >= 0) continue
        const wayX = bx - ax
        const wayY = by - ay
        const start = wayY * ax - wayX * ay
        const stop = wayX * (dy - ay) - wayY * (dx - ax)
        if (start * stop < 0) cost++
      }
      for (let other = 0; other < x.length; other++)
        if (
          other !== node &&
          other !== end &&
          isNear(
            x[other]! - nodeX,
            y[other]! - nodeY,
            dx,
            dy,
            clearance[other]!
          )
        )
          cost += COST.behind
    }
    // Lines of other nodes that run behind this one.
    this.work += sources.length
    for (let index = 0; index < sources.length; index++) {
      const a = sources[index]!
      const b = targets[index]!
      if (
        a !== node &&
        b !== node &&
        isNear(
          nodeX - x[a]!,
          nodeY - y[a]!,
          x[b]! - x[a]!,
          y[b]! - y[a]!,
          clearance[node]!
        )
      )
        cost += COST.behind
    }
    return cost
  }
}

/** Whether a line from the origin to (dx, dy) passes this close to a point. */
function isNear(
  x: number,
  y: number,
  dx: number,
  dy: number,
  distance: number
): boolean {
  const along = x * dx + y * dy
  const square = dx * dx + dy * dy
  if (along <= 0 || along >= square) return false
  const across = x * dy - y * dx
  return across * across < distance * distance * square
}
