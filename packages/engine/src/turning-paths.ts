import type { Point } from '@graphspotlight/core'

interface Move {
  readonly from: Point
  readonly to: Point
}

export interface Path {
  /** Where a point is after this share of the time. */
  at(from: Point, to: Point, time: number): Point
  readonly isWave: boolean
}

/** How alike two pictures must be to count as turned or mirrored. */
const ALIKE = 0.8
/** The share of the time by which the last nodes of a wave start later. */
const WAVE_DELAY = 0.5

/**
 * On straight ways, a picture that turns shrinks to a point halfway, and one
 * that is mirrored, for example when a tree changes its direction, to a line.
 * So a turned picture turns, and a mirrored one changes in a wave from one end
 * to the other. Returns undefined when straight ways are fine.
 */
export function choosePath(
  moves: readonly Move[],
  ease: (time: number) => number
): Path | undefined {
  if (moves.length < 3) return undefined
  const start = middle(moves.map(({ from }) => from))
  const end = middle(moves.map(({ to }) => to))
  let [cos, sin, mirrorCos, mirrorSin, before, after] = [0, 0, 0, 0, 0, 0]
  for (const { from, to } of moves) {
    const [ax, ay] = [from.x - start.x, from.y - start.y]
    const [bx, by] = [to.x - end.x, to.y - end.y]
    cos += ax * bx + ay * by
    sin += ax * by - ay * bx
    mirrorCos += ax * bx - ay * by
    mirrorSin += ax * by + ay * bx
    before += ax * ax + ay * ay
    after += bx * bx + by * by
  }
  const size = Math.sqrt(before * after)
  const turned = Math.hypot(cos, sin)
  const mirrored = Math.hypot(mirrorCos, mirrorSin)
  if (Math.max(turned, mirrored) < ALIKE * size || size === 0) return undefined
  if (turned >= mirrored) {
    const angle = Math.atan2(sin, cos)
    if (Math.abs(angle) < Math.PI / 4) return undefined
    return {
      isWave: false,
      at: (from, to, time) => {
        const share = ease(time)
        const center = pointBetween(start, end, share)
        const local = turn(
          pointBetween(
            { x: from.x - start.x, y: from.y - start.y },
            turn({ x: to.x - end.x, y: to.y - end.y }, -angle),
            share
          ),
          angle * share
        )
        return { x: center.x + local.x, y: center.y + local.y }
      }
    }
  }
  // Only the distance along the mirror tells when it is a node's turn.
  const axis = Math.atan2(mirrorSin, mirrorCos) / 2
  const along = ({ x, y }: Point) =>
    (x - start.x) * Math.cos(axis) + (y - start.y) * Math.sin(axis)
  const places = moves.map(({ from }) => along(from))
  const first = Math.min(...places)
  const length = Math.max(...places) - first
  if (length === 0) return undefined
  return {
    isWave: true,
    at: (from, to, time) => {
      const order = Math.min(1, Math.max(0, (along(from) - first) / length))
      const own = (time - order * WAVE_DELAY) / (1 - WAVE_DELAY)
      return pointBetween(from, to, ease(Math.min(1, Math.max(0, own))))
    }
  }
}

const turn = ({ x, y }: Point, angle: number): Point => ({
  x: x * Math.cos(angle) - y * Math.sin(angle),
  y: x * Math.sin(angle) + y * Math.cos(angle)
})

// Copies of three lines of the first download. Sharing them would split it.
const middle = (points: readonly Point[]): Point => ({
  x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
  y: points.reduce((sum, { y }) => sum + y, 0) / points.length
})

const between = (from: number, to: number, share: number): number =>
  from === to ? from : from * (1 - share) + to * share

const pointBetween = (from: Point, to: Point, share: number): Point => ({
  x: between(from.x, to.x, share),
  y: between(from.y, to.y, share)
})
