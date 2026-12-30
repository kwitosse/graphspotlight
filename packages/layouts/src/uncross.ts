import { createRandom, type Neighbors } from './distance-positions.js'

const FEWEST_NODES = 6
const MOST_NODES = 400
/** With more links per node, most crossings cannot be avoided. */
const MOST_LINKS = 1.6
/** How often every node may try another place. */
const TRIES = 100
/** Larger parts get fewer tries, so the wait stays short. */
const MOST_WORK = 9e6
const TRIES_PER_TURN = 64
/** What one crossing costs, next to `strain`. */
const CROSSING = 20
/** How much more the length of a link counts than other distances. */
const LINK_WEIGHT = 8
/** Nodes closer than this, in links, are in each other's way. */
const ROOM = 0.8
const CROWDING = 8
/** How much worse a picture may get on the way to a better one. */
const FIRST_HEAT = 10
const LAST_HEAT = 0.3
/** The share of tries for nodes with links that cross others. */
const TANGLED = 0.8
/** The share of tries that leave the branches of a node where they are. */
const ALONE = 0.2
/** The share of tries near by. The others go next to a neighbor. */
const NEAR_BY = 0.5

/**
 * Forces only find the closest arrangement, and it often has two or three times
 * as many crossings as the graph needs. Moves single nodes, with the branches
 * that hang on them, to where fewer links cross. Distances count as well, so
 * links do not get longer for it. This is simulated annealing: early on, worse
 * places are fine, too.
 */
export function* uncross(
  nodes: readonly number[],
  neighbors: Neighbors,
  allX: Float64Array,
  allY: Float64Array
): Generator<void, void> {
  const count = nodes.length
  if (count < FEWEST_NODES || count > MOST_NODES) return
  const picture = new Picture(nodes, neighbors, allX, allY)
  const { linkCount, x, y } = picture
  // A tree has no crossing that turned branches do not solve.
  if (linkCount < count || linkCount > MOST_LINKS * count) return
  let tangled = picture.findTangled()
  if (tangled.length === 0) return
  yield
  picture.measure()
  yield
  const random = createRandom()
  const pick = (from: readonly number[]) =>
    from[Math.floor(random() * from.length)]!
  const tries = Math.min(TRIES * count, MOST_WORK / (count + 5 * linkCount))
  for (let at = 0; at < tries; at++) {
    if (at % TRIES_PER_TURN === TRIES_PER_TURN - 1) yield
    if (at % count === count - 1) {
      tangled = picture.findTangled()
      if (tangled.length === 0) break
    }
    const share = at / tries
    const node =
      random() < TANGLED ? pick(tangled) : Math.floor(random() * count)
    const branch = picture.branches[node]!
    const moved = random() < ALONE ? [node] : branch
    if (moved.length > count / 2) continue
    let toX = x[node]!
    let toY = y[node]!
    let turn = 0
    if (random() < NEAR_BY) {
      const reach = 0.3 + 3 * (1 - share)
      toX += (random() - 0.5) * reach
      toY += (random() - 0.5) * reach
    } else {
      const holder = picture.holders[node]!
      const beside = holder >= 0 ? holder : pick(picture.near[node]!)
      const angle = random() * 2 * Math.PI
      const away = 0.8 + 0.6 * random()
      // A branch keeps pointing away from the node that it hangs on.
      if (holder >= 0)
        turn = angle - Math.atan2(toY - y[beside]!, toX - x[beside]!)
      toX = x[beside]! + Math.cos(angle) * away
      toY = y[beside]! + Math.sin(angle) * away
    }
    const heat = FIRST_HEAT * (LAST_HEAT / FIRST_HEAT) ** share
    picture.tryPlace(
      node,
      moved,
      toX,
      toY,
      turn,
      -heat * Math.log(1 - random())
    )
  }
  for (const [place, node] of nodes.entries()) {
    allX[node] = x[place]! * picture.unit
    allY[node] = y[place]! * picture.unit
  }
}

/** A connected part, measured in links. */
class Picture {
  readonly x: Float64Array
  readonly y: Float64Array
  /** The length of a link that fits all distances best. */
  unit = 1
  /** Every other node that a node is linked to, once. */
  readonly near: readonly (readonly number[])[]
  readonly linkCount: number
  /** The node that a branch hangs on, for the first node of the branch. */
  readonly holders: Int32Array
  /** A node and everything that hangs on it. */
  readonly branches: readonly (readonly number[])[]

  private readonly count: number
  private readonly from: Uint32Array
  private readonly to: Uint32Array
  private readonly linksOf: readonly (readonly number[])[]
  /** How many links lie between every two nodes, node by node. */
  private readonly hops: Uint16Array
  private readonly moves: Uint8Array
  private readonly follows: Uint8Array
  /**
   * What every two nodes cost because of their distance, node by node, and the
   * sum for each node. Most tries fail, so knowing the cost of the picture as it
   * is saves half of the work.
   */
  private readonly strains: Float64Array
  private readonly strainOf: Float64Array
  /** Which links cross, link by link, and how many others each one crosses. */
  private readonly crossed: Uint8Array
  private readonly crossingsOf: Uint16Array

