import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createForceSimulation,
  createIncrementalLayout,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'

describe('measure and reconfigure layout sessions', () => {
  it('separates measured bodies while keeping an application pin fixed', async () => {
    const graph = createGraphStore({
      nodes: [
        { id: 'entry', position: { x: 0, y: 0 } },
        { id: 'relay', position: { x: 0, y: 0 } }
      ]
    }).snapshot()
    const fixedNodes = [{ id: 'entry', key: 'entry', position: { x: 0, y: 0 } }]
    const geometry: LayoutGeometrySnapshot = {
      units: 'world',
      provenance: {
        graphVersion: graph.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: graph.nodes.map(({ id, key }) => ({
        id,
        key,
        size: { width: 100, height: 20 },
        padding: { top: 2, right: 2, bottom: 2, left: 2 }
      })),
      labels: []
    }
    const source = createForceSimulation({
      measuredCollision: true,
      chargeStrength: 0,
      centerStrength: 0,
      accessors: { nodeCollisionRadius: () => 0 }
    })
    const session = await source.createSession(graph, { geometry, fixedNodes })
    try {
      const { positions } = await session.step({
        sequence: 1,
        ticks: 40,
        pins: fixedNodes,
        positionUpdates: []
      })
      expect(positions.find(({ id }) => id === 'entry')?.position).toEqual({
        x: 0,
        y: 0
      })
      const moved = positions.find(({ id }) => id === 'relay')?.position
      expect(Math.hypot(moved?.x ?? 0, moved?.y ?? 0)).toBeGreaterThan(90)
    } finally {
      session.dispose()
    }
  })

  it('applies changed incremental options after superseding the old run', async () => {
    const graph = createGraphStore({ nodes: [{ id: 'service' }] }).snapshot()
    const layout = createIncrementalLayout({ iterations: 40 })
    try {
      const old = layout.run(graph)
      const cancelled = expect(old).rejects.toThrow(/superseded/)
      layout.setOptions({ iterations: 8 })
      expect((await layout.run(graph)).positions).toHaveLength(1)
      await cancelled
    } finally {
      layout.dispose()
    }
  })
})
