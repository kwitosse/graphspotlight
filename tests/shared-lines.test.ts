import { describe, expect, it } from 'vitest'
import type { Point, RawGraphInput } from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createObstacleRouter,
  type GraphLayout,
  type ObstacleRouterOptions,
  type SharedLine,
  type SharedLines
} from '@graphspotlight/layouts'
import {
  createViewport,
  distanceToEdgePath,
  resolveEdgeGeometries,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

type Routes = Record<string, readonly Point[]>

/** Ten services in a row write to one queue. A store stands in between. */
const services = Array.from({ length: 10 }, (_, at) => `s${at}`)
const queue = {
  nodes: [
    ...services.map((id, at) => ({ id, position: { x: at * 100, y: 0 } })),
    { id: 'store', position: { x: 250, y: 150 } },
    { id: 'queue', position: { x: 450, y: 300 } }
  ],
  edges: services.map((id) => ({ id, source: id, target: 'queue' }))
} satisfies RawGraphInput

async function arrange(
  graph: RawGraphInput,
  layout: GraphLayout,
  options: object = {}
): Promise<GraphEngine> {
  const engine = createGraphEngine({
    graph,
    layout,
    theme: { node: { radius: 20 } },
    ...options
  })
  await engine.runLayout({ output: { edgeRoutes: 'required' } })
  return engine
}

const routesOf = (engine: GraphEngine): Routes =>
  Object.fromEntries(
    (engine.getLayoutArtifacts().edgeRoutes ?? []).map(({ id, points }) => [
      String(id),
      points
    ])
  )

const route = async (graph: RawGraphInput, options: ObstacleRouterOptions) =>
  arrange(graph, createObstacleRouter(options))

function length(points: readonly Point[]): number {
  return points
    .slice(1)
    .reduce(
      (sum, { x, y }, at) =>
        sum + Math.hypot(x - points[at].x, y - points[at].y),
      0
    )
}

/** Points along a route, one unit apart, from its end to its start. */
function backward(points: readonly Point[]): Point[] {
  const way = [...points].reverse()
  return way.slice(1).flatMap((to, at) => {
    const from = way[at]
    const count = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y))
    return Array.from({ length: count }, (_, step) => ({
      x: from.x + ((to.x - from.x) * step) / count,
      y: from.y + ((to.y - from.y) * step) / count
    }))
  })
}

/** How long two routes are the same, counted from their common end. */
function together(a: readonly Point[], b: readonly Point[]): number {
  const [one, other] = [backward(a), backward(b)]
  let at = 0
  while (
    at < Math.min(one.length, other.length) &&
    Math.hypot(one[at].x - other[at].x, one[at].y - other[at].y) < 1.5
  )
    at++
  return at
}

/** Nodes that a route touches, apart from those at its ends. */
function touched(engine: GraphEngine, room: number): string[] {
  const { nodes, edges } = engine.snapshot()
  const routes = routesOf(engine)
  return edges.flatMap(({ id, source, target }) =>
    nodes
      .filter(({ id: node }) => node !== source && node !== target)
      .filter(({ position }) =>
        backward(routes[String(id)] ?? []).some(
          ({ x, y }) =>
            Math.abs(x - position!.x) < 20 + room &&
            Math.abs(y - position!.y) < 20 + room
        )
      )
      .map((node) => `${id} at ${node.id}`)
  )
}

/** Sum of the lines in the picture, where shared ones count once. */
function ink(routes: Routes): number {
  return new Set(
    Object.values(routes).flatMap((points) =>
      backward(points).map(({ x, y }) => `${Math.round(x)} ${Math.round(y)}`)
    )
  ).size
}

function randomGraph(seed: number): RawGraphInput {
  let state = seed * 7919
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const nodes = Array.from({ length: 24 }, (_, at) => ({
    id: `n${at}`,
    position: {
      x: (at % 6) * 130 + random() * 50,
      y: Math.floor(at / 6) * 120 + random() * 50
    }
  }))
  const pick = () => `n${Math.floor(random() ** 2 * nodes.length)}`
  return {
    nodes,
    edges: Array.from({ length: 40 }, (_, at) => ({
      id: `e${at}`,
      source: pick(),
      target: pick()
    }))
  }
}

