import type { GraphSvgPathCommand } from './svg-primitives.js'

/** A regular grid of samples. The outermost ones must be below every level. */
export interface ContourGrid {
  readonly values: Float32Array
  readonly columns: number
  readonly rows: number
  /** World position of the first sample and the distance between samples. */
  readonly left: number
  readonly top: number
  readonly step: number
}

type Corner = readonly [number, number]

/**
 * Closed lines around everything that reaches the level. Lines around holes run
 * the other way round, so an even-odd or a nonzero fill leaves them open.
 */
export function traceContours(grid: ContourGrid, level: number): Corner[][] {
  const { values, columns, rows, left, top, step } = grid
  /** The next crossing after each one. A crossing is a side of the grid. */
  const next = new Map<number, number>()
  const points = new Map<number, Corner>()
  const crossing = (a: number, b: number) => {
    const first = Math.min(a, b)
    const isVertical = Math.abs(a - b) === columns
    const id = first * 2 + Number(isVertical)
    if (!points.has(id)) {
      const from = values[first]!
      const part = (level - from) / (values[Math.max(a, b)]! - from)
      const column = (first % columns) + (isVertical ? 0 : part)
      const row = Math.floor(first / columns) + (isVertical ? part : 0)
      points.set(id, [left + column * step, top + row * step])
    }
    return id
  }
  for (let row = 0; row < rows - 1; row++)
    for (let column = 0; column < columns - 1; column++) {
      const first = row * columns + column
      const a = values[first]! >= level
      const b = values[first + 1]! >= level
      const c = values[first + columns + 1]! >= level
      const d = values[first + columns]! >= level
      if (a === b && b === c && c === d) continue
      const corners = [first, first + 1, first + columns + 1, first + columns]
      const inside = [a, b, c, d]
      // Around the square, lines leave the area and enter it in turn.
      const exits: number[] = []
      const entries: number[] = []
      for (let side = 0; side < 4; side++) {
        const after = (side + 1) % 4
        if (inside[side] === inside[after]) continue
        const list = inside[side] ? exits : entries
        list.push(crossing(corners[side]!, corners[after]!))
      }
      if (exits.length === 1) next.set(exits[0]!, entries[0]!)
      else {
        // Two opposite corners are inside. The middle tells if they connect.
        const middle =
          corners.reduce((sum, corner) => sum + values[corner]!, 0) / 4
        const follows = middle >= level === inside[0]
        next.set(exits[0]!, entries[follows ? 0 : 1]!)
        next.set(exits[1]!, entries[follows ? 1 : 0]!)
      }
    }
  const rings: Corner[][] = []
  for (const start of next.keys()) {
    const ring: Corner[] = []
    for (let id: number | undefined = start; id !== undefined;) {
      const following = next.get(id)
      if (following === undefined) break
      ring.push(points.get(id)!)
      next.delete(id)
      id = following
    }
    if (ring.length > 2) rings.push(ring)
  }
  return rings
}

/** One path through the middles of all sides, with the corners rounded. */
export function smoothRings(
  rings: readonly (readonly Corner[])[]
): GraphSvgPathCommand[] {
  return rings.flatMap((ring) => {
    const middle = (index: number): Corner => {
      const [x, y] = ring[index]!
      const [nextX, nextY] = ring[(index + 1) % ring.length]!
      return [(x + nextX) / 2, (y + nextY) / 2]
    }
    return [
      ['M', ...middle(ring.length - 1)],
      ...ring.map(([x, y], index): GraphSvgPathCommand => [
        'Q',
        x,
        y,
        ...middle(index)
      ]),
      ['Z']
    ] satisfies GraphSvgPathCommand[]
  })
}

/** Adds the output of `smoothRings` to the current path of a Canvas. */
export function traceSmoothRings(
  context: Pick<
    CanvasRenderingContext2D,
    'moveTo' | 'quadraticCurveTo' | 'closePath'
  >,
  commands: readonly GraphSvgPathCommand[]
): void {
  for (const command of commands)
    if (command[0] === 'M') context.moveTo(command[1], command[2])
    else if (command[0] === 'Q')
      context.quadraticCurveTo(command[1], command[2], command[3], command[4])
    else if (command[0] === 'Z') context.closePath()
}

/** Whether two lists of numbers are equal, to tell if a contour is still right. */
export function sameNumbers(
  a: readonly number[],
  b: readonly number[]
): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}
