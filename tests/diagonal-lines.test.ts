import { describe, expect, it } from 'vitest'
import type { Point, RawGraphInput } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createObstacleRouter,
  type GraphLayout,
  type ObstacleRouterOptions
} from '@graphspotlight/layouts'

const half = 20
const node = (id: string, x: number, y: number) => ({
  id,
  position: { x, y }
})
/** Twelve nodes in a loose grid, and lines between far apart ones. */
const crowd = {
  nodes: Array.from({ length: 12 }, (_, at) =>
    node(
      `n${at}`,
      (at % 4) * 110 + (at % 3) * 13,
      Math.floor(at / 4) * 120 + (at % 2) * 17
    )
  ),
  edges: [
    [0, 11],
    [1, 8],
    [2, 9],
    [3, 4],
    [5, 10],
    [6, 8],
    [0, 7],
    [4, 11],
    [1, 6]
  ].map(([from, to]) => ({
    id: `${from}-${to}`,
    source: `n${from}`,
    target: `n${to}`
  }))
} satisfies RawGraphInput

async function run(graph: RawGraphInput, layout: GraphLayout) {
  const engine = createGraphEngine({
    graph,
    layout,
    theme: { node: { radius: half } }
  })
  await engine.runLayout({ output: { edgeRoutes: 'required' } })
  const result = {
    nodes: engine.snapshot().nodes.map(({ id, position }) => ({
      id: String(id),
      ...position!
    })),
    routes: new Map(
      (engine.getLayoutArtifacts().edgeRoutes ?? []).map(({ id, points }) => [
        String(id),
        points
      ])
    )
  }
  engine.destroy()
  return result
}
const route = (graph: RawGraphInput, options: ObstacleRouterOptions = {}) =>
  run(graph, createObstacleRouter({ lines: 'octilinear', ...options }))

const parts = (points: readonly Point[]) =>
  points.slice(1).map((to, at) => [points[at], to] as const)

/** How far each part of a line is from the nearest multiple of 45 degrees. */
const offAngle = (points: readonly Point[]) =>
  Math.max(
    ...parts(points).map(([a, b]) => {
      const turns = Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)
      return Math.abs(turns - Math.round(turns))
    })
  )
const isSlanted = ([a, b]: readonly [Point, Point]) =>
  Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01

function crossings(routes: ReadonlyMap<string, readonly Point[]>): number {
  const side = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const all = [...routes.values()].map(parts)
  let count = 0
  for (const [at, one] of all.entries())
    for (const other of all.slice(at + 1))
      for (const [a, b] of one)
        for (const [c, d] of other)
          if (
            side(a, b, c) * side(a, b, d) < 0 &&
            side(c, d, a) * side(c, d, b) < 0
          )
            count++
  return count
}

/** Whether a line comes into a node that is not one of its ends. */
function touchesNode(
  points: readonly Point[],
  nodes: readonly { id: string; x: number; y: number }[],
  ends: readonly string[]
): boolean {
  return parts(points).some(([a, b]) =>
    Array.from({ length: 101 }, (_, step) => ({
      x: a.x + ((b.x - a.x) * step) / 100,
      y: a.y + ((b.y - a.y) * step) / 100
    })).some((point) =>
      nodes.some(
        ({ id, x, y }) =>
          !ends.includes(id) &&
          Math.max(Math.abs(point.x - x), Math.abs(point.y - y)) < half - 0.01
      )
    )
  )
}

