import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createObstacleRouter,
  resolveObstacleRouterOptions,
  type ObstaclePortSides,
  type LayoutResult,
  type ResolvedObstacleRouterOptions
} from '@graphspotlight/layouts'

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
