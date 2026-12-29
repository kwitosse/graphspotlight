import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createInitialLayout,
  type InitialLayoutOptions
} from '@graphspotlight/layouts'

type Links = readonly (readonly [number, number])[]

const card = { width: 140, height: 44 }

const graphOf = (
  count: number,
  links: Links,
  size?: typeof card
): RawGraph => ({
  nodes: Array.from({ length: count }, (_, id) => ({
    id,
    ...(size && { attributes: { 'graphora:nodeSize': size } })
  })),
  edges: links.map(([source, target], id) => ({ id, source, target }))
})

async function arrange(
  graph: RawGraph,
  options: InitialLayoutOptions = {}
): Promise<Point[]> {
  const { positions } = await createInitialLayout(options).run(
    createGraphStore(graph).snapshot()
  )
  return positions.map(({ position }) => position)
}

/** Groups in a ring. Every member has links to four others of its group. */
function groups(
  count: number,
  members: number,
  steps: readonly number[] = [1, 3]
): Links {
  const links: [number, number][] = []
  for (let group = 0; group < count; group++) {
    const first = group * members
    links.push([first, ((group + 1) % count) * members + 1])
    for (let member = 0; member < members; member++)
      for (const step of steps)
        links.push([first + member, first + ((member + step) % members)])
  }
  return links
}

/** A mesh with every node linked to the next one and the one below. */
function mesh(side: number): Links {
  return Array.from({ length: side * side }, (_, node) => node).flatMap(
    (node) => [
      ...(node % side < side - 1 ? [[node, node + 1] as const] : []),
      ...(node < side * (side - 1) ? [[node, node + side] as const] : [])
    ]
  )
}

/** How much the lengths of the links differ, as a share of their mean. */
function variation(points: readonly Point[], links: Links): number {
  const lengths = links.map(([a, b]) =>
    Math.hypot(points[a]!.x - points[b]!.x, points[a]!.y - points[b]!.y)
  )
  const mean = lengths.reduce((sum, length) => sum + length, 0) / lengths.length
  const spread =
    lengths.reduce((sum, length) => sum + (length - mean) ** 2, 0) /
    lengths.length
  return Math.sqrt(spread) / mean
}

function overlaps(points: readonly Point[], { width, height }: typeof card) {
  return points.flatMap((a, index) =>
    points
      .slice(0, index)
      .filter(
        (b) => Math.abs(a.x - b.x) < width && Math.abs(a.y - b.y) < height
      )
  ).length
}

describe('an even automatic layout', () => {
  it('draws the links of a mesh equally long', async () => {
    const links = mesh(12)
    const points = await arrange(graphOf(144, links))
    expect(variation(points, links)).toBeLessThan(0.04)
  })

  it('draws links in groups more equally and keeps the groups apart', async () => {
    const links = groups(8, 12)
    const points = await arrange(graphOf(96, links))
    expect(variation(points, links)).toBeLessThan(0.22)
    // The five closest nodes of nearly every node belong to its group.
    const strangers = points.flatMap((from, node) =>
      points
        .map((to, other) => ({
          other,
          away: Math.hypot(from.x - to.x, from.y - to.y)
        }))
        .sort((a, b) => a.away - b.away)
        .slice(1, 6)
        .filter(({ other }) => Math.floor(other / 12) !== Math.floor(node / 12))
    )
    expect(strangers.length / (5 * points.length)).toBeLessThan(0.1)
  })

  it.each([60, 240])(
    'keeps links between groups longer than others with %i nodes',
    async (count) => {
      const links = groups(count / 12, 12, [1, 2])
      const points = await arrange(graphOf(count, links))
      const lengthOf = (between: boolean): number => {
        const lengths = links
          .filter(
            ([a, b]) => (Math.floor(a / 12) !== Math.floor(b / 12)) === between
          )
          .map(([a, b]) =>
            Math.hypot(points[a]!.x - points[b]!.x, points[a]!.y - points[b]!.y)
          )
        return lengths.reduce((sum, length) => sum + length, 0) / lengths.length
      }
      expect(lengthOf(true)).toBeGreaterThan(1.7 * lengthOf(false))
    }
  )

  it.each([
    ['wide', { width: 1200, height: 700 }],
    ['high', { width: 390, height: 700 }]
  ])(
    'never puts wide cards on each other in a %s view',
    async (_, viewSize) => {
      const graph = graphOf(150, groups(10, 15), card)
      expect(overlaps(await arrange(graph, { viewSize }), card)).toBe(0)
    }
  )

  it('keeps separate parts apart', async () => {
    const part = mesh(5)
    const links = [0, 25, 50, 75].flatMap((first) =>
      part.map(([a, b]) => [a + first, b + first] as const)
    )
    const points = await arrange(graphOf(104, links, card))
    expect(overlaps(points, card)).toBe(0)
  })

  it('leaves the leaves of a tree around their parent', async () => {
    const links = Array.from(
      { length: 72 },
      (_, index) => [index < 8 ? 0 : 1 + ((index - 8) % 8), index + 1] as const
    )
    const points = await arrange(graphOf(73, links))
    for (let parent = 1; parent <= 8; parent++) {
      const angles = links
        .filter((link) => link.includes(parent))
        .map(([a, b]) => (a === parent ? b : a))
        .map((node) =>
          Math.atan2(
            points[node]!.y - points[parent]!.y,
            points[node]!.x - points[parent]!.x
          )
        )
        .sort((a, b) => a - b)
      const widest = Math.max(
        ...angles.map(
          (angle, index) =>
            (angles[index + 1] ?? angles[0]! + 2 * Math.PI) - angle
        )
      )
      expect(widest).toBeLessThan(2.2)
    }
  })

  it('draws the same graph the same way', async () => {
    const graph = graphOf(96, groups(8, 12))
    expect(await arrange(graph)).toEqual(await arrange(graph))
  })
})
