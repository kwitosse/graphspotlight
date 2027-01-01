import type { Point } from '@graphspotlight/core'

import { buildNeighbors, type Neighbors } from './distance-positions.js'
import { untangle } from './untangle.js'
import { applyFlatForces } from './flat-forces.js'

/** With more changes than this share of the nodes, a full run looks better. */
const MOST_CHANGES = 0.2
/** How far around a change nodes may move, in usual link lengths. */
const REACH = 8
const LEAST_REACH = 2
/** In a small picture, less: that many lengths for the root of its nodes. */
const REACH_PER_SIDE = 0.35
/** How much a node at that distance follows the forces. */
const LEAST_MOBILITY = 0.3
/** Nodes with more links than this do not carry a change any further. */
const BUSY_NODE = 24
/** How many links a change is carried on, wherever they lead. */
const STEPS = 2
/** How much such a node follows the forces, compared to one nearby. */
const STEP_SHARE = 0.4
/** How many nodes move out of a tangle for every node that changed. */
const TIDIED_PER_CHANGE = 8
const MOST_TIDIED = 200
const TICKS = 60
/** Beyond this size, fewer steps keep the wait short. */
const FULL_TICK_NODES = 3000
const MIN_TICKS = 16
/**
 * A fresh picture is not at rest under these forces, so stronger ones would
 * move all nodes around a change, not only those that have to.
 */
const FORCES = {
  startAlpha: 0.1,
  finalAlpha: 0.01
}
/** How much of its length a link keeps that was there before. */
const KEPT_LENGTH = 0.5
/**
 * Many leaves stand in rows around their neighbor. Pulled closer together, they
 * would cover each other's lines.
 */
const KEPT_LEAF_LENGTH = 0.9
const MANY_LEAVES = 15
/** Only pushes nodes apart that touch. */
const SEPARATION = {
  startAlpha: 1,
  finalAlpha: 1,
  charge: 0,
  centerStrength: 0
}
const NO_LINKS = {
  source: new Uint32Array(),
  target: new Uint32Array(),
  weight: new Float64Array(),
  length: new Float64Array()
}
/** Distances to this many nodes stand in for those to all nodes. */
const PIVOT_COUNT = 50
/** Beyond this size, fewer of them keep the wait short. */
const FULL_PIVOT_NODES = 7500
const LARGE_PIVOT_COUNT = 20
/** The part of the way to the matching distances that one update goes. */
const MATCHED_SHARE = 0.15
/** How much work to do before the caller may pause it. */
const ITEMS_PER_TURN = 8192
const NODES_PER_TURN = 64
const DIRECTIONS = 16
/** Distances to try for a new node, as shares of its link length. */
const REACHES = [1, 1.5]
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

export interface LocalUpdate {
  readonly keys: readonly string[]
  readonly links: readonly (readonly [number, number])[]
  /** How long each link should be. */
  readonly lengths: Float64Array
  readonly radii: readonly number[]
  readonly charge: number
  readonly centerStrength: number
  /** The picture before, by node key. */
  readonly previous: ReadonlyMap<string, Point>
  /** Known nodes whose links or sizes are not the same as before. */
  readonly changed?: ReadonlySet<string>
}

/**
 * Fits a small change into the picture before it. New nodes go to free places
 * beside their neighbors, and only nodes near a change move. Returns undefined
 * when too much changed, or when nothing says what did.
 */