describe('shared lines in the router', () => {
  it.each(['shared', 'separate'] as const)(
    'leads ten edges along one line, ends: %s',
    async (ends) => {
      const alone = routesOf(await route(queue, { ends }))
      const engine = await route(queue, { ends, sharedLines: 'target' })
      const routes = routesOf(engine)
      expect(Object.keys(routes)).toHaveLength(10)
      expect(touched(engine, 7)).toEqual([])
      for (const id of services) {
        // Together to the queue, and alone away from the own service.
        expect(together(routes[id], routes.s4)).toBeGreaterThan(200)
        for (const other of services)
          if (other !== id)
            expect(
              length(routes[id]) - together(routes[id], routes[other])
            ).toBeGreaterThan(25)
      }
      expect(ink(routes)).toBeLessThan(ink(alone) * 0.7)
    }
  )

  it('shares the start as well, and gives each list a line of its own', async () => {
    const turned = {
      ...queue,
      edges: services.map((id) => ({ id, source: 'queue', target: id }))
    }
    const engine = await route(turned, { sharedLines: 'source' })
    const routes = Object.fromEntries(
      Object.entries(routesOf(engine)).map(([id, points]) => [
        id,
        [...points].reverse()
      ])
    )
    for (const id of services)
      expect(together(routes[id], routes.s4)).toBeGreaterThan(200)

    const groups: SharedLine[] = [
      { end: 'target', edges: services.slice(0, 5) },
      { end: 'target', edges: services.slice(5) }
    ]
    const lists: SharedLines = groups
    const split = routesOf(
      await route(queue, { sharedLines: lists, ends: 'separate' })
    )
    expect(together(split.s0, split.s4)).toBeGreaterThan(200)
    expect(together(split.s9, split.s5)).toBeGreaterThan(200)
    expect(together(split.s4, split.s5)).toBeLessThan(25)
  })

  it('keeps parallel edges and loops apart', async () => {
    for (const lines of ['orthogonal', 'curved'] as const) {
      const engine = await route(
        {
          nodes: queue.nodes,
          edges: [
            ...queue.edges,
            { id: 'again', source: 's1', target: 'queue' },
            { id: 'loop', source: 'queue', target: 'queue' }
          ]
        },
        { sharedLines: 'both', lines }
      )
      const routes = routesOf(engine)
      expect(Object.keys(routes)).toHaveLength(12)
      expect(
        Math.min(length(routes.again), length(routes.s1)) -
          together(routes.again, routes.s1)
      ).toBeGreaterThan(100)
    }
  })

  it.each(['orthogonal', 'curved'] as const)(
    'finds clear routes with a part of their own in random graphs, %s',
    async (lines) => {
      for (let seed = 1; seed <= 12; seed++)
        for (const sharedLines of [undefined, 'target', 'both'] as const) {
          const router = createObstacleRouter({ sharedLines, lines })
          const engine = await arrange(randomGraph(seed), router)
          expect(
            router
              .getDiagnostics()!
              .edges.filter((edge) => edge.status !== 'routed')
          ).toEqual([])
          expect(touched(engine, 7)).toEqual([])
          const shapes = Object.values(routesOf(engine)).map((points) =>
            JSON.stringify(points)
          )
          expect(new Set(shapes).size).toBe(shapes.length)
          engine.destroy()
        }
    }
  )

  it('hovers and clicks the single edge on its own part', async () => {
    for (const lines of ['orthogonal', 'curved'] as const) {
      let drawn: RenderSnapshot | undefined
      const renderer = {
        mount() {},
        unmount() {},
        resize() {},
        render: (next: RenderSnapshot) => void (drawn = next),
        pick: () => null
      } as GraphRenderer
      const engine = await arrange(
        queue,
        createObstacleRouter({ sharedLines: 'target', lines }),
        {
          renderer,
          viewport: createViewport({
            width: 2,
            height: 2,
            center: { x: 1, y: 1 },
            zoom: 1
          })
        }
      )
      engine.mount({} as HTMLElement)
      engine.render()
      const paths = [...resolveEdgeGeometries(drawn!).entries()]
      expect(paths).toHaveLength(10)
      const routes = routesOf(engine)
      for (const id of services) {
        // Just outside of the service, 24 units from its middle.
        const way = backward(routes[id]).reverse()
        const point = way.find(
          ({ x, y }) =>
            Math.hypot(x - way[0].x, y - way[0].y) >
            (lines === 'curved' ? 32 : 24)
        )!
        const near = paths.filter(
          ([, path]) => distanceToEdgePath(point, path) < 3
        )
        expect(near.map(([key]) => String(key))).toEqual([id])
      }
      engine.destroy()
    }
  })

  it('joins the line again after a drag', async () => {
    for (const lines of ['orthogonal', 'curved'] as const) {
      const options = { sharedLines: 'target', lines } as const
      const engine = await arrange(queue, createObstacleRouter(options), {
        rerouteOnDrag: options
      })
      const before = routesOf(engine)
      engine.updateNodePosition('s2', { x: 200, y: -90 })
      engine.nodesMoved(['s2'])
      let after = before
      for (let tries = 0; tries < 300; tries++) {
        after = routesOf(engine)
        if (after.s2 && after.s2[0].y === -90 && after.s2.length > 2) break
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      for (const id of services)
        if (id !== 's2') expect(after[id]).toEqual(before[id])
      expect(after.s2[0]).toEqual({ x: 200, y: -90 })
      expect(together(after.s2, before.s4)).toBeGreaterThan(
        lines === 'curved' ? 40 : 200
      )
      engine.destroy()
    }
  })

  it('joins a line that stays when an edge comes later', async () => {
    for (const lines of ['orthogonal', 'curved'] as const) {
      const router = createObstacleRouter({ sharedLines: 'target', lines })
      const engine = await arrange(
        { nodes: queue.nodes, edges: queue.edges.slice(1) },
        router
      )
      const before = routesOf(engine)
      engine.store.addEdge(queue.edges[0])
      await engine.runLayout({ output: { edgeRoutes: 'required' } })
      const after = routesOf(engine)
      for (const id of services.slice(1)) expect(after[id]).toEqual(before[id])
      expect(together(after.s0, before.s4)).toBeGreaterThan(40)
      expect(
        router.getDiagnostics()!.edges.map(({ status }) => status)
      ).toEqual(['routed', ...services.slice(1).map(() => 'reused')])
    }
  })

  it('rejects options that it does not know', () => {
    for (const sharedLines of ['all', {}, [{ end: 'middle', edges: [] }], [{}]])
      expect(() => createObstacleRouter({ sharedLines } as never)).toThrow(
        'sharedLines'
      )
    expect(() => createObstacleRouter({ lines: 'soft' } as never)).toThrow(
      'lines'
    )
  })
})

describe('curved lines in the router', () => {
  const wall = {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 300, y: 0 } },
      { id: 'wall', position: { x: 150, y: 5 } },
      { id: 'c', position: { x: 0, y: 200 } },
      { id: 'd', position: { x: 300, y: 240 } }
    ],
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'cd', source: 'c', target: 'd' },
      { id: 'dc', source: 'd', target: 'c' },
      { id: 'ac', source: 'a', target: 'c' }
    ]
  } satisfies RawGraphInput

  /** The largest change of direction at a point, in degrees. */
  const sharpest = (points: readonly Point[]) =>
    Math.max(
      0,
      ...points.slice(1, -1).map((point, at) => {
        const [before, after] = [points[at], points[at + 2]]
        const turn =
          Math.atan2(after.y - point.y, after.x - point.x) -
          Math.atan2(point.y - before.y, point.x - before.x)
        return Math.abs(
          (Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI
        )
      })
    )

  it('bends softly around a node and stays straight where nothing is', async () => {
    const engine = await route(wall, { lines: 'curved' })
    const { ab, cd, dc, ac } = routesOf(engine)
    expect(ac).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 200 }
    ])
    expect(ab.length).toBeGreaterThan(6)
    expect(sharpest(ab)).toBeLessThan(20)
    expect(length(ab)).toBeLessThan(320)
    expect(touched(engine, 7)).toEqual([])
    // Two edges between the same nodes bend away from each other.
    const middle = (points: readonly Point[]) =>
      backward(points)[Math.floor(backward(points).length / 2)]
    expect(
      Math.hypot(middle(cd).x - middle(dc).x, middle(cd).y - middle(dc).y)
    ).toBeGreaterThan(15)
  })

  it('leaves at the given sides and draws loops', async () => {
    const engine = await route(
      {
        nodes: wall.nodes,
        edges: [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'free', source: 'c', target: 'c' },
          { id: 'corner', source: 'd', target: 'd' }
        ]
      },
      {
        lines: 'curved',
        portSides: (id) =>
          id === 'ab'
            ? { source: 'top', target: 'top' }
            : id === 'corner'
              ? { source: 'left', target: 'bottom' }
              : undefined
      }
    )
    const { ab, free, corner } = routesOf(engine)
    expect(ab[1].x).toBeCloseTo(0)
    expect(ab[1].y).toBeLessThan(-20)
    expect(ab.at(-2)!.x).toBeCloseTo(300)
    expect(ab.at(-2)!.y).toBeLessThan(-20)
    expect(length(free)).toBeGreaterThan(80)
    expect(corner[1].x).toBeLessThan(280)
    expect(corner.at(-2)!.y).toBeGreaterThan(260)
  })

  it('reuses its routes and keeps fixed bends', async () => {
    const router = createObstacleRouter({
      lines: 'curved',
      fixedBends: (id) => (id === 'cd' ? [{ x: 150, y: 150 }] : undefined)
    })
    const engine = await arrange(wall, router)
    const before = routesOf(engine)
    expect(before.cd).toEqual([
      { x: 0, y: 200 },
      { x: 150, y: 150 },
      { x: 300, y: 240 }
    ])
    await engine.runLayout({ output: { edgeRoutes: 'required' } })
    expect(routesOf(engine)).toEqual(before)
    expect(
      router.getDiagnostics()!.edges.every(({ status }) => status === 'reused')
    ).toBe(true)
  })
})

