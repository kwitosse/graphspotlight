import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createObstacleRouter,
  diagnoseLayout,
  type ObstaclePortSides,
  type LayoutResult,
  type ResolvedObstacleRouterOptions
} from '@graphspotlight/layouts'
import { resolveObstacleRouterOptions } from '@graphspotlight/layouts/runtime'

function fixture(extraEdges = false) {
  const router = createObstacleRouter()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 300, y: 0 } },
        { id: 'blocker', position: { x: 150, y: 0 } },
        { id: 'c', position: { x: 0, y: 300 } },
        { id: 'd', position: { x: 300, y: 300 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b', directed: true },
        { id: 'cd', source: 'c', target: 'd' },
        ...(extraEdges
          ? [
              { id: 'ab2', source: 'a', target: 'b' },
              { id: 'ba', source: 'b', target: 'a' },
              { id: 'aa', source: 'a', target: 'a' }
            ]
          : [])
      ]
    },
    theme: { node: { radius: 20 } },
    layout: router
  })
  const measure = (blockerHeight = 120) => {
    const geometry = engine.createLayoutGeometry({ padding: 5 })
    engine.setLayoutGeometry({
      ...geometry,
      nodes: geometry.nodes.map((node) =>
        node.key === 'blocker'
          ? {
              ...node,
              size: { width: 80, height: blockerHeight },
              padding: { left: 12, right: 18, top: 7, bottom: 11 }
            }
          : node
      )
    })
  }
  measure()
  return { router, engine, measure }
}
describe('obstacle router as the only layout', () => {
  it('measures the nodes and draws its routes without further options', async () => {
    const { nodes, edges } = fixture().engine.snapshot()
    const engine = createGraphEngine({
      graph: {
        nodes: nodes.map(({ id, position }) => ({ id, position: position! })),
        edges: edges.map(({ id, source, target }) => ({ id, source, target }))
      },
      layout: createObstacleRouter()
    })
    await engine.runLayout()
    const { edgeRoutes } = engine.getLayoutArtifacts()
    expect(edgeRoutes?.map(({ id }) => id)).toEqual(['ab', 'cd'])
    // The route leaves the straight line, on which the blocker lies.
    expect(edgeRoutes![0].points.some(({ y }) => Math.abs(y) > 16)).toBe(true)

    await engine.runLayout({
      measureNodes: { padding: 8 },
      output: { edgeRoutes: 'ignore' }
    })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()

    // A route depends on every node, so none outlives a move.
    await engine.runLayout()
    engine.updateNodePosition('blocker', { x: 150, y: 90 })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    engine.destroy()
  })
})

function routes(result: LayoutResult) {
  if (result.edgeRoutes?.mode !== 'replace')
    throw new Error('Expected replacement routes.')
  return result.edgeRoutes.items
}
function assertAvoidance(
  result: LayoutResult,
  engine: ReturnType<typeof fixture>['engine']
) {
  const nodes = new Map(engine.snapshot().nodes.map((node) => [node.key, node]))
  const geometry = engine.getLayoutGeometry()!
  for (const route of routes(result)) {
    const edge = engine.snapshot().edges.find((edge) => edge.key === route.key)!
    expect(route.points[0]).toEqual(nodes.get(edge.sourceKey)!.position)
    expect(route.points.at(-1)).toEqual(nodes.get(edge.targetKey)!.position)
    for (let index = 1; index < route.points.length; index++) {
      const a = route.points[index - 1],
        b = route.points[index]
      expect(a.x === b.x || a.y === b.y).toBe(true)
      for (const box of geometry.nodes) {
        if (
          (index === 1 && box.key === edge.sourceKey) ||
          (index === route.points.length - 1 && box.key === edge.targetKey)
        )
          continue
        const center = nodes.get(box.key)!.position!
        const left = center.x - box.size.width / 2 - box.padding.left
        const right = center.x + box.size.width / 2 + box.padding.right
        const top = center.y - box.size.height / 2 - box.padding.top
        const bottom = center.y + box.size.height / 2 + box.padding.bottom
        const penetrates =
          a.x === b.x
            ? a.x > left &&
              a.x < right &&
              Math.max(a.y, b.y) > top &&
              Math.min(a.y, b.y) < bottom
            : a.y > top &&
              a.y < bottom &&
              Math.max(a.x, b.x) > left &&
              Math.min(a.x, b.x) < right
        expect(
          penetrates,
          `${route.key} segment ${index} intersects ${box.key}`
        ).toBe(false)
      }
    }
  }
}

