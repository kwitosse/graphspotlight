/** `[a, b, c, d, e, f]` as in SVG and PDF. */
export type Matrix = readonly [number, number, number, number, number, number]

/** Applies `inner` first, then `outer`. */
export const multiply = (outer: Matrix, inner: Matrix): Matrix => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
  outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
  outer[1] * inner[4] + outer[3] * inner[5] + outer[5]
]

export function invert(matrix: Matrix): Matrix | null {
  const [a, b, c, d, e, f] = matrix
  const determinant = a * d - b * c
  if (!determinant || !Number.isFinite(determinant)) return null
  return [
    d / determinant,
    -b / determinant,
    -c / determinant,
    a / determinant,
    (c * f - d * e) / determinant,
    (b * e - a * f) / determinant
  ]
}

export function parseTransform(value: string): Matrix {
  let result: Matrix = [1, 0, 0, 1, 0, 0]
  for (const [, name, list] of value.matchAll(/([a-z]+)\(([^)]*)\)/g)) {
    const n = list
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    let next: Matrix
    if (name === 'matrix') next = n as unknown as Matrix
    else if (name === 'translate') next = [1, 0, 0, 1, n[0], n[1] ?? 0]
    else if (name === 'scale') next = [n[0], 0, 0, n[1] ?? n[0], 0, 0]
    else if (name === 'rotate') {
      const angle = (n[0] * Math.PI) / 180
      const cos = Math.cos(angle),
        sin = Math.sin(angle),
        x = n[1] ?? 0,
        y = n[2] ?? 0
      next = [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y]
    } else throw new Error(`Unknown SVG transform ${name}.`)
    result = multiply(result, next)
  }
  return result
}

export class Bounds {
  minX = Infinity
  minY = Infinity
  maxX = -Infinity
  maxY = -Infinity

  get empty(): boolean {
    return this.minX > this.maxX || this.minY > this.maxY
  }

  addPoint(x: number, y: number): void {
    this.minX = Math.min(this.minX, x)
    this.minY = Math.min(this.minY, y)
    this.maxX = Math.max(this.maxX, x)
    this.maxY = Math.max(this.maxY, y)
  }

  /** Adds a rectangle after it is moved by `matrix`. */
  addRectangle(source: Bounds, matrix: Matrix, grow = 0): void {
    if (source.empty) return
    for (const x of [source.minX - grow, source.maxX + grow])
      for (const y of [source.minY - grow, source.maxY + grow])
        this.addPoint(
          matrix[0] * x + matrix[2] * y + matrix[4],
          matrix[1] * x + matrix[3] * y + matrix[5]
        )
  }
}

/** PDF path operators have only lines and cubic curves. */
export type PathSegment =
  | readonly ['m' | 'l', number, number]
  | readonly ['c', number, number, number, number, number, number]
  | readonly ['h']

export function parsePath(data: string): PathSegment[] {
  const segments: PathSegment[] = []
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0
  for (const [, command, list] of data.matchAll(/([MLQCAZ])([^MLQCAZ]*)/g)) {
    const n = list.trim()
      ? list
          .trim()
          .split(/[\s,]+/)
          .map(Number)
      : []
    if (command === 'Z') {
      segments.push(['h'])
      x = startX
      y = startY
      continue
    }
    if (command === 'M' || command === 'L')
      segments.push([command === 'M' ? 'm' : 'l', n[0], n[1]])
    else if (command === 'C')
      segments.push(['c', n[0], n[1], n[2], n[3], n[4], n[5]])
    else if (command === 'Q')
      segments.push([
        'c',
        x + (2 / 3) * (n[0] - x),
        y + (2 / 3) * (n[1] - y),
        n[2] + (2 / 3) * (n[0] - n[2]),
        n[3] + (2 / 3) * (n[1] - n[3]),
        n[2],
        n[3]
      ])
    else segments.push(...arcSegments(x, y, n))
    x = n[n.length - 2]
    y = n[n.length - 1]
    if (command === 'M') {
      startX = x
      startY = y
    }
  }
  return segments
}