  constructor(
    nodes: readonly number[],
    { offsets, targets }: Neighbors,
    allX: Float64Array,
    allY: Float64Array
  ) {
    const count = nodes.length
    this.count = count
    this.x = Float64Array.from(nodes, (node) => allX[node]!)
    this.y = Float64Array.from(nodes, (node) => allY[node]!)
    const places = new Map(nodes.map((node, place) => [node, place]))
    const near = nodes.map((node) => [
      ...new Set(
        Array.from(
          targets.subarray(offsets[node]!, offsets[node + 1]!),
          (target) => places.get(target)!
        )
      )
    ])
    this.near = near
    const links = near.flatMap((others, node) =>
      others.filter((other) => other > node).map((other) => [node, other])
    )
    this.linkCount = links.length
    this.from = Uint32Array.from(links, (link) => link[0]!)
    this.to = Uint32Array.from(links, (link) => link[1]!)
    const linksOf: number[][] = nodes.map(() => [])
    for (const [link, ends] of links.entries())
      for (const end of ends) linksOf[end]!.push(link)
    this.linksOf = linksOf
    this.hops = new Uint16Array(count * count)
    this.moves = new Uint8Array(count)
    this.follows = new Uint8Array(links.length)
    this.strains = new Float64Array(count * count)
    this.strainOf = new Float64Array(count)
    this.crossed = new Uint8Array(links.length * links.length)
    this.crossingsOf = new Uint16Array(links.length)
    this.readCrossings([...links.keys()])

    const holders = new Int32Array(count).fill(-1)
    const branches = nodes.map((_, node) => [node])
    const left = near.map((others) => others.length)
    const loose = [...left.keys()].filter((node) => left[node] === 1)
    for (const node of loose) {
      const holder = near[node]!.find((other) => holders[other]! < 0)
      if (holder === undefined) continue
      holders[node] = holder
      branches[holder]!.push(...branches[node]!)
      if (--left[holder]! === 1) loose.push(holder)
    }
    this.holders = holders
    this.branches = branches
  }

  /** Counts the links between nodes and scales the picture to match them. */
  measure(): void {
    const { count, hops, near, x, y } = this
    let squares = 0
    let sum = 0
    for (let start = 0; start < count; start++) {
      const row = start * count
      const queue = [start]
      for (const node of queue)
        for (const other of near[node]!)
          if (other !== start && hops[row + other] === 0) {
            hops[row + other] = hops[row + node]! + 1
            queue.push(other)
          }
      for (let other = 0; other < start; other++) {
        const length =
          Math.hypot(x[start]! - x[other]!, y[start]! - y[other]!) /
          hops[row + other]!
        squares += length * length
        sum += length
      }
    }
    this.unit = squares / sum || 1
    for (let node = 0; node < count; node++) {
      x[node]! /= this.unit
      y[node]! /= this.unit
    }
    this.readStrains([...x.keys()])
  }

  /** The ends of all links that cross others. */
  findTangled(): number[] {
    const { from, to, linkCount, crossed, crossingsOf } = this
    const found = new Set<number>()
    for (let link = 0; link < linkCount; link++) {
      if (crossingsOf[link] === 0) continue
      for (let other = 0; other < link; other++)
        if (crossed[link * linkCount + other] === 1)
          for (const line of [link, other]) {
            found.add(from[line]!)
            found.add(to[line]!)
          }
    }
    return [...found]
  }

  /** Moves nodes, unless the picture gets worse by more than `worsening`. */
  tryPlace(
    node: number,
    moved: readonly number[],
    toX: number,
    toY: number,
    turn: number,
    worsening: number
  ): void {
    const { x, y, moves, follows } = this
    for (const each of moved) moves[each] = 1
    const links: number[] = []
    for (const each of moved)
      for (const link of this.linksOf[each]!) {
        if (follows[link] === 1) continue
        follows[link] = 1
        links.push(link)
      }
    const most = this.knownCost(moved, links) + worsening
    const beforeX = moved.map((each) => x[each]!)
    const beforeY = moved.map((each) => y[each]!)
    const middleX = x[node]!
    const middleY = y[node]!
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    for (const [index, each] of moved.entries()) {
      const dx = beforeX[index]! - middleX
      const dy = beforeY[index]! - middleY
      x[each] = toX + dx * cos - dy * sin
      y[each] = toY + dx * sin + dy * cos
    }
    if (this.isWorse(moved, links, most))
      for (const [index, each] of moved.entries()) {
        x[each] = beforeX[index]!
        y[each] = beforeY[index]!
      }
    else {
      this.readStrains(moved)
      this.readCrossings(links)
    }
    for (const each of moved) moves[each] = 0
    for (const link of links) follows[link] = 0
  }

