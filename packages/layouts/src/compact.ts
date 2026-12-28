import type { Point } from '@graphspotlight/core'

import { isDue } from './slices.js'
import type { LayoutSize } from './types.js'

/** How long lines are in the most compact picture, as a share of the usual. */
const SHORTEST = 0.3
/** Room between nodes, in the airiest and in the most compact picture. */
const MOST_ROOM = 24
const LEAST_ROOM = 12
/** Small steps let neighbors make room before others arrive. */
const STEP = 0.94
/** How often nodes make room for each other after each step, and at the end. */
const TURNS = 3
const LAST_TURNS = 100
/** How much a picture grows again when its nodes find no room. */
const GROWTH = 1.05
/** Nodes between pinned ones may never find room. */
const MOST_GROWTHS = 40
/** Closer than this, two nodes are apart. Rounding costs a little. */
const TOLERANCE = 0.01

/** How much smaller the distances of a picture get. 1 leaves them alone. */
export const scaleOf = (compactness: number): number => SHORTEST ** compactness

/**
 * Brings nodes closer together, down to `scale` of their distances. The whole
 * picture shrinks in small steps, and nodes that would touch push each other
 * apart, so everything stays where people expect it.
 */
export function* compact(
  points: readonly Point[],
  sizes: readonly LayoutSize[],
  compactness: number,
  /** Nodes that stay unless others find no room, and where in the result. */
  rests: ReadonlyMap<number, Point> = new Map(),
  /** Those that stay in any case. */
  pinned: ReadonlyMap<number, Point> = new Map()
): Generator<void, Point[]> {
  const scale = scaleOf(compactness)
  const room = MOST_ROOM + (LEAST_ROOM - MOST_ROOM) * compactness
  const crowd = new Crowd(points, sizes, room)
  crowd.hold(new Map([...rests, ...pinned]))
  const steps = Math.ceil(Math.log(scale) / Math.log(STEP))
  for (let step = 0; step < steps; step++) {
    crowd.scale(scale ** (1 / steps), true)
    for (let turn = 0; turn < TURNS; turn++)
      if (!(yield* crowd.makeRoom())) break
  }
  for (let growths = 0; growths < MOST_GROWTHS; growths++) {
    for (let turn = 0; turn < LAST_TURNS; turn++)
      if (!(yield* crowd.makeRoom())) return crowd.points()
    if (growths === 0 && rests.size > 0) crowd.hold(pinned)
    else crowd.scale(GROWTH, false)
  }
  return crowd.points()
}

class Crowd {
  private readonly x: Float64Array
  private readonly y: Float64Array
  private readonly free: Uint8Array
  private held: ReadonlyMap<number, Point> = new Map()
  private readonly widest: number
  private readonly order: Uint32Array

  constructor(
    points: readonly Point[],
    private readonly sizes: readonly LayoutSize[],
    private readonly room: number
  ) {
    this.x = Float64Array.from(points, ({ x }) => x)
    this.y = Float64Array.from(points, ({ y }) => y)
    this.free = new Uint8Array(points.length)
    this.widest = sizes.reduce((most, { width }) => Math.max(most, width), 0)
    this.order = Uint32Array.from(points.keys())
  }

  points(): Point[] {
    return Array.from(
      this.x,
      (x, node) => this.held.get(node) ?? { x, y: this.y[node]! }
    )
  }

  /** Keeps others from pushing these nodes. All others are free. */
  hold(nodes: ReadonlyMap<number, Point>): void {
    this.held = nodes
    this.free.fill(1)
    for (const node of nodes.keys()) this.free[node] = 0
  }

  scale(by: number, all: boolean): void {
    for (let node = 0; node < this.x.length; node++) {
      if (!all && !this.free[node]) continue
      this.x[node]! *= by
      this.y[node]! *= by
    }
  }

  /** Pushes nodes apart once. Returns whether any two were too close. */
  *makeRoom(): Generator<void, boolean> {
    const { x, y, order, sizes, room, widest, free } = this
    // From left to right, so that only close neighbors are compared.
    order.sort((a, b) => x[a]! - x[b]! || a - b)
    let found = false
    for (let at = 0; at < order.length; at++) {
      if (isDue()) yield
      const node = order[at]!
      const { width, height } = sizes[node]!
      const reach = (width + widest) / 2 + room
      for (let next = at + 1; next < order.length; next++) {
        const other = order[next]!
        const dx = x[other]! - x[node]!
        if (dx >= reach) break
        const dy = y[other]! - y[node]!
        const needX = (width + sizes[other]!.width) / 2 + room
        const needY = (height + sizes[other]!.height) / 2 + room
        const missingX = needX - Math.abs(dx)
        const missingY = needY - Math.abs(dy)
        if (missingX <= TOLERANCE || missingY <= TOLERANCE) continue
        const share = free[node]! + free[other]!
        if (share === 0) continue
        found = true
        // Along the line between them, unless that is a long way.
        const grow = Math.min(needX / Math.abs(dx), needY / Math.abs(dy)) - 1
        let moveX = dx * grow
        let moveY = dy * grow
        if (!(Math.hypot(moveX, moveY) <= 2 * Math.min(missingX, missingY))) {
          moveX = missingX < missingY ? missingX * (dx < 0 ? -1 : 1) : 0
          moveY = missingX < missingY ? 0 : missingY * (dy < 0 ? -1 : 1)
        }
        const back = free[node]! / share
        x[node]! -= moveX * back
        y[node]! -= moveY * back
        x[other]! += moveX * (1 - back)
        y[other]! += moveY * (1 - back)
      }
    }
    return found
  }
}