/** SVG 2, appendix B.2.4: from end points to center, then to cubic curves. */
function arcSegments(
  x1: number,
  y1: number,
  [radiusX, radiusY, rotation, large, sweep, x2, y2]: readonly number[]
): PathSegment[] {
  if (x1 === x2 && y1 === y2) return []
  if (!radiusX || !radiusY) return [['l', x2, y2]]
  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi),
    sin = Math.sin(phi)
  const px = (cos * (x1 - x2)) / 2 + (sin * (y1 - y2)) / 2
  const py = (-sin * (x1 - x2)) / 2 + (cos * (y1 - y2)) / 2
  const tooSmall = (px / radiusX) ** 2 + (py / radiusY) ** 2
  const grow = tooSmall > 1 ? Math.sqrt(tooSmall) : 1
  const rx = radiusX * grow,
    ry = radiusY * grow
  const denominator = rx * rx * py * py + ry * ry * px * px
  const factor =
    (large === sweep ? -1 : 1) *
    Math.sqrt(Math.max(0, (rx * rx * ry * ry - denominator) / denominator))
  const cx = (factor * rx * py) / ry,
    cy = (-factor * ry * px) / rx
  const start = Math.atan2((py - cy) / ry, (px - cx) / rx)
  let sweepAngle = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - start
  if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI
  if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI
  const midX = cos * cx - sin * cy + (x1 + x2) / 2,
    midY = sin * cx + cos * cy + (y1 + y2) / 2
  const count = Math.max(1, Math.ceil(Math.abs(sweepAngle) / (Math.PI / 2)))
  const step = sweepAngle / count
  const handle = (4 / 3) * Math.tan(step / 4)
  const point = (ux: number, uy: number) =>
    [
      midX + cos * rx * ux - sin * ry * uy,
      midY + sin * rx * ux + cos * ry * uy
    ] as const
  return Array.from({ length: count }, (_, index) => {
    const a = start + index * step,
      b = a + step
    const end =
      index === count - 1
        ? ([x2, y2] as const)
        : point(Math.cos(b), Math.sin(b))
    return [
      'c',
      ...point(
        Math.cos(a) - handle * Math.sin(a),
        Math.sin(a) + handle * Math.cos(a)
      ),
      ...point(
        Math.cos(b) + handle * Math.sin(b),
        Math.sin(b) - handle * Math.cos(b)
      ),
      ...end
    ] as PathSegment
  })
}

/** Distance of the handles that make a cubic curve a quarter circle. */
const CIRCLE = 0.5522847498

/** Starts on the right and turns clockwise like SVG, so that dashes match. */
export function ellipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number
): PathSegment[] {
  const hx = rx * CIRCLE,
    hy = ry * CIRCLE
  return [
    ['m', cx + rx, cy],
    ['c', cx + rx, cy + hy, cx + hx, cy + ry, cx, cy + ry],
    ['c', cx - hx, cy + ry, cx - rx, cy + hy, cx - rx, cy],
    ['c', cx - rx, cy - hy, cx - hx, cy - ry, cx, cy - ry],
    ['c', cx + hx, cy - ry, cx + rx, cy - hy, cx + rx, cy],
    ['h']
  ]
}

export function roundedRectangle(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): PathSegment[] {
  const right = x + width,
    bottom = y + height
  const rx = Math.min(radius, width / 2),
    ry = Math.min(radius, height / 2)
  if (!(rx > 0 && ry > 0))
    return [
      ['m', x, y],
      ['l', right, y],
      ['l', right, bottom],
      ['l', x, bottom],
      ['h']
    ]
  const hx = rx * (1 - CIRCLE),
    hy = ry * (1 - CIRCLE)
  const straight = (px: number, py: number, needed: boolean): PathSegment[] =>
    needed ? [['l', px, py]] : []
  return [
    ['m', x + rx, y],
    ...straight(right - rx, y, width > 2 * rx),
    ['c', right - hx, y, right, y + hy, right, y + ry],
    ...straight(right, bottom - ry, height > 2 * ry),
    ['c', right, bottom - hy, right - hx, bottom, right - rx, bottom],
    ...straight(x + rx, bottom, width > 2 * rx),
    ['c', x + hx, bottom, x, bottom - hy, x, bottom - ry],
    ...straight(x, y + ry, height > 2 * ry),
    ['c', x, y + hy, x + hx, y, x + rx, y],
    ['h']
  ]
}