export function* updateLocally(
  update: LocalUpdate
): Generator<void, Point[] | undefined> {
  const { keys, links, lengths, radii, previous } = update
  const count = keys.length
  const places: (Point | undefined)[] = []
  const added: number[] = []
  const changed: number[] = []
  let centerX = 0
  let centerY = 0
  for (const [node, key] of keys.entries()) {
    if (node % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
    const place = previous.get(key)
    places.push(place)
    if (!place) added.push(node)
    else {
      centerX += place.x
      centerY += place.y
      if (update.changed?.has(key)) changed.push(node)
    }
  }
  const known = count - added.length
  centerX /= known
  centerY /= known
  const left: Point[] = []
  if (previous.size > known) {
    const shown = new Set(keys)
    yield
    let index = 0
    for (const [key, { x, y }] of previous) {
      if (++index % ITEMS_PER_TURN === 0) yield
      if (!shown.has(key)) left.push({ x: x - centerX, y: y - centerY })
    }
  }
  const changes = added.length + left.length + changed.length
  if (known < 2 || changes === 0 || changes > MOST_CHANGES * count)
    return undefined
  yield

  const neighbors = buildNeighbors(count, links)
  yield
  const total = lengths.reduce((sum, length) => sum + length, 0)
  const usual = lengths.length > 0 ? total / lengths.length : 2 * radii[0]!
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  const taken = new TakenPlaces(x, y, radii, 2 * usual)
  for (const [node, place] of places.entries()) {
    if (node % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
    if (!place) continue
    // The forces pull to the origin.
    x[node] = place.x - centerX
    y[node] = place.y - centerY
    taken.add(node)
  }
  yield
  const lengthBetween = yield* lengthsAt(added, links, lengths)
  yield* placeNodes(added, neighbors, lengthBetween, taken, usual, x, y)
  yield

  const mobility = spread([...added, ...changed], neighbors, count)
  settleAround(
    [
      ...left,
      ...[...added, ...changed].map((node) => ({ x: x[node]!, y: y[node]! }))
    ],
    usual *
      Math.min(REACH, Math.max(LEAST_REACH, REACH_PER_SIDE * Math.sqrt(count))),
    x,
    y,
    mobility
  )
  yield
  yield* untangle({
    neighbors,
    links,
    x,
    y,
    usual,
    most: Math.min(MOST_TIDIED, TIDIED_PER_CHANGE * changes),
    taken,
    mobility
  })
  yield
  yield* matchDistances(neighbors, x, y, mobility)
  yield

  const bodies = {
    x,
    y,
    mass: new Float64Array(count).fill(1),
    radius: Float64Array.from(radii)
  }
  const ticks = Math.max(
    MIN_TICKS,
    Math.round(TICKS * Math.min(1, FULL_TICK_NODES / count))
  )
  const source = new Uint32Array(links.length)
  const target = new Uint32Array(links.length)
  const wanted = lengths.slice()
  for (const [link, ends] of links.entries()) {
    if (link % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
    source[link] = ends[0]
    target[link] = ends[1]
    const from = places[ends[0]]
    const to = places[ends[1]]
    if (!from || !to) continue
    const drawn = Math.hypot(from.x - to.x, from.y - to.y)
    const [few, many] = ends
      .map((node) => neighbors.offsets[node + 1]! - neighbors.offsets[node]!)
      .sort((a, b) => a - b)
    const isLeaf = few === 1 && many! > MANY_LEAVES
    wanted[link]! +=
      (isLeaf ? KEPT_LEAF_LENGTH : KEPT_LENGTH) * (drawn - lengths[link]!)
  }
  yield* applyFlatForces(
    bodies,
    {
      source,
      target,
      weight: new Float64Array(links.length).fill(1),
      length: wanted
    },
    {
      ...FORCES,
      ticks,
      collisionTicks: count > FULL_TICK_NODES ? Math.ceil(ticks / 3) : ticks,
      charge: update.charge,
      centerStrength: update.centerStrength,
      mobility
    }
  )
  // The links no longer pull here, so nodes that touch come apart for good.
  yield* applyFlatForces(bodies, NO_LINKS, {
    ...SEPARATION,
    ticks: Math.ceil(ticks / 3),
    collisionTicks: ticks,
    mobility
  })
  return places.map((place, node) =>
    // Rounding must not move a node that rests.
    place && mobility[node] === 0
      ? place
      : { x: x[node]! + centerX, y: y[node]! + centerY }
  )
}

/** Looks up the length of the link between a new node and another one. */
function* lengthsAt(
  added: readonly number[],
  links: readonly (readonly [number, number])[],
  lengths: Float64Array
): Generator<void, (added: number, other: number) => number | undefined> {
  const byNode = new Map(added.map((node) => [node, new Map<number, number>()]))
  for (const [link, [a, b]] of links.entries()) {
    if (link % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
    byNode.get(a)?.set(b, lengths[link]!)
    byNode.get(b)?.set(a, lengths[link]!)
  }
  return (node, other) => byNode.get(node)?.get(other)
}

/** Lets the nodes around a change follow it, the closest ones most. */
function settleAround(
  changes: readonly Point[],
  reach: number,
  x: Float64Array,
  y: Float64Array,
  mobility: Float64Array
): void {
  const cellOf = (value: number) => Math.floor(value / reach)
  const around = new Map<number, Point[]>()
  for (const change of changes)
    for (let down = -1; down <= 1; down++)
      for (let right = -1; right <= 1; right++) {
        const key = (cellOf(change.x) + right) * 1e6 + cellOf(change.y) + down
        const list = around.get(key)
        if (list) list.push(change)
        else around.set(key, [change])
      }
  for (let node = 0; node < mobility.length; node++)
    for (const change of around.get(
      cellOf(x[node]!) * 1e6 + cellOf(y[node]!)
    ) ?? []) {
      const away = Math.hypot(change.x - x[node]!, change.y - y[node]!) / reach
      if (away < 1)
        mobility[node] = Math.max(
          mobility[node]!,
          1 - (1 - LEAST_MOBILITY) * away
        )
    }
}

/** Which nodes may move: all of those a few links away from a change. */
function spread(
  starts: readonly number[],
  { offsets, targets }: Neighbors,
  count: number
): Float64Array {
  const mobility = new Float64Array(count)
  for (const node of starts) mobility[node] = 1
  let ring = starts
  for (let step = 0; step < STEPS; step++) {
    const next: number[] = []
    for (const node of ring) {
      if (offsets[node + 1]! - offsets[node]! > BUSY_NODE) continue
      for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
        const neighbor = targets[at]!
        if (mobility[neighbor]! > 0) continue
        mobility[neighbor] = STEP_SHARE
        next.push(neighbor)
      }
    }
    ring = next
  }
  return mobility
}

/** Puts new nodes one after another into free places beside their neighbors. */
function* placeNodes(
  added: readonly number[],
  { offsets, targets }: Neighbors,
  lengthBetween: (a: number, b: number) => number | undefined,
  taken: TakenPlaces,
  usual: number,
  x: Float64Array,
  y: Float64Array
): Generator<void, void> {
  const waiting = new Set(added)
  const place = (node: number, options: readonly Point[]) => {
    let best = options[0]!
    let lowest = Infinity
    for (const option of options) {
      const cost = taken.crowding(node, option.x, option.y)
      if (cost >= lowest) continue
      lowest = cost
      best = option
    }
    x[node] = best.x
    y[node] = best.y
    taken.add(node)
    waiting.delete(node)
  }
  const besideNeighbors = (node: number): boolean => {
    const placed: number[] = []
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++)
      if (!waiting.has(targets[at]!)) placed.push(targets[at]!)
    if (placed.length === 0) return false
    let middleX = 0
    let middleY = 0
    let length = 0
    for (const neighbor of placed) {
      middleX += x[neighbor]! / placed.length
      middleY += y[neighbor]! / placed.length
      length += (lengthBetween(node, neighbor) ?? usual) / placed.length
    }
    const options: Point[] =
      placed.length > 1 ? [{ x: middleX, y: middleY }] : []
    for (const reach of REACHES)
      for (let turn = 0; turn < DIRECTIONS; turn++) {
        const angle = (turn / DIRECTIONS) * 2 * Math.PI
        options.push({
          x: middleX + Math.cos(angle) * length * reach,
          y: middleY + Math.sin(angle) * length * reach
        })
      }
    place(node, options)
    return true
  }
  /** Places all new nodes that the given one leads to. */
  const follow = (first: number) => {
    const queue = [first]
    for (const node of queue)
      for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
        const neighbor = targets[at]!
        if (waiting.has(neighbor) && besideNeighbors(neighbor))
          queue.push(neighbor)
      }
  }
  for (const [index, node] of added.entries()) {
    if (index % NODES_PER_TURN === NODES_PER_TURN - 1) yield
    if (waiting.has(node) && besideNeighbors(node)) follow(node)
  }
  yield
  // A new part of its own goes to the free place closest to the middle.
  let turn = 0
  for (const node of added) {
    if (!waiting.has(node)) continue
    let spot: Point
    do {
      const distance = Math.sqrt(turn) * usual
      spot = {
        x: Math.cos(turn * GOLDEN_ANGLE) * distance,
        y: Math.sin(turn * GOLDEN_ANGLE) * distance
      }
      turn++
    } while (taken.near(spot.x, spot.y, 1.5 * usual).length > 0)
    place(node, [spot])
    follow(node)
  }
}

/** Finds the nodes around a point without looking at all of them. */
export class TakenPlaces {
  private readonly cells = new Map<number, number[]>()

  constructor(
    private readonly x: Float64Array,
    private readonly y: Float64Array,
    private readonly radii: readonly number[],
    private readonly cell: number
  ) {}

  add(node: number): void {
    const key = this.keyOf(this.x[node]!, this.y[node]!)
    const list = this.cells.get(key)
    if (list) list.push(node)
    else this.cells.set(key, [node])
  }

  /** Call this before the node moves, and `add` after it. */
  remove(node: number): void {
    const list = this.cells.get(this.keyOf(this.x[node]!, this.y[node]!))!
    list.splice(list.indexOf(node), 1)
  }

  near(x: number, y: number, reach: number): number[] {
    return this.around(x, y).filter(
      (node) => Math.hypot(this.x[node]! - x, this.y[node]! - y) < reach
    )
  }

  /** How bad a place is for a node. Lower is better. */
  crowding(node: number, x: number, y: number): number {
    let sum = 0
    for (const other of this.around(x, y)) {
      if (other === node) continue
      const distance = Math.hypot(this.x[other]! - x, this.y[other]! - y)
      const room = this.radii[node]! + this.radii[other]!
      sum += (room / Math.max(distance, 1)) ** 2
      if (distance < room) sum += 100 * (1 - distance / room)
    }
    return sum
  }

  isTouching(node: number, x: number, y: number): boolean {
    return this.around(x, y).some(
      (other) =>
        other !== node &&
        Math.hypot(this.x[other]! - x, this.y[other]! - y) <
          this.radii[node]! + this.radii[other]!
    )
  }

  private around(x: number, y: number): number[] {
    const found: number[] = []
    for (let down = -1; down <= 1; down++)
      for (let right = -1; right <= 1; right++)
        found.push(
          ...(this.cells.get(
            this.keyOf(x + right * this.cell, y + down * this.cell)
          ) ?? [])
        )
    return found
  }

  private keyOf(x: number, y: number): number {
    return Math.floor(x / this.cell) * 1e6 + Math.floor(y / this.cell)
  }
}

/**
 * Brings the distances of moving nodes to all others a little closer to those
 * in the graph. Forces alone only look at the nodes around.
 */
function* matchDistances(
  { offsets, targets }: Neighbors,
  x: Float64Array,
  y: Float64Array,
  mobility: Float64Array
): Generator<void, void> {
  const count = x.length
  const pivots = Math.min(
    count > FULL_PIVOT_NODES ? LARGE_PIVOT_COUNT : PIVOT_COUNT,
    count
  )
  const hops = new Int32Array(count)
  const queue = new Uint32Array(count)
  function* visit(
    each: (node: number, hop: number, dx: number, dy: number) => void
  ): Generator<void, void> {
    for (let pivot = 0; pivot < pivots; pivot++) {
      const start = Math.floor(((pivot + 0.5) * count) / pivots)
      hops.fill(-1)
      hops[start] = 0
      queue[0] = start
      let end = 1
      for (let head = 0; head < end; head++) {
        const node = queue[head]!
        for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
          const next = targets[at]!
          if (hops[next] !== -1) continue
          hops[next] = hops[node]! + 1
          queue[end++] = next
          each(next, hops[next]!, x[next]! - x[start]!, y[next]! - y[start]!)
        }
        if (head % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
      }
      yield
    }
  }
  let drawn = 0
  let wanted = 0
  yield* visit((_, hop, dx, dy) => {
    drawn += Math.sqrt(dx * dx + dy * dy) / hop
    wanted++
  })
  if (wanted === 0) return
  const scale = drawn / wanted
  const pullX = new Float64Array(count)
  const pullY = new Float64Array(count)
  const weight = new Float64Array(count)
  yield* visit((node, hop, dx, dy) => {
    const distance = Math.sqrt(dx * dx + dy * dy) || 1
    const off = (hop * scale) / distance - 1
    const w = 1 / (hop * hop)
    pullX[node]! += dx * off * w
    pullY[node]! += dy * off * w
    weight[node]! += w
  })
  for (let node = 0; node < count; node++) {
    if (weight[node] === 0 || mobility[node] === 0) continue
    x[node]! += (pullX[node]! / weight[node]!) * MATCHED_SHARE
    y[node]! += (pullY[node]! / weight[node]!) * MATCHED_SHARE
  }
}
