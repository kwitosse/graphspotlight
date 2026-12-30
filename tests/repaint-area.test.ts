import { describe, expect, it } from 'vitest'
import { RepaintArea } from '../packages/renderer/src/repaint-area.js'
import {
  DEFAULT_RENDER_THEME,
  type PositionedRenderLabel,
  type RenderNode
} from '@graphspotlight/renderer'
import { recordGrowth } from '../packages/renderer/src/grown-records.js'
import { prepareRecords } from '../packages/renderer/src/immutable-snapshot.js'
import {
  raiseRecords,
  replaceRecords
} from '../packages/renderer/src/record-changes.js'
import { createScreenProjector } from '../packages/renderer/src/viewport.js'
import { nodeScreenBounds } from '../packages/renderer/src/spatial-scene.js'

const box = (minX: number, minY: number, maxX: number, maxY: number) => ({
  minX,
  minY,
  maxX,
  maxY
})

function clipOf(area: RepaintArea): number[][] {
  const rects: number[][] = []
  area.open({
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
        if (found) hits++
        const shows = pointsOf(a, b, 3).some(({ x, y }) =>
          area.touches(box(x, y, x, y))
        )
        if (!shows) continue
        // The quick test before it must not lose any either.
        if (!found || !area.mayTouchLine(a.x, a.y, b.x, b.y, 3)) missed++
      }
      expect(missed).toBe(0)
      expect(hits).toBeLessThan(60)
    }
  })
})

describe('RepaintArea.partsOf', () => {
  it('holds every point of a line that shows, and little else', () => {
    let seed = 3
    const random = (limit: number) =>
      (seed = (seed * 16_807) % 2_147_483_647) % limit
    let all = 0
    let kept = 0
    for (let round = 0; round < 300; round++) {
      const area = new RepaintArea(800, 600, [1, 1.5, 2][round % 3])
      for (let i = 0; i <= round % 8; i++) {
        const [x, y] = [random(800), random(600)]
        area.add(box(x, y, x + random(60), y + random(60)))
      }
      const point = () => ({ x: random(1200) - 200, y: random(1000) - 200 })
      const a = point()
      // Also lines straight across, straight down and without a length.
      const b = { ...point(), ...[{}, { x: a.x }, { y: a.y }, a][round % 4] }
      const reach = 1 + random(6)
      const parts = [...area.partsOf(a.x, a.y, b.x, b.y, reach)]
      expect(parts.length % 2).toBe(0)
      expect(parts).toEqual([...parts].sort((one, two) => one - two))
      const steps = 400
      for (let step = 0; step <= steps; step++) {
        const share = step / steps
        const x = a.x + (b.x - a.x) * share,
          y = a.y + (b.y - a.y) * share
        const isKept = parts.some(
          (from, i) => i % 2 === 0 && from <= share && share <= parts[i + 1]
        )
        if (area.touches(box(x - reach, y - reach, x + reach, y + reach)))
          expect(isKept).toBe(true)
        all++
        if (isKept) kept++
      }
    }
    expect(kept / all).toBeLessThan(0.3)
  })
})

describe('RepaintArea.nodesNear', () => {
  const viewport = {
    center: { x: 0, y: 0 },
    zoom: 1,
    width: 800,
    height: 600,
    minZoom: 0.1,
    maxZoom: 10
  }
  const nodeAt = (id: number, x: number, y: number, radius = 8): RenderNode =>
    ({
      id,
      key: `n${id}`,
      position: { x, y },
      radius,
      size: { width: radius * 2, height: radius * 2 },
      attributes: {},
      needsLayout: false,
      style: { ...DEFAULT_RENDER_THEME.node, visible: true }
    }) as RenderNode

  it('finds the nodes that looking at each one finds', () => {
    let seed = 5
    const random = (limit: number) =>
      (seed = (seed * 16_807) % 2_147_483_647) % limit
    const place = () => [random(1000) - 500, random(800) - 400] as const
    const base = Array.from({ length: 600 }, (_, id) => nodeAt(id, ...place()))
    prepareRecords(base)
    let nodes: readonly RenderNode[] = base
    const seen: (readonly number[] | null)[] = []
    for (let round = 0; round < 30; round++) {
      if (round % 3 === 1) {
        const at = random(nodes.length)
        nodes = replaceRecords(
          nodes,
          new Map([[at, nodeAt(at, ...place(), 4 + random(30))]])
        )
      } else if (round % 3 === 2) {
        const more = [...nodes, nodeAt(nodes.length, ...place())]
        prepareRecords(more)
        recordGrowth(nodes, more)
        nodes = more
      }
      // The camera moves now and then.
      const zoom = round < 15 ? 1 : 1.5
      const now = { ...viewport, zoom }
      const area = new RepaintArea(800, 600, 1)
      for (let i = 0; i < 1 + random(6); i++) {
        const [x, y] = [random(800), random(600)]
        area.add(box(x, y, x + random(90), y + random(90)))
      }
      const project = createScreenProjector(now)
      const found = area.nodesNear({ nodes, viewport: now })
      seen.push(found)
      if (found)
        expect(found).toEqual(
          [...nodes.keys()].filter((at) =>
            area.touches(
              nodeScreenBounds(nodes[at], project(nodes[at].position), zoom)
            )
          )
        )
    }
    expect(seen[0]).toBeNull()
    expect(seen.slice(1)).not.toContain(null)
    expect(seen.slice(1).flat().length).toBeGreaterThan(50)
  })

  it('leaves nodes in another order to the caller', () => {
    const base = [nodeAt(0, 0, 0), nodeAt(1, 5, 5)]
    prepareRecords(base)
    const nodes = raiseRecords(base, [0])
    const area = new RepaintArea(800, 600, 1)
    area.add(box(390, 290, 410, 310))
    area.nodesNear({ nodes: base, viewport })
    expect(area.nodesNear({ nodes: base, viewport })).toEqual([0, 1])
    expect(area.nodesNear({ nodes, viewport })).toBeNull()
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
