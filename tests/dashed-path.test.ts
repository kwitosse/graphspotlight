import { describe, expect, it } from 'vitest'
import { strokeDashedEdge } from '../packages/renderer/src/dashed-path'

type Point = { x: number; y: number }

/** Writes down each stroke: its points and its place in the pattern of dashes. */
function stroke(points: Point[], offset = 0, transform = {}) {
  const strokes: { points: Point[]; offset: number }[] = []
  let current: Point[] = []
  const context = {
    canvas: { width: 800, height: 600 },
    lineWidth: 2,
    lineDashOffset: 0,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, ...transform }),
    beginPath: () => (current = []),
    moveTo: (x: number, y: number) => current.push({ x, y }),
    lineTo: (x: number, y: number) => current.push({ x, y }),
    stroke: () =>
      strokes.push({ points: current, offset: context.lineDashOffset })
  }
  strokeDashedEdge(
    context as never,
    {
      kind: 'polyline',
      points,
      source: points[0],
      target: points.at(-1)
    } as never,
    offset
  )
  return strokes
}

describe('dashes of long lines', () => {
  it('draws a short line in one go', () => {
    const points = [
      { x: -100, y: 5 },
      { x: 900, y: 5 }
    ]
    expect(stroke(points, 3)).toEqual([{ points, offset: 3 }])
  })

  it('draws only the part in view, with each dash where it was', () => {
    const [part, ...rest] = stroke(
      [
        { x: -1e6, y: 300 },
        { x: 1e6, y: 300 }
      ],
      4
    )
    expect(rest).toEqual([])
    const [from, to] = part.points
    expect(from.x).toBeLessThanOrEqual(-1)
    expect(from.x).toBeGreaterThan(-20)
    expect(to.x).toBeGreaterThanOrEqual(801)
    expect(to.x).toBeLessThan(820)
    // The pattern has run since the start of the line.
    expect(part.offset).toBeCloseTo(4 + from.x + 1e6)
  })

  it('draws each visit of a line that leaves and comes back', () => {
    const parts = stroke([
      { x: 100, y: 100 },
      { x: 5000, y: 100 },
      { x: 5000, y: 400 },
      { x: 100, y: 400 },
      { x: 100, y: 500 }
    ])
    expect(parts).toHaveLength(2)
    expect(parts[1].points).toHaveLength(3)
    expect(parts[1].offset).toBeCloseTo(
      4900 + 300 + (5000 - parts[1].points[0].x)
    )
  })

  it('draws nothing of a line outside, and all of it on a turned canvas', () => {
    const outside = [
      { x: 0, y: -5000 },
      { x: 9000, y: -5000 }
    ]
    expect(stroke(outside)).toEqual([])
    expect(stroke(outside, 0, { b: 1, c: -1 })).toHaveLength(1)
    // Zoom and position of the canvas count.
    expect(stroke(outside, 0, { a: 0.1, d: 0.1, f: 800 })).toHaveLength(1)
  })
})
