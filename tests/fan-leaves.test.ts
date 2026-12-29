import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createInitialLayout } from '@graphspotlight/layouts'

type Links = readonly (readonly [number, number])[]

const round = { width: 30, height: 30 }
const card = { width: 140, height: 44 }

/** One node with many leaves and a tail of three nodes. */
function star(leaves: number): Links {
  const links = Array.from(
    { length: leaves + 1 },
    (_, index) => [0, index + 1] as const
  )
  return [...links, [leaves + 1, leaves + 2], [leaves + 2, leaves + 3]]
}

const graphOf = (links: Links, size: typeof round): RawGraph => ({
  nodes: Array.from({ length: Math.max(...links.flat()) + 1 }, (_, id) => ({
    id,
    attributes: { 'graphora:nodeSize': size }
  })),
  edges: links.map(([source, target], id) => ({ id, source, target }))
})

async function arrange(
  graph: RawGraph,
  previousPositions?: ReadonlyMap<string, Point>
) {
  const { positions } = await createInitialLayout({
    viewSize: { width: 1200, height: 675 },
    ...(previousPositions && { previousPositions })
  }).run(createGraphStore(graph).snapshot())
  return new Map(positions.map(({ key, position }) => [key, position]))
}

/** How many lines come closer than `reach` to a node that is not their end. */
function linesOverNodes(
  points: readonly Point[],
  links: Links,
  reach: number
): number {
  return links.flatMap(([from, to]) => {
    const a = points[from]!
    const b = points[to]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    return points.filter((point, node) => {
      if (node === from || node === to) return false
      const share = Math.max(
        0,
        Math.min(
          1,
          ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)
        )
      )
      return (
        Math.hypot(a.x + share * dx - point.x, a.y + share * dy - point.y) <
        reach
      )
    })
  }).length
}

const closest = (points: readonly Point[]) =>
  Math.min(
    ...points.flatMap((a, index) =>
      points.slice(0, index).map((b) => Math.hypot(a.x - b.x, a.y - b.y))
    )
  )

describe('leaves in the automatic layout', () => {
  it.each([12, 16, 24, 36, 60])(
    'draws no line over another leaf with %i leaves',
    async (leaves) => {
      const links = star(leaves)
      const points = [...(await arrange(graphOf(links, round))).values()]
      expect(linesOverNodes(points, links, 15)).toBe(0)
      expect(closest(points)).toBeGreaterThan(30)
    }
  )

  it('keeps wide cards apart', async () => {
    const points = [...(await arrange(graphOf(star(30), card))).values()]
    const overlaps = points.flatMap((a, index) =>
      points
        .slice(0, index)
        .filter(
          (b) =>
            Math.abs(a.x - b.x) < card.width &&
            Math.abs(a.y - b.y) < card.height
        )
    )
    expect(overlaps).toHaveLength(0)
  })

  it('leaves room for what else belongs to the graph', async () => {
    // Two such nodes with a circle between them.
    const links: Links = [
      ...Array.from({ length: 20 }, (_, leaf) => [0, leaf + 8] as const),
      ...Array.from({ length: 20 }, (_, leaf) => [1, leaf + 28] as const),
      ...[0, 2, 3, 1, 4, 5].map(
        (node, index, ring) => [node, ring[(index + 1) % ring.length]!] as const
      ),
      [2, 6],
      [4, 7]
    ]
    const points = [...(await arrange(graphOf(links, round))).values()]
    expect(linesOverNodes(points, links, 15)).toBe(0)
    expect(closest(points)).toBeGreaterThan(30)
  })

  it('keeps the leaves in place when another one comes', async () => {
    const links = star(60)
    const before = await arrange(graphOf(links, round))
    const more: Links = [...links, [0, 64]]
    const after = await arrange(graphOf(more, round), before)
    const moves = [...before].map(([key, { x, y }]) => {
      const now = after.get(key)!
      return Math.hypot(now.x - x, now.y - y)
    })
    expect(
      moves.reduce((sum, way) => sum + way, 0) / moves.length
    ).toBeLessThan(15)
    // The new leaf may still cover a few lines, but the rows stay.
    expect(linesOverNodes([...after.values()], more, 15)).toBeLessThan(8)
  })
})
