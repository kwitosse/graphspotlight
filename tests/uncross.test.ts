import { describe, expect, it } from 'vitest'
import { createGraphStore, type Point } from '@graphspotlight/core'
import {
  createInitialLayout,
  createOrthogonalLayout,
  type GraphLayout
} from '@graphspotlight/layouts'

type Links = readonly (readonly [number, number])[]

/** A random tree with some extra links. */
function sparse(nodes: number, links: number, seed: number): Links {
  let state = seed
  const below = (limit: number) => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32
    return Math.floor((state / 2 ** 32) * limit)
  }
  const found = new Map<string, readonly [number, number]>()
  const add = (a: number, b: number) => {
    if (a !== b) found.set(`${Math.min(a, b)}-${Math.max(a, b)}`, [a, b])
  }
  for (let node = 1; node < nodes; node++) add(below(node), node)
  while (found.size < links) add(below(nodes), below(nodes))
  return [...found.values()]
}

/** Groups of twelve nodes that build on each other, with many triangles. */
function grouped(nodes: number, seed: number): Links {
  let state = seed
  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32
    return state / 2 ** 32
  }
  const found = new Map<string, readonly [number, number]>()
  const add = (node: number, from: number) => {
    const other = from + Math.floor(random() * (node - from))
    if (other < node) found.set(`${other}-${node}`, [other, node])
  }
  for (let node = 1; node < nodes; node++) {
    const start = node - (node % 12)
    add(node, node > start ? start : 0)
    if (random() < 0.3) add(node, start)
    if (random() < 0.2) add(node, 0)
  }
  return [...found.values()]
}

async function run(layout: GraphLayout, nodes: number, links: Links) {
  const graph = createGraphStore({
    nodes: Array.from({ length: nodes }, (_, id) => ({ id })),
    edges: links.map(([source, target], id) => ({ id, source, target }))
  }).snapshot()
  const result = await layout.run(graph, {
    output: { edgeRoutes: 'if-supported', labelPlacements: 'ignore' }
  })
  const points = result.positions.map(({ position }) => position)
  const routes = new Map(
    result.edgeRoutes?.mode === 'replace'
      ? result.edgeRoutes.items.map(({ id, points }) => [Number(id), points])
      : []
  )
  return {
    points,
    lines: links.map(
      ([a, b], link) => routes.get(link) ?? [points[a]!, points[b]!]
    )
  }
}

/** Crossings of links that share no node. */
function crossings(lines: readonly (readonly Point[])[], links: Links): number {
  const side = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const pieces = lines.flatMap((line, link) =>
    line.slice(1).map((to, index) => ({ link, from: line[index]!, to }))
  )
  return pieces.flatMap((one, index) =>
    pieces
      .slice(0, index)
      .filter(
        (other) =>
          one.link !== other.link &&
          !links[one.link]!.some((end) => links[other.link]!.includes(end)) &&
          side(one.from, one.to, other.from) *
            side(one.from, one.to, other.to) <
            0 &&
          side(other.from, other.to, one.from) *
            side(other.from, other.to, one.to) <
            0
      )
  ).length
}

async function meanCrossings(
  layout: () => GraphLayout,
  nodes: number,
  count: number
): Promise<number> {
  const seeds = [21, 22, 23]
  let sum = 0
  for (const seed of seeds) {
    const links = sparse(nodes, count, seed)
    const { lines } = await run(layout(), nodes, links)
    sum += crossings(lines, links)
  }
  return sum / seeds.length
}

describe('crossings in graphs with few links', () => {
  it.each([
    [60, 75, 13],
    [90, 110, 23]
  ])(
    'draws %i nodes and %i links with few crossings',
    async (nodes, links, most) => {
      expect(
        await meanCrossings(() => createInitialLayout(), nodes, links)
      ).toBeLessThan(most)
    }
  )

  // A busy computer needs longer than usual for the routes.
  it('does the same with right angles', { timeout: 20_000 }, async () => {
    expect(
      await meanCrossings(() => createOrthogonalLayout(), 60, 75)
    ).toBeLessThan(8)
  })

  it('keeps room between nodes when a large part has groups', async () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { points } = await run(
        createInitialLayout(),
        120,
        grouped(120, seed)
      )
      const touching = points.flatMap((one, index) =>
        points
          .slice(0, index)
          .filter(
            (other) =>
              Math.abs(one.x - other.x) < 32 && Math.abs(one.y - other.y) < 32
          )
      )
      expect(touching, `graph ${seed}`).toEqual([])
    }
  })

  it('draws the same graph the same way', async () => {
    const links = sparse(60, 75, 5)
    const first = await run(createInitialLayout(), 60, links)
    const second = await run(createInitialLayout(), 60, links)
    expect(first.points).toEqual(second.points)
  })
})
