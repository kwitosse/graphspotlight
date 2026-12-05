import { expect, test, vi } from 'vitest'
import {
  createElkLayout,
  ElkLayoutUnsupportedError
} from '@graphspotlight/layout-elk'
import type { ObstaclePortSide } from '@graphspotlight/layouts'
import {
  createPipelinePortEngine,
  qualifyPipelinePorts,
  type PipelineDirection,
  type PipelinePortReport
} from '../apps/storybook/src/recipes/pipeline-port-fixture'

function side(
  center: { x: number; y: number },
  next: { x: number; y: number }
): ObstaclePortSide {
  if (next.x === center.x) return next.y < center.y ? 'top' : 'bottom'
  return next.x < center.x ? 'left' : 'right'
}

function assertPorts(
  engine: ReturnType<typeof createPipelinePortEngine>,
  report: PipelinePortReport
) {
  const assignment = report.attempts.at(-1)!.ports
  const routes = engine.getLayoutArtifacts().edgeRoutes!
  const snapshot = engine.snapshot()
  const centers = new Map(
    snapshot.nodes.map(({ key, position }) => [key, position])
  )
  const cabinet = centers.get('cabinet')!
  // The 60 × 60 cabinet has four units of measured padding and six of clearance.
  const half = 40
  expect(routes).toHaveLength(3)
  for (const { id, key, points } of routes) {
    const edge = snapshot.edges.find((edge) => edge.key === key)!
    const ports = assignment[String(id)]
    expect(points[0]).toEqual(centers.get(edge.sourceKey))
    expect(points.at(-1)).toEqual(centers.get(edge.targetKey))
    expect(side(points[0], points[1]), String(id)).toBe(ports.source)
    expect(side(points.at(-1)!, points.at(-2)!), String(id)).toBe(ports.target)
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1],
        b = points[index]
      expect(a.x === b.x || a.y === b.y, String(id)).toBe(true)
      const intersectsCabinet =
        a.x === b.x
          ? Math.abs(a.x - cabinet.x) < half &&
            Math.min(a.y, b.y) < cabinet.y + half &&
            Math.max(a.y, b.y) > cabinet.y - half
          : Math.abs(a.y - cabinet.y) < half &&
            Math.min(a.x, b.x) < cabinet.x + half &&
            Math.max(a.x, b.x) > cabinet.x - half
      expect(intersectsCabinet, String(id)).toBe(false)
    }
  }
  expect(routes.find(({ id }) => id === 'retry')!.points).not.toEqual(
    routes.find(({ id }) => id === 'payload')!.points
  )
}

test('passes new orientation and edge identities through real placement, routing and engine publication', async () => {
  const engine = createPipelinePortEngine()
  try {
    const initialIds = engine.snapshot().edges.map(({ id }) => id)
    for (const direction of ['LR', 'TB'] as const) {
      const report = await qualifyPipelinePorts(engine, direction, 'fixed')
      expect(report.status).toBe('applied')
      expect(report.attempts).toHaveLength(1)
      assertPorts(engine, report)
      const [intake, review, archive] = engine
        .snapshot()
        .nodes.map(({ position }) => position!)
      const axis = direction === 'LR' ? 'x' : 'y'
      expect(intake[axis]).toBeLessThan(review[axis])
      expect(review[axis]).toBeLessThan(archive[axis])
      expect(engine.snapshot().edges.map(({ id }) => id)).toEqual(initialIds)
      expect(engine.getLayoutArtifacts().provenance?.graphVersion).toBe(
        engine.snapshot().version
      )
    }
  } finally {
    engine.destroy()
  }
})

test.each<PipelineDirection>(['LR', 'TB'])(
  'tries only the permitted alternate in %s and preserves the last valid routes on refusal',
  async (direction) => {
    const engine = createPipelinePortEngine()
    try {
      const report = await qualifyPipelinePorts(
        engine,
        direction,
        'allow-alternative'
      )
      expect(report.status).toBe('applied')
      expect(report.attempts).toHaveLength(2)
      expect(
        report.attempts[0].edges.find(({ id }) => id === 'retry')?.status
      ).toBe('no-path')
      expect(report.attempts[1].ports.retry.source).toBe(
        direction === 'LR' ? 'top' : 'left'
      )
      assertPorts(engine, report)
      const before = engine.snapshot()
      const artifacts = engine.getLayoutArtifacts()
      const camera = engine.getViewport()
      const refused = await qualifyPipelinePorts(engine, direction, 'blocked')
      expect(refused.status).toBe('no-path')
      expect(refused.attempts).toHaveLength(1)
      expect(refused.attempts[0].edges).toContainEqual(
        expect.objectContaining({ id: 'retry', status: 'no-path' })
      )
      expect(engine.snapshot()).toEqual(before)
      expect(engine.getLayoutArtifacts()).toEqual(artifacts)
      expect(engine.getViewport()).toEqual(camera)
    } finally {
      engine.destroy()
    }
  }
)

test('ELK rejects port constraints on this very fixture before calling its worker/engine', async () => {
  const engine = createPipelinePortEngine()
  try {
    const layout = vi.fn()
    const elk = createElkLayout({
      elk: { layout },
      ports: true
    })
    await expect(elk.run(engine.snapshot())).rejects.toBeInstanceOf(
      ElkLayoutUnsupportedError
    )
    expect(layout).not.toHaveBeenCalled()
  } finally {
    engine.destroy()
  }
})

test('replacing measured geometry invalidates active routes before any new routing attempt', async () => {
  const engine = createPipelinePortEngine()
  try {
    await qualifyPipelinePorts(engine, 'LR', 'fixed')
    const before = engine.snapshot()
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(3)
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 4 }))
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    expect(engine.snapshot()).toEqual(before)
  } finally {
    engine.destroy()
  }
})