  /** What the places of some nodes and their links cost, without each other. */
  private knownCost(
    moved: readonly number[],
    links: readonly number[]
  ): number {
    const { count, strains, strainOf, linkCount, crossed, crossingsOf } = this
    let sum = 0
    for (const node of moved) {
      sum += strainOf[node]!
      for (const other of moved) sum -= strains[node * count + other]!
    }
    for (const link of links) {
      let crossings = crossingsOf[link]!
      for (const other of links) crossings -= crossed[link * linkCount + other]!
      sum += crossings * CROSSING
    }
    return sum
  }

  /** Whether the places of some nodes and their links now cost more. */
  private isWorse(
    moved: readonly number[],
    links: readonly number[],
    most: number
  ): boolean {
    const { count, x, y, hops, moves, follows, from, to, linkCount } = this
    let sum = 0
    // Both loops write out `strain` and `crosses`. They run millions of times.
    for (const node of moved) {
      const row = node * count
      const atX = x[node]!
      const atY = y[node]!
      for (let other = 0; other < count; other++) {
        if (moves[other] === 1) continue
        const dx = x[other]! - atX
        const dy = y[other]! - atY
        const away = Math.sqrt(dx * dx + dy * dy)
        const hop = hops[row + other]!
        const strain = away / hop - 1
        sum += (hop === 1 ? LINK_WEIGHT : 1) * strain * strain
        if (away < ROOM) sum += CROWDING * (ROOM - away)
        if (sum > most) return true
      }
    }
    for (const link of links) {
      const a = from[link]!
      const b = to[link]!
      const ax = x[a]!
      const ay = y[a]!
      const bx = x[b]! - ax
      const by = y[b]! - ay
      for (let other = 0; other < linkCount; other++) {
        const c = from[other]!
        const d = to[other]!
        const cx = x[c]! - ax
        const cy = y[c]! - ay
        const dx = x[d]! - ax
        const dy = y[d]! - ay
        if (bx * cy - by * cx > 0 === bx * dy - by * dx > 0) continue
        if (follows[other] === 1 || a === c || a === d || b === c || b === d)
          continue
        const wayX = dx - cx
        const wayY = dy - cy
        if (
          wayY * cx - wayX * cy > 0 !==
          wayX * (by - cy) - wayY * (bx - cx) > 0
        ) {
          sum += CROSSING
          if (sum > most) return true
        }
      }
    }
    return false
  }

  /** What two nodes cost at this distance. */
  private strain(node: number, other: number, dx: number, dy: number): number {
    const away = Math.sqrt(dx * dx + dy * dy)
    const hop = this.hops[node * this.count + other]!
    const strain = away / hop - 1
    const cost = (hop === 1 ? LINK_WEIGHT : 1) * strain * strain
    return away < ROOM ? cost + CROWDING * (ROOM - away) : cost
  }

  private readStrains(nodes: readonly number[]): void {
    const { count, x, y, strains, strainOf } = this
    for (const node of nodes) {
      let sum = 0
      for (let other = 0; other < count; other++) {
        if (other === node) continue
        const cost = this.strain(
          node,
          other,
          x[other]! - x[node]!,
          y[other]! - y[node]!
        )
        sum += cost
        strainOf[other]! += cost - strains[other * count + node]!
        strains[node * count + other] = strains[other * count + node] = cost
      }
      strainOf[node] = sum
    }
  }

  private readCrossings(links: readonly number[]): void {
    const { linkCount, crossed, crossingsOf } = this
    for (const link of links)
      for (let other = 0; other < linkCount; other++) {
        const now = this.crosses(link, other) ? 1 : 0
        const change = now - crossed[link * linkCount + other]!
        if (change === 0) continue
        crossed[link * linkCount + other] = now
        crossed[other * linkCount + link] = now
        crossingsOf[link]! += change
        crossingsOf[other]! += change
      }
  }

  private crosses(link: number, other: number): boolean {
    const { x, y } = this
    const a = this.from[link]!
    const b = this.to[link]!
    const c = this.from[other]!
    const d = this.to[other]!
    const ax = x[a]!
    const ay = y[a]!
    const bx = x[b]! - ax
    const by = y[b]! - ay
    const cx = x[c]! - ax
    const cy = y[c]! - ay
    const dx = x[d]! - ax
    const dy = y[d]! - ay
    if (bx * cy - by * cx > 0 === bx * dy - by * dx > 0) return false
    if (a === c || a === d || b === c || b === d) return false
    const wayX = dx - cx
    const wayY = dy - cy
    return wayY * cx - wayX * cy > 0 !== wayX * (by - cy) - wayY * (bx - cx) > 0
  }
}
