import type { Point } from '@graphspotlight/core'

export interface PlaceBox {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** Something in the way, with the room to keep around it. */
export interface Obstacle extends PlaceBox {
  readonly gap: number
}

const DIRECTIONS = 24
const RINGS = 32
/** With more boxes than this, fewer places are tried. */
const MANY_BOXES = 500
/** Larger obstacles are compared one by one instead of filling the grid. */
const MAX_CELLS = 64
const MIN_CELL = 64

/**
 * The shortest move that brings all boxes clear of the obstacles, not further
 * than `reach`. Without such a place, it is the one that touches the fewest.
 */
export function findFreeMove(
  boxes: readonly PlaceBox[],
  obstacles: readonly Obstacle[],
  reach: number
): Point {
  const stay = { x: 0, y: 0 }
  const countTouched = createCounter(boxes, obstacles)
  let fewest = countTouched(stay, Infinity)
  let best = stay
  const share = boxes.length > MANY_BOXES ? 2 : 1
  const rings = RINGS / share
  const directions = DIRECTIONS / share
  for (let ring = 1; ring <= rings && fewest > 0; ring++)
    for (let turn = 0; turn < directions && fewest > 0; turn++) {
      const angle = (turn / directions) * 2 * Math.PI
      const move = {
        x: ((Math.cos(angle) * ring) / rings) * reach,
        y: ((Math.sin(angle) * ring) / rings) * reach
      }
      const touched = countTouched(move, fewest)
      if (touched >= fewest) continue
      fewest = touched
      best = move
    }
  return best
}

/** Counts the boxes that touch an obstacle, and stops at `limit`. */
function createCounter(
  boxes: readonly PlaceBox[],
  obstacles: readonly Obstacle[]
): (move: Point, limit: number) => number {
  const side =
    obstacles.reduce(
      (sum, { left, right, top, bottom }) =>
        sum + Math.max(right - left, bottom - top),
      0
    ) / Math.max(1, obstacles.length)
  const cell = Math.max(MIN_CELL, side)
  const cells = new Map<string, Obstacle[]>()
  const large: Obstacle[] = []
  const at = (value: number) => Math.floor(value / cell)
  for (const obstacle of obstacles) {
    const { gap } = obstacle
    const left = at(obstacle.left - gap)
    const right = at(obstacle.right + gap)
    const top = at(obstacle.top - gap)
    const bottom = at(obstacle.bottom + gap)
    if (!((right - left + 1) * (bottom - top + 1) <= MAX_CELLS)) {
      large.push(obstacle)
      continue
    }
    for (let x = left; x <= right; x++)
      for (let y = top; y <= bottom; y++) {
        const list = cells.get(`${x},${y}`)
        if (list) list.push(obstacle)
        else cells.set(`${x},${y}`, [obstacle])
      }
  }
  const touches = (box: PlaceBox, move: Point): boolean => {
    const left = box.left + move.x
    const right = box.right + move.x
    const top = box.top + move.y
    const bottom = box.bottom + move.y
    const hit = (other: Obstacle) =>
      left < other.right + other.gap &&
      right > other.left - other.gap &&
      top < other.bottom + other.gap &&
      bottom > other.top - other.gap
    if (large.some(hit)) return true
    for (let x = at(left); x <= at(right); x++)
      for (let y = at(top); y <= at(bottom); y++)
        if (cells.get(`${x},${y}`)?.some(hit)) return true
    return false
  }
  return (move, limit) => {
    let count = 0
    for (const box of boxes) {
      if (count >= limit) break
      if (touches(box, move)) count++
    }
    return count
  }
}
