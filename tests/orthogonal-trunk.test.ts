import { describe, expect, it } from 'vitest'
import {
  createTrunkEngine,
  routeTrunkFixture
} from '../apps/storybook/src/recipes/orthogonal-trunk'

async function inspect(blocked: boolean, share: boolean) {
  const engine = createTrunkEngine(blocked)
  try {
    const original = engine.snapshot()
    const report = await routeTrunkFixture(engine, share)
    const result = engine.snapshot()
    expect(result.version).toBe(original.version)
    expect(result.nodes).toEqual(original.nodes)
    expect(result.edges).toEqual(original.edges)
    const routes = engine.getLayoutArtifacts().edgeRoutes!
    expect(routes).toHaveLength(4)
    return { report, routes }
  } finally {
    engine.destroy()
  }
}

describe('orthogonal trunk fixture', () => {
  it('joins only the two original forward routes above the obstacle', async () => {
    const ordinary = await inspect(false, false)
    const shared = await inspect(false, true)
    expect(shared.report).toMatchObject({
      outcome: 'shared',
      sharedLength: 194,
      trunkChecks: 48,
      baselineCrossings: 0,
      shownCrossings: 4
    })
    expect(shared.report.routerSegmentChecks).toBe(
      ordinary.report.routerSegmentChecks
    )
    expect(shared.report.routerVisited).toBe(ordinary.report.routerVisited)
    expect(ordinary.report.shownCrossings).toBe(0)
    expect(shared.report.originalEdges.slice().sort()).toEqual([
      'copy',
      'payload',
      'receipt',
      'retry'
    ])
    for (const id of ['payload', 'copy']) {
      const route = shared.routes.find((edge) => edge.id === id)!
      const start = route.points.findIndex(({ x, y }) => x === -90 && y === -80)
      expect(start).toBeGreaterThan(0)
      expect(route.points[start + 1]).toEqual({ x: 104, y: -80 })
      expect(route.points[1].y).toBe(route.points[0].y)
      expect(route.points.at(-2)?.y).toBe(route.points.at(-1)?.y)
      expect(route.points[1].x).toBeGreaterThan(route.points[0].x)
      expect(route.points.at(-2)?.x).toBeLessThan(route.points.at(-1)!.x)
    }
  })

  it('preserves the stock parallel and reciprocal paths, directions and bottom port sides', async () => {
    const ordinary = await inspect(false, false)
    const shared = await inspect(false, true)
    for (const id of ['retry', 'receipt']) {
      const route = shared.routes.find((edge) => edge.id === id)!
      expect(route).toEqual(ordinary.routes.find((edge) => edge.id === id))
      const { points } = route
      expect(points[1].x).toBe(points[0].x)
      expect(points[1].y).toBeGreaterThan(points[0].y)
      expect(points.at(-2)?.x).toBe(points.at(-1)?.x)
      expect(points.at(-2)?.y).toBeGreaterThan(points.at(-1)!.y)
      expect(points[0].x < points.at(-1)!.x).toBe(id === 'retry')
    }
  })

  it('rejects the entire trunk before publishing either replacement when the gate blocks it', async () => {
    const ordinary = await inspect(true, false)
    const blocked = await inspect(true, true)
    expect(blocked.report).toMatchObject({
      outcome: 'blocked',
      blocker: 'gate',
      sharedLength: 0,
      baselineCrossings: ordinary.report.shownCrossings,
      shownCrossings: ordinary.report.shownCrossings
    })
    expect(blocked.routes).toEqual(ordinary.routes)
    expect(blocked.report.trunkChecks).toBeGreaterThan(0)
  })
})