function engineFor(graph: RawGraph) {
  const engine = createGraphEngine({ graph })
  engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
  return engine
}

/** Cards in rows. Most edges lead to the next row, some skip one. */
function rows(columns: number, count: number, extra: number): RawGraph {
  let state = 7
  const random = (below: number) => {
    state = (state * 48271) % 2147483647
    return state % below
  }
  const edges: { id: string; source: string; target: string }[] = []
  const add = (from: number, to: number) => {
    const key = [`n${from}`, `n${to}`] as const
    if (
      !edges.some(
        ({ source, target }) => source === key[0] && target === key[1]
      )
    )
      edges.push({ id: key.join('-'), source: key[0], target: key[1] })
  }
  for (let to = columns; to < columns * count; to++) {
    const row = Math.floor(to / columns)
    add((row - 1) * columns + random(columns), to)
    for (let more = 0; more < extra; more++)
      if (random(2) === 0)
        add(Math.max(0, row - 1 - random(2)) * columns + random(columns), to)
  }
  return {
    nodes: Array.from({ length: columns * count }, (_, index) => ({
      id: `n${index}`,
      position: {
        x: (index % columns) * 210 + Math.floor(index / columns) * 37,
        y: Math.floor(index / columns) * 110
      },
      attributes: { 'graphora:nodeSize': { width: 160, height: 40 } }
    })),
    edges
  }
}

/** Pairs of edges without a common node that lie on the same line. */
function sharedLines(
  result: LayoutResult,
  engine: ReturnType<typeof engineFor>
): string[] {
  const edges = new Map(engine.snapshot().edges.map((edge) => [edge.key, edge]))
  const found: string[] = []
  const items = routes(result)
  for (const [index, first] of items.entries())
    for (const second of items.slice(index + 1)) {
      const a = edges.get(first.key)!,
        b = edges.get(second.key)!
      if (
        [a.sourceKey, a.targetKey].some(
          (key) => key === b.sourceKey || key === b.targetKey
        )
      )
        continue
      const shares = first.points.slice(1).some((to, i) =>
        second.points.slice(1).some((end, j) => {
          const from = first.points[i],
            start = second.points[j]
          return (['x', 'y'] as const).some((axis) => {
            const along = axis === 'x' ? 'y' : 'x'
            return (
              from[axis] === to[axis] &&
              start[axis] === end[axis] &&
              Math.abs(from[axis] - start[axis]) < 1 &&
              Math.min(
                Math.max(from[along], to[along]),
                Math.max(start[along], end[along])
              ) -
                Math.max(
                  Math.min(from[along], to[along]),
                  Math.min(start[along], end[along])
                ) >
                1
            )
          })
        })
      )
      if (shares) found.push(`${first.key} ${second.key}`)
    }
  return found
}

