import type { Point } from '@graphspotlight/core'

/** An axis-aligned box that moves as a whole, together with its points. */
export interface MovableBox {
  /** Points that travel with the box. */
  readonly points: readonly Point[]
  /**
   * Room that this box shares with others that share some too. Nodes come
   * closer to each other than to the box of a group, which shares nothing.
   */
  readonly slack: number
  left: number
  right: number
  top: number
  bottom: number
}

/** Overlaps up to this size are rounding, not visible. */
const TOLERANCE = 0.5
/** After this many passes, boxes in a tight spot also drift apart. */
const PASSES_IN_PLACE = 60
const MAX_PASSES = 200
const DRIFT = 1.03

/**
 * Pushes boxes apart until none overlaps another. Each pair moves along the
 * shorter way out, and the box with more points moves less. Boxes that already
 * have room stay where they are. Stops after every pass, so that the caller can
 * let the page do something else.
 */
export function* separateBoxes(
  boxes: readonly MovableBox[]
): Generator<void, void> {
  const order = [...boxes]
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    if (pass >= PASSES_IN_PLACE) spreadOut(order)
    if (!pushApart(order)) return
    yield
  }
}

function pushApart(boxes: MovableBox[]): boolean {
  let moved = false
  // Sorted by their left side, only a few boxes come into question for each.
  boxes.sort((a, b) => a.left - b.left)
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i]!
    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j]!
      if (b.left >= a.right) break
      const shared = a.slack && b.slack ? a.slack + b.slack : 0
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left) - shared
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) - shared
      if (x <= TOLERANCE || y <= TOLERANCE) continue
      moved = true
      const forward =
        x < y
          ? a.left + a.right <= b.left + b.right
          : a.top + a.bottom <= b.top + b.bottom
      const share = a.points.length / (a.points.length + b.points.length)
      const push = (forward ? 1 : -1) * Math.min(x, y)
      moveBox(a, x < y, -push * (1 - share))
      moveBox(b, x < y, push * share)
    }
  }
  return moved
}

/** Moves all boxes a little away from their common middle. */
function spreadOut(boxes: readonly MovableBox[]): void {
  let x = 0
  let y = 0
  for (const { left, right, top, bottom } of boxes) {
    x += (left + right) / 2 / boxes.length
    y += (top + bottom) / 2 / boxes.length
  }
  for (const box of boxes) {
    moveBox(box, true, ((box.left + box.right) / 2 - x) * (DRIFT - 1))
    moveBox(box, false, ((box.top + box.bottom) / 2 - y) * (DRIFT - 1))
  }
}

function moveBox(box: MovableBox, horizontal: boolean, by: number): void {
  if (horizontal) {
    box.left += by
    box.right += by
  } else {
    box.top += by
    box.bottom += by
  }
  for (const point of box.points)
    (point as { x: number; y: number })[horizontal ? 'x' : 'y'] += by
}
