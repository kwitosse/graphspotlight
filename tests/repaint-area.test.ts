import { describe, expect, it } from 'vitest'
import { RepaintArea } from '../packages/renderer/src/repaint-area.js'
import type { PositionedRenderLabel } from '@graphspotlight/renderer'

const box = (minX: number, minY: number, maxX: number, maxY: number) => ({
  minX,
  minY,
  maxX,
  maxY
})

function clipOf(area: RepaintArea): number[][] {
  const rects: number[][] = []
  area.clip({
    setTransform() {},
    beginPath() {},
    clip() {},
    rect: (...values: number[]) => rects.push(values)
  } as unknown as CanvasRenderingContext2D)
  return rects
}

/** Points on a line and at its sides, close to each other. */
function* pointsOf(a: Point, b: Point, reach: number) {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  for (let at = 0; at <= length; at += 3)
    for (const side of [-reach, 0, reach])
      yield {
        x: a.x + ((b.x - a.x) * at - (b.y - a.y) * side) / length,
        y: a.y + ((b.y - a.y) * at + (b.x - a.x) * side) / length
      }
}
interface Point {
  readonly x: number
  readonly y: number
}

describe('RepaintArea', () => {
  it('clips to whole tiles of the bitmap and merges them', () => {
    const area = new RepaintArea(400, 300, 2)
    area.add(box(20, 20, 40, 60))
    expect(clipOf(area)).toEqual([[32, 32, 64, 96]])
  })

  it('ignores what lies outside the page', () => {
    const area = new RepaintArea(400, 300, 1)
    area.add(box(-50, -50, -10, -10))
    area.add(box(500, 10, 600, 20))
    area.addLine({ x: -20, y: 0 }, { x: -5, y: 300 }, 2)
    expect(clipOf(area)).toEqual([])
    expect(area.touches(box(0, 0, 400, 300))).toBe(false)
  })

  it('covers a long line with a small part of the page', () => {
    const area = new RepaintArea(1280, 800, 1)
    area.addLine({ x: 0, y: 0 }, { x: 1280, y: 800 }, 2)
    expect(area.isLarge).toBe(false)
    area.add(box(0, 0, 1280, 500))
    expect(area.isLarge).toBe(true)
  })

  // A few changes are compared as rectangles, many of them as rows of tiles.
  it.each([1, 40])('finds every line that shows in it (%i)', (changes) => {
    let seed = 11
    const random = (limit: number) =>
      (seed = (seed * 16_807) % 2_147_483_647) % limit
    const point = () => ({ x: random(900) - 50, y: random(700) - 50 })
    for (let round = 0; round < 20; round++) {
      const area = new RepaintArea(800, 600, 1.5)
      for (let index = 0; index < changes; index++) {
        const a = point(),
          b = { x: a.x + random(60) - 30, y: a.y + random(60) - 30 }
        area.addLine(a, b, 1 + random(4))
        for (const { x, y } of pointsOf(a, b, 1))
          if (x >= 0 && y >= 0 && x < 800 && y < 600)
            expect(area.touches(box(x, y, x, y))).toBe(true)
      }
      let missed = 0,
        hits = 0
      for (let index = 0; index < 60; index++) {
        const a = point(),
          b = point()
        const found = area.touchesLine(a, b, 3)
        // The quick test before it must not lose any.
        if (found) expect(area.mayTouchLine(a.x, a.y, b.x, b.y, 3)).toBe(true)
        if (found) hits++
        else
          for (const { x, y } of pointsOf(a, b, 3))
            if (area.touches(box(x, y, x, y))) missed++
      }
      expect(missed).toBe(0)
      expect(hits).toBeLessThan(60)
    }
  })
})

describe('RepaintArea.addLabels', () => {
  const label = (id: string, x: number, text = id) =>
    ({
      id,
      text,
      screenPoint: { x, y: 100 },
      textLayout: { width: 40, height: 16, lines: [{ text }] },
      style: { fontSize: 12 },
      haloWidth: 2
    }) as unknown as PositionedRenderLabel
  const compare = (
    before: PositionedRenderLabel[],
    after: PositionedRenderLabel[]
  ) => {
    const area = new RepaintArea(1000, 200, 1)
    return { known: area.addLabels(before, after), area }
  }
  const at = (x: number) => box(x, 100, x, 100)

  it('keeps equal labels and adds new, changed and removed ones', () => {
    const { known, area } = compare(
      [label('a', 100), label('b', 300), label('c', 500)],
      [label('a', 100), label('b', 300, 'other'), label('d', 700)]
    )
    expect(known).toBe(true)
    expect([100, 300, 500, 700].map((x) => area.touches(at(x)))).toEqual([
      false,
      true,
      true,
      true
    ])
  })

  it('adds where unchanged labels cover each other in another order', () => {
    const a = label('a', 100),
      b = label('b', 110),
      c = label('c', 500)
    const { known, area } = compare([a, b, c], [b, a, c])
    expect(known).toBe(true)
    // Both labels reach over all of these.
    expect([92, 105, 118].every((x) => area.touches(at(x)))).toBe(true)
    expect(area.touches(at(500))).toBe(false)
  })
})