describe('Lines at 45 degrees', () => {
  it('replaces a corner by a diagonal and leaves the nodes straight', async () => {
    const { routes } = await route({
      nodes: [node('a', 0, 0), node('b', 200, 200)],
      edges: [{ id: 'e', source: 'a', target: 'b' }]
    })
    const points = routes.get('e')!
    expect(offAngle(points)).toBeLessThan(1e-6)
    expect(parts(points).filter(isSlanted)).toHaveLength(1)
    expect(isSlanted(parts(points)[0])).toBe(false)
    expect(isSlanted(parts(points).at(-1)!)).toBe(false)
  })

  it.each([
    ['usual', {}],
    ['separate', { ends: 'separate' }],
    ['shared', { sharedLines: 'target' }]
  ] as const)(
    'draws a crowded picture without new crossings (%s)',
    async (_, options) => {
      const square = await route(crowd, { ...options, lines: 'orthogonal' })
      const { routes, nodes } = await route(crowd, options)
      expect(routes.size).toBe(square.routes.size)
      expect(crossings(routes)).toBeLessThanOrEqual(crossings(square.routes))
      let slanted = 0
      for (const { id, source, target } of crowd.edges) {
        const points = routes.get(id)!
        expect(offAngle(points)).toBeLessThan(1e-6)
        expect(touchesNode(points, nodes, [source, target])).toBe(false)
        expect(points[0]).toEqual(square.routes.get(id)![0])
        slanted += parts(points).filter(isSlanted).length
      }
      expect(slanted).toBeGreaterThan(crowd.edges.length / 2)
    }
  )

  it('keeps a shared line in one piece', async () => {
    const { routes } = await route(
      {
        nodes: [
          node('a', 0, 0),
          node('b', 100, 0),
          node('c', 200, 0),
          node('end', 500, 260)
        ],
        edges: ['a', 'b', 'c'].map((source) => ({
          id: source,
          source,
          target: 'end'
        }))
      },
      { sharedLines: 'target' }
    )
    const ends = [...routes.values()].map((points) =>
      points.slice(-2).map(({ x, y }) => [Math.round(x), Math.round(y)])
    )
    expect(ends[1]).toEqual(ends[0])
    expect(ends[2]).toEqual(ends[0])
  })

  it('gives the same lines again when nothing changed', async () => {
    const engine = createGraphEngine({
      graph: crowd,
      layout: createObstacleRouter({ lines: 'octilinear' }),
      theme: { node: { radius: half } }
    })
    const lines = async () => {
      await engine.runLayout({ output: { edgeRoutes: 'required' } })
      return engine.getLayoutArtifacts().edgeRoutes!.map(({ points }) => points)
    }
    const first = await lines()
    expect(await lines()).toEqual(first)
    engine.destroy()
  })

  it('adds an edge to a shared line that turns at 45 degrees', async () => {
    const senders = ['a', 'b', 'c', 'd']
    const edge = (source: string) => ({ id: source, source, target: 'end' })
    const engine = createGraphEngine({
      graph: {
        nodes: [
          ...senders.map((id, at) => node(id, at * 100, 0)),
          node('end', 700, 300)
        ],
        edges: ['a', 'b', 'd'].map(edge)
      },
      layout: createObstacleRouter({
        lines: 'octilinear',
        sharedLines: 'target'
      }),
      theme: { node: { radius: half } }
    })
    const end = async (id: string) => {
      await engine.runLayout({ output: { edgeRoutes: 'required' } })
      return engine
        .getLayoutArtifacts()
        .edgeRoutes!.find((route) => route.id === id)!
        .points.slice(-3)
    }
    const before = await end('d')
    engine.store.addEdge(edge('c'))
    expect(await end('c')).toEqual(before)
    expect(await end('d')).toEqual(before)
    engine.destroy()
  })

  it('works in the hierarchical layout, also with shared lines', async () => {
    const graph = {
      nodes: Array.from({ length: 9 }, (_, at) => ({ id: `n${at}` })),
      edges: [
        [0, 1],
        [0, 2],
        [0, 3],
        [1, 4],
        [2, 4],
        [3, 5],
        [4, 6],
        [0, 6],
        [5, 7],
        [5, 8],
        [2, 8]
      ].map(([from, to]) => ({
        id: `${from}-${to}`,
        source: `n${from}`,
        target: `n${to}`
      }))
    }
    for (const sharedLines of [undefined, 'target'] as const) {
      const layout = (edgeRouting: 'orthogonal' | 'octilinear') =>
        createHierarchicalLayout({ edgeRouting, sharedLines })
      const square = await run(graph, layout('orthogonal'))
      const { nodes, routes } = await run(graph, layout('octilinear'))
      expect(nodes).toEqual(square.nodes)
      expect(crossings(routes)).toBeLessThanOrEqual(crossings(square.routes))
      const all = [...routes.values()]
      expect(Math.max(...all.map(offAngle))).toBeLessThan(1e-6)
      expect(all.flatMap(parts).filter(isSlanted).length).toBeGreaterThan(5)
      for (const { id, source, target } of graph.edges)
        expect(touchesNode(routes.get(id) ?? [], nodes, [source, target])).toBe(
          false
        )
    }
  })

  it('names the possible values when one is wrong', () => {
    expect(() =>
      createObstacleRouter({ lines: 'diagonal' as 'octilinear' })
    ).toThrow('lines must be orthogonal, curved or octilinear.')
    expect(() =>
      createHierarchicalLayout({ edgeRouting: 'diagonal' as 'octilinear' })
    ).toThrow('"octilinear"')
  })
})