describe('shared lines in the hierarchical layout', () => {
  /** A chain in which each step also writes to the queue at the end. */
  const chain = {
    nodes: ['a', 'b', 'c', 'd', 'e', 'queue', 'log'].map((id) => ({ id })),
    edges: [
      ...['ab', 'bc', 'cd', 'de'].map((id) => ({
        id,
        source: id[0],
        target: id[1]
      })),
      ...['a', 'b', 'c', 'd', 'e'].map((id) => ({
        id: `${id}q`,
        source: id,
        target: 'queue'
      })),
      { id: 'log', source: 'queue', target: 'log' }
    ]
  } satisfies RawGraphInput
  const writes = ['aq', 'bq', 'cq', 'dq', 'eq']

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'joins the line as early as possible, %s',
    async (direction) => {
      const usual = routesOf(
        await arrange(
          chain,
          createHierarchicalLayout({ direction, edgeRouting: 'orthogonal' })
        )
      )
      const engine = await arrange(
        chain,
        createHierarchicalLayout({ direction, sharedLines: 'target' })
      )
      const routes = routesOf(engine)
      expect(touched(engine, 1)).toEqual([])
      expect(together(routes.aq, routes.bq)).toBeGreaterThan(
        together(usual.aq, usual.bq) + 90
      )
      expect(together(routes.bq, routes.cq)).toBeGreaterThan(100)
      for (const id of writes)
        for (const [at, { x, y }] of routes[id].entries())
          if (at > 0)
            expect(
              Math.min(
                Math.abs(x - routes[id][at - 1].x),
                Math.abs(y - routes[id][at - 1].y)
              )
            ).toBeLessThan(1e-6)
    }
  )

  it('shares the start of edges in the other direction', async () => {
    const turned = {
      nodes: chain.nodes,
      edges: chain.edges.map(({ id, source, target }) => ({
        id,
        source: target,
        target: source
      }))
    }
    const routes = routesOf(
      await arrange(turned, createHierarchicalLayout({ sharedLines: 'source' }))
    )
    expect(
      together([...routes.aq].reverse(), [...routes.bq].reverse())
    ).toBeGreaterThan(150)
  })

  it('gives each list its own line and place at the node', async () => {
    const engine = await arrange(
      queue,
      createHierarchicalLayout({
        sharedLines: [
          { end: 'target', edges: services.slice(0, 5) },
          { end: 'target', edges: services.slice(5) }
        ]
      })
    )
    const routes = routesOf(engine)
    expect(together(routes.s0, routes.s3)).toBeGreaterThan(40)
    expect(together(routes.s9, routes.s6)).toBeGreaterThan(40)
    const places = services.map((id) => routes[id].at(-2)!.x)
    expect(new Set(places).size).toBe(2)
  })

  it('keeps every edge clear and with a part of its own in random graphs', async () => {
    for (let seed = 1; seed <= 10; seed++)
      for (const sharedLines of ['target', 'source', 'both'] as const) {
        const { nodes, edges } = randomGraph(seed)
        const engine = await arrange(
          { nodes: nodes!.map(({ id }) => ({ id })), edges },
          createHierarchicalLayout({ sharedLines, direction: 'LR' })
        )
        expect(touched(engine, 0)).toEqual([])
        const shapes = Object.values(routesOf(engine)).map((points) =>
          JSON.stringify(points)
        )
        expect(new Set(shapes).size).toBe(shapes.length)
        engine.destroy()
      }
  })

  it('needs right angles and describes its options', () => {
    expect(
      createHierarchicalLayout({ sharedLines: 'target' }).options
    ).toMatchObject({ edgeRouting: 'orthogonal', sharedLines: 'target' })
    expect(() =>
      createHierarchicalLayout({ sharedLines: 'target', edgeRouting: 'direct' })
    ).toThrow('orthogonal')
    expect(() =>
      createHierarchicalLayout({ sharedLines: 'all' } as never)
    ).toThrow('sharedLines')
    const key = (edges: string[]) =>
      createHierarchicalLayout({ sharedLines: [{ end: 'target', edges }] })
        .configurationKey
    expect(key(['a'])).toBe(key(['a']))
    expect(key(['a'])).not.toBe(key(['b']))
  })
})