describe('obstacle router', () => {
  it('honors hard sides, invalidates changed sides and rejects a blocked connector', async () => {
    const { engine, measure } = fixture(true)
    let sides: ObstaclePortSides = { source: 'bottom', target: 'top' }
    const router = createObstacleRouter({
      portSides: (id) => (id === 'ab' ? sides : undefined)
    })
    const run = async () => {
      const result = await router.run(engine.snapshot(), {
        geometry: engine.getLayoutGeometry()!
      })
      assertAvoidance(result, engine)
      return routes(result).find((route) => route.key === 'ab')?.points
    }
    const original = await run()
    expect(original![1].x).toBe(0)
    expect(original![1].y).toBeGreaterThan(0)
    expect(original!.at(-2)!.x).toBe(300)
    expect(original!.at(-2)!.y).toBeLessThan(0)
    expect(await run()).toBe(original)
    sides = { source: 'right' }
    const changed = await run()
    expect(changed![1].x).toBeGreaterThan(0)
    expect(changed![1].y).toBe(0)
    engine.store.updateNodePosition('blocker', { x: 110, y: 0 })
    measure()
    expect(await run()).toBeDefined()
    const geometry = engine.getLayoutGeometry()!
    engine.setLayoutGeometry({
      ...geometry,
      nodes: geometry.nodes.map((node) =>
        node.key === 'blocker'
          ? { ...node, size: { ...node.size, width: 170 } }
          : node
      )
    })
    expect(await run()).toBeUndefined()
    expect(
      router.getDiagnostics()?.edges.find((edge) => edge.key === 'ab')?.status
    ).toBe('no-path')
    sides = { target: 'left' }
    const recovered = await run()
    expect(recovered!.at(-2)!.x).toBeLessThan(300)
    expect(recovered!.at(-2)!.y).toBe(0)
    engine.destroy()
  })

  it('routes loops with one or two distinct fixed sides and diagnoses a repeated midpoint', async () => {
    const { engine } = fixture(true)
    let sides: ObstaclePortSides = { target: 'bottom' }
    const router = createObstacleRouter({
      portSides: (id) => (id === 'aa' ? sides : undefined)
    })
    const loop = async () => {
      const result = await router.run(engine.snapshot(), {
        geometry: engine.getLayoutGeometry()!
      })
      assertAvoidance(result, engine)
      return routes(result).find((route) => route.key === 'aa')?.points
    }
    const one = await loop()
    expect(one!.at(-2)!.x).toBe(0)
    expect(one!.at(-2)!.y).toBeGreaterThan(0)
    sides = { source: 'left', target: 'bottom' }
    const two = await loop()
    expect(two![1].x).toBeLessThan(0)
    expect(two![1].y).toBe(0)
    expect(two!.at(-2)!.x).toBe(0)
    expect(two!.at(-2)!.y).toBeGreaterThan(0)
    sides = { source: 'bottom', target: 'bottom' }
    expect(await loop()).toBeUndefined()
    expect(
      router.getDiagnostics()?.edges.find((edge) => edge.key === 'aa')?.status
    ).toBe('no-path')
    engine.destroy()
  })

  it('detours around asymmetric measured padding without mutating source state', async () => {
    const { engine, router } = fixture()
    const before = engine.snapshot()
    const result = await router.run(before, {
      geometry: engine.getLayoutGeometry()!
    })
    expect(routes(result)).toHaveLength(2)
    expect(routes(result)[0].points.length).toBeGreaterThan(2)
    assertAvoidance(result, engine)
    expect(engine.snapshot()).toEqual(before)
    expect(result.positions).toEqual([])
    expect(Object.isFrozen(routes(result)[0].points[0])).toBe(true)
    const other = createObstacleRouter()
    expect(
      await other.run(before, { geometry: engine.getLayoutGeometry()! })
    ).toEqual(result)
    engine.destroy()
  })

  it('routes parallel, reciprocal and self-loop edges with distinct visible paths', async () => {
    const { engine, router } = fixture(true)
    const result = await router.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    expect(routes(result)).toHaveLength(5)
    assertAvoidance(result, engine)
    const siblings = routes(result).filter((route) =>
      ['ab', 'ab2', 'ba'].includes(route.key)
    )
    expect(
      new Set(
        siblings.map((route) =>
          JSON.stringify(
            [...route.points].sort((a, b) => a.x - b.x || a.y - b.y)
          )
        )
      ).size
    ).toBe(3)
    const loop = routes(result).find((route) => route.key === 'aa')!
    expect(loop.points.length).toBeGreaterThanOrEqual(5)
    engine.destroy()
  })

  it.each([
    [8, 5, 1],
    [10, 6, 5]
  ])(
    'routes %i x %i cards within the default limits and gives unrelated edges their own lines',
    async (columns, count, extra) => {
      const engine = engineFor(rows(columns, count, extra))
      const router = createObstacleRouter()
      const context = { geometry: engine.getLayoutGeometry()! }
      const result = await router.run(engine.snapshot(), context)
      expect(routes(result)).toHaveLength(engine.snapshot().edges.length)
      expect(
        router.getDiagnostics()!.edges.every((edge) => edge.status === 'routed')
      ).toBe(true)
      assertAvoidance(result, engine)
      expect(sharedLines(result, engine)).toEqual([])
      expect(
        await createObstacleRouter().run(engine.snapshot(), context)
      ).toEqual(result)
      expect(routes(await router.run(engine.snapshot(), context))).toEqual(
        routes(result)
      )
      engine.destroy()
    }
  )

  it('finds a way for every edge of a crowded picture without further options', async () => {
    // Long edges in all directions, far more than a layout would leave.
    const side = 12
    const engine = engineFor({
      nodes: Array.from({ length: side * side }, (_, at) => ({
        id: `n${at}`,
        position: { x: (at % side) * 120, y: Math.floor(at / side) * 110 }
      })),
      edges: Array.from({ length: 420 }, (_, at) => ({
        id: `e${at}`,
        source: `n${(at * 37) % (side * side)}`,
        target: `n${(at * 61 + 29) % (side * side)}`
      })).filter(({ source, target }) => source !== target)
    })
    const router = createObstacleRouter()
    const context = { geometry: engine.getLayoutGeometry()! }
    const result = await router.run(engine.snapshot(), context)
    const { edges, visited } = router.getDiagnostics()!
    expect(edges.filter(({ status }) => status !== 'routed')).toEqual([])
    assertAvoidance(result, engine)
    // A limit of the application still counts for all edges together.
    const limited = createObstacleRouter({ maxVisited: 5000 })
    await limited.run(engine.snapshot(), context)
    expect(visited).toBeGreaterThan(5000)
    expect(limited.getDiagnostics()!.visited).toBeLessThanOrEqual(5000)
    engine.destroy()
  })

  it('finds a way across a whole picture with many nodes', async () => {
    // Hardly any two nodes share a row or column, so the grid has many lines.
    const nodes = Array.from({ length: 160 }, (_, index) => ({
      id: `n${index}`,
      position: {
        x: (index % 16) * 90 + ((index * 37) % 41),
        y: Math.floor(index / 16) * 90 + ((index * 53) % 43)
      }
    }))
    const engine = createGraphEngine({
      graph: {
        nodes,
        edges: [{ id: 'across', source: 'n0', target: 'n159' }]
      },
      layout: createObstacleRouter()
    })
    await engine.runLayout()
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(1)
    engine.destroy()
  })

  it('gives each edge its own line and place at a node on request', async () => {
    const engine = engineFor(rows(8, 5, 1))
    const router = createObstacleRouter({ ends: 'separate' })
    const context = { geometry: engine.getLayoutGeometry()! }
    const result = await router.run(engine.snapshot(), context)
    const items = routes(result)
    expect(items).toHaveLength(engine.snapshot().edges.length)
    const nodes = new Map(
      context.geometry.nodes.map(({ key, size }) => [
        key,
        {
          ...engine.snapshot().nodes.find((node) => node.key === key)!
            .position!,
          halfWidth: size.width / 2,
          halfHeight: size.height / 2
        }
      ])
    )
    const edges = new Map(
      engine.snapshot().edges.map((edge) => [edge.key, edge])
    )
    /** The lines outside the two nodes of the edge. */
    const drawn = items.flatMap(({ key, points }) => {
      const { sourceKey, targetKey } = edges.get(key)!
      const isInside = (at: number, end: string) => {
        const { x, y, halfWidth, halfHeight } = nodes.get(end)!
        return (
          Math.abs(points[at].x - x) < halfWidth &&
          Math.abs(points[at].y - y) < halfHeight
        )
      }
      return points
        .slice(1)
        .flatMap((to, at) =>
          (at === 0 && isInside(1, sourceKey)) ||
          (at === points.length - 2 && isInside(at, targetKey))
            ? []
            : [{ key, from: points[at], to }]
        )
    })
    const together = drawn.flatMap((a, at) =>
      drawn.slice(at + 1).filter((b) =>
        (['x', 'y'] as const).some((axis) => {
          const along = axis === 'x' ? 'y' : 'x'
          return (
            a.key !== b.key &&
            a.from[axis] === a.to[axis] &&
            b.from[axis] === b.to[axis] &&
            Math.abs(a.from[axis] - b.from[axis]) < 2 &&
            Math.min(
              Math.max(a.from[along], a.to[along]),
              Math.max(b.from[along], b.to[along])
            ) -
              Math.max(
                Math.min(a.from[along], a.to[along]),
                Math.min(b.from[along], b.to[along])
              ) >
              1
          )
        })
      )
    )
    expect(together).toEqual([])
    // Fewer bends than with shared lines, because small steps are left out.
    const shared = routes(
      await createObstacleRouter().run(engine.snapshot(), context)
    )
    const bends = drawn.length - items.length
    expect(bends).toBeLessThan(
      shared.reduce((sum, { points }) => sum + points.length - 2, 0)
    )
    // The diagnosis knows that an edge first goes to its place in the node.
    const report = diagnoseLayout({
      expectedProvenance: context.geometry.provenance,
      positions: engine.snapshot().nodes.map(({ id, key, position }) => ({
        id,
        key,
        position: position!
      })),
      geometry: context.geometry,
      routes: {
        provenance: context.geometry.provenance,
        items: items.map((route) => {
          const { sourceKey, targetKey } = edges.get(route.key)!
          return { route, sourceKey, targetKey }
        })
      }
    })
    expect(report.edgeBody).toMatchObject({
      status: 'satisfied',
      violations: 0
    })
    // A second run keeps the routes, and the engine accepts them.
    expect(routes(await router.run(engine.snapshot(), context))).toEqual(items)
    engine.applyLayoutResult(result)
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(items.length)
    engine.destroy()
  })

  it('draws a straight edge between nodes that almost face each other', async () => {
    const engine = engineFor({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 10, y: 200 } },
        { id: 'c', position: { x: 10, y: 400 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    })
    const run = async (portSides?: () => ObstaclePortSides) =>
      routes(
        await createObstacleRouter({
          ends: 'separate',
          ...(portSides ? { portSides } : {})
        }).run(engine.snapshot(), { geometry: engine.getLayoutGeometry()! })
      ).map(({ points }) => points)
    const [ab, bc] = await run()
    expect(ab).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 200 },
      { x: 10, y: 200 }
    ])
    expect(bc).toEqual([
      { x: 10, y: 200 },
      { x: 10, y: 400 }
    ])
    // A side that the application chooses keeps its middle.
    const [fixed] = await run(() => ({ source: 'bottom', target: 'top' }))
    expect(fixed[1].x).toBe(0)
    expect(fixed.at(-2)!.x).toBe(10)
    expect(() => createObstacleRouter({ ends: 'other' as 'shared' })).toThrow(
      'ends must be shared or separate.'
    )
    engine.destroy()
  })

  it('keeps fixed bends exactly and leads other edges beside them', async () => {
    const engine = engineFor(rows(6, 4, 1))
    const context = { geometry: engine.getLayoutGeometry()! }
    const free = routes(
      await createObstacleRouter().run(engine.snapshot(), context)
    )
    const { id, key, points } = free.find(({ points }) => points.length > 3)!
    // Through nodes and with a slanted line, as a person has drawn it.
    const bends = [
      { x: points[0].x + 7, y: points[0].y + 60 },
      { x: points[0].x + 333, y: points[0].y + 60 }
    ]
    let fixed: typeof bends | undefined = bends
    const router = createObstacleRouter({
      ends: 'separate',
      fixedBends: (edge) => (edge === id ? fixed : undefined)
    })
    const run = async () => {
      const items = routes(await router.run(engine.snapshot(), context))
      return items.find((route) => route.key === key)!.points
    }
    const expected = [points[0], ...bends, points.at(-1)]
    expect(await run()).toEqual(expected)
    expect(await run()).toEqual(expected)
    const others = routes(await router.run(engine.snapshot(), context)).filter(
      (route) => route.key !== key
    )
    const y = bends[0].y
    for (const { points: line } of others)
      for (let at = 1; at < line.length; at++)
        if (line[at].y === line[at - 1].y && Math.abs(line[at].y - y) < 1)
          expect(
            Math.min(
              Math.max(line[at].x, line[at - 1].x),
              Math.max(bends[0].x, bends[1].x)
            )
          ).toBeLessThanOrEqual(
            Math.max(
              Math.min(line[at].x, line[at - 1].x),
              Math.min(bends[0].x, bends[1].x)
            )
          )
    // Released, the edge finds a way around the nodes again.
    fixed = undefined
    expect(await run()).not.toEqual(expected)
    fixed = [{ x: NaN, y: 0 }]
    await expect(run()).rejects.toThrow('Fixed bends must be finite points.')
    engine.destroy()
  })

  it('counts each line that it crosses, also where several lie together', async () => {
    // Above the wall, three edges come together. Below it, the way is free.
    const engine = engineFor({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 600, y: 0 } },
        ...[-40, 0, 40].map((y) => ({
          id: `wall${y}`,
          position: { x: 300, y }
        })),
        ...[1, 2, 3].map((at) => ({
          id: `top${at}`,
          position: { x: 300, y: -100 - at * 60 }
        }))
      ],
      edges: [
        { id: 'one', source: 'top1', target: 'wall-40' },
        { id: 'two', source: 'top2', target: 'wall-40' },
        { id: 'three', source: 'top3', target: 'wall-40' },
        { id: 'long', source: 'a', target: 'b' }
      ]
    })
    const result = await createObstacleRouter().run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    assertAvoidance(result, engine)
    const long = routes(result).find(({ key }) => key === 'long')!
    expect(Math.max(...long.points.map(({ y }) => y))).toBeGreaterThan(40)
    expect(Math.min(...long.points.map(({ y }) => y))).toBe(0)
    engine.destroy()
  })

  it('separates a new route from routes that stay after a node moved', async () => {
    const engine = engineFor(rows(8, 5, 1))
    const router = createObstacleRouter()
    const run = async () =>
      router.run(engine.snapshot(), { geometry: engine.getLayoutGeometry()! })
    const before = routes(await run())
    engine.store.updateNodePosition('n12', { x: 900, y: 125 })
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
    const result = await run()
    const status = router.getDiagnostics()!.edges
    for (const { key, status: now } of status)
      if (now === 'reused')
        expect(routes(result).find((route) => route.key === key)).toBe(
          before.find((route) => route.key === key)
        )
    expect(status.some((edge) => edge.status === 'reused')).toBe(true)
    expect(status.some((edge) => edge.status === 'routed')).toBe(true)
    assertAvoidance(result, engine)
    expect(sharedLines(result, engine)).toEqual([])
    engine.destroy()
  })

  it('keeps self-loops and parallel edges near their nodes', async () => {
    const graph = rows(4, 6, 0)
    const engine = engineFor({
      nodes: graph.nodes,
      edges: [
        { id: 'loop', source: 'n17', target: 'n17' },
        { id: 'loop2', source: 'n17', target: 'n17' },
        { id: 'one', source: 'n17', target: 'n21' },
        { id: 'two', source: 'n17', target: 'n21' }
      ]
    })
    const result = await createObstacleRouter().run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    assertAvoidance(result, engine)
    expect(routes(result)).toHaveLength(4)
    const top = graph.nodes.find((node) => node.id === 'n17')!.position!.y
    for (const { points } of routes(result))
      for (const point of points) expect(point.y).toBeGreaterThan(top - 100)
    const shapes = routes(result).map(({ points }) => JSON.stringify(points))
    expect(new Set(shapes).size).toBe(4)
    engine.destroy()
  })

  it('bends a clear path at most twice', async () => {
    const engine = engineFor({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 300, y: 200 } },
        // Their sides offer many places to turn.
        { id: 'c', position: { x: 100, y: 90 } },
        { id: 'd', position: { x: 200, y: 110 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    })
    const result = await createObstacleRouter().run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    assertAvoidance(result, engine)
    expect(routes(result)[0].points.length).toBeLessThanOrEqual(4)
    engine.destroy()
  })

  it('selectively reroutes paths invalidated by a moved obstacle and preserves unrelated routes', async () => {
    const { engine, router, measure } = fixture()
    const first = await router.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    const path = routes(first).find((route) => route.key === 'ab')!.points
    const crossing = path
      .slice(1)
      .map((point, index) => [path[index], point])
      .find(
        ([a, b]) =>
          a.y === b.y && Math.min(a.x, b.x) < 150 && Math.max(a.x, b.x) > 150
      )!
    expect(crossing).toBeDefined()
    engine.store.updateNodePosition('blocker', { x: 150, y: crossing[0].y })
    measure()
    const second = await router.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    assertAvoidance(second, engine)
    expect(
      router.getDiagnostics()?.edges.find((edge) => edge.key === 'cd')?.status
    ).toBe('reused')
    expect(
      router.getDiagnostics()?.edges.find((edge) => edge.key === 'ab')?.status
    ).toBe('routed')
    expect(routes(second).find((route) => route.key === 'cd')).toBe(
      routes(first).find((route) => route.key === 'cd')
    )
    engine.destroy()
  })

  it('reports impossible exits and bounded work as explicit renderer fallbacks', async () => {
    const { engine, measure } = fixture()
    engine.store.updateNodePosition('blocker', { x: 0, y: 0 })
    measure()
    const router = createObstacleRouter()
    const result = await router.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!
    })
    expect(routes(result).some((route) => route.key === 'ab')).toBe(false)
    expect(
      router.getDiagnostics()?.edges.find((edge) => edge.key === 'ab')?.status
    ).toBe('no-path')
    const limited = createObstacleRouter({ maxSegmentChecks: 1 })
    expect(
      routes(
        await limited.run(engine.snapshot(), {
          geometry: engine.getLayoutGeometry()!
        })
      )
    ).toHaveLength(0)
    expect(
      limited
        .getDiagnostics()
        ?.edges.every((edge) => edge.status === 'work-limit')
    ).toBe(true)
    expect(limited.getDiagnostics()?.segmentChecks).toBeLessThanOrEqual(1)
    engine.destroy()
  })

  it('cancels/supersedes atomically, rejects stale geometry and disposes', async () => {
    const { engine, router } = fixture()
    const context = { geometry: engine.getLayoutGeometry()! }
    const pending = router.run(engine.snapshot(), context)
    router.cancel()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(router.getDiagnostics()).toBeNull()
    const first = router.run(engine.snapshot(), context)
    const second = router.run(engine.snapshot(), context)
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    await second
    engine.store.updateNodePosition('a', { x: -50, y: 0 })
    await expect(router.run(engine.snapshot(), context)).rejects.toThrow(
      'version'
    )
    router.dispose()
    await expect(router.run(engine.snapshot(), context)).rejects.toThrow(
      'disposed'
    )
    engine.destroy()
  })

  it('enforces grid/visit limits and AbortSignal without mutating last completed diagnostics', async () => {
    const { engine } = fixture()
    const context = { geometry: engine.getLayoutGeometry()! }
    for (const options of [{ maxGridPoints: 1 }, { maxVisited: 1 }]) {
      const limited = createObstacleRouter(options)
      await limited.run(engine.snapshot(), context)
      expect(
        limited
          .getDiagnostics()
          ?.edges.some((edge) => edge.status === 'work-limit')
      ).toBe(true)
    }
    const router = createObstacleRouter()
    await router.run(engine.snapshot(), context)
    const completed = router.getDiagnostics()
    const controller = new AbortController()
    const pending = router.run(engine.snapshot(), {
      ...context,
      signal: controller.signal
    })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(router.getDiagnostics()).toBe(completed)
    expect(() => createObstacleRouter({ maxVisited: 0 })).toThrow()
    expect(() => createObstacleRouter({ clearance: NaN })).toThrow()
    engine.destroy()
  })

  it.each([120, 240])(
    'invalidates routes on a label-only edit before remeasuring a %i-high blocker',
    async (height) => {
      const { engine, measure } = fixture()
      const options = { output: { edgeRoutes: 'required' as const } }
      await engine.runLayout(options)
      const before = engine.getLayoutArtifacts().edgeRoutes
      expect(before).toHaveLength(2)
      const previous = engine.runLayout(options)
      engine.store.applyBatch([
        { type: 'update-node-label', id: 'blocker', label: 'Expanded' }
      ])
      expect(engine.getLayoutGeometry()).toBeNull()
      expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
      await expect(previous).rejects.toThrow('graph change')
      expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()

      measure(height)
      const next = await engine.runLayout(options)
      if (!next) throw new Error('Expected the configured obstacle router.')
      assertAvoidance(next.result, engine)
      const after = engine.getLayoutArtifacts().edgeRoutes
      expect(after).toHaveLength(2)
      const oldPath = before!.find((route) => route.key === 'ab')!.points
      const newPath = after!.find((route) => route.key === 'ab')!.points
      if (height === 120) expect(newPath).toEqual(oldPath)
      else expect(newPath).not.toEqual(oldPath)
      engine.destroy()
    }
  )

  it('integrates route artifacts and rejects an in-flight source mutation', async () => {
    const { engine, measure } = fixture()
    await engine.runLayout({ output: { edgeRoutes: 'required' } })
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(2)
    const pending = engine.runLayout({ output: { edgeRoutes: 'required' } })
    engine.store.updateNodePosition('a', { x: -50, y: 0 })
    await expect(pending).rejects.toThrow('graph change')
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    measure()
    await engine.runLayout({ output: { edgeRoutes: 'required' } })
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(2)
    engine.destroy()
  })

  it('fills in the router defaults and rejects invalid limits', () => {
    const resolved: ResolvedObstacleRouterOptions =
      resolveObstacleRouterOptions({ clearance: 4 })
    expect(resolved).toEqual({
      clearance: 4,
      laneSpacing: 12,
      maxGridPoints: 40000,
      maxVisited: 100000,
      maxSegmentChecks: 2000000
    })
    expect(() => resolveObstacleRouterOptions({ laneSpacing: -1 })).toThrow(
      RangeError
    )
    expect(() => resolveObstacleRouterOptions({ maxVisited: 0 })).toThrow(
      RangeError
    )
  })
})
