import { createGraphEngine, groupViewNodeId } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import { describe, expect, it } from 'vitest'
import {
  applyGroupScene,
  graph,
  groupScene
} from '../examples/vanilla/group-layout-regions/src/scene.js'

const rejectedRegions = [
  [
    'identical siblings',
    'edge',
    { minX: -565, maxX: -205, minY: -230, maxY: 230 },
    'Sibling regions overlap'
  ],
  [
    'overlapping siblings',
    'edge',
    { minX: -240, maxX: 120, minY: -230, maxY: 230 },
    'Sibling regions overlap'
  ],
  [
    'child outside parent',
    'routing-relays',
    { minX: -527, maxX: -204, minY: 0, maxY: 190 },
    'extends outside its parent'
  ]
] as const
const viewportSize = createViewport({ width: 1280, height: 570 })
const rejectedGroupings = [
  ['source edge identity collision', /synthetic group id collides/i],
  ['invalid member ID', /invalid group member id/i],
  ['unknown member ID', /unknown group member/i]
] as const

describe('example region placement through the Engine layout entry point', () => {
  for (const mode of ['force', 'hierarchical'] as const) {
    it.each(rejectedGroupings)(
      `keeps live ${mode} state and publishes no source changes for %s`,
      async (reason, message) => {
        const engine = createGraphEngine({
          graph:
            reason === 'source edge identity collision'
              ? {
                  ...graph,
                  edges: graph.edges?.map((edge, index) =>
                    index === 0
                      ? { ...edge, id: groupViewNodeId('routing-relays') }
                      : edge
                  )
                }
              : graph,
          viewport: viewportSize
        })
        try {
          await applyGroupScene(engine, mode, groupScene(false), true)
          engine.setInteractionState({
            selectedNodeIds: ['edge-3'],
            focusedNodeId: 'edge-3'
          })
          const source = engine.snapshot()
          const view = engine.viewSnapshot()
          const config = engine.getViewConfiguration()
          const viewport = engine.getViewport()
          const interaction = engine.getInteractionState()
          const ownership = engine.getPositionRevision()
          const events: string[] = []
          const unobserve = engine.onAny(({ type }) => events.push(type))
          const candidate = groupScene(true)
          if (reason !== 'source edge identity collision') {
            candidate.groups = candidate.groups.map((group) =>
              group.id === 'routing-relays'
                ? {
                    ...group,
                    nodeIds: [
                      ...(group.nodeIds ?? []),
                      reason === 'invalid member ID' ? Number.NaN : 'missing'
                    ]
                  }
                : group
            )
          }
          try {
            const failure = await applyGroupScene(
              engine,
              mode,
              candidate,
              true
            ).then(
              () => undefined,
              (error: unknown) => error
            )
            expect(engine.snapshot()).toStrictEqual(source)
            source.nodes.forEach((node) =>
              expect(engine.store.getNode(node.id)).toBe(node)
            )
            expect(engine.viewSnapshot()).toBe(view)
            expect(engine.getViewConfiguration()).toStrictEqual(config)
            expect(engine.getViewport()).toBe(viewport)
            expect(engine.getInteractionState()).toBe(interaction)
            expect(engine.getPositionRevision()).toBe(ownership)
            expect(events).toEqual([])
            expect(failure).toBeInstanceOf(Error)
            expect((failure as Error).message).toMatch(message)
          } finally {
            unobserve()
          }
          expect(
            await applyGroupScene(engine, mode, groupScene(false), true)
          ).toMatchObject({
            layoutName: mode + '-in-group-regions',
            appliedNodeCount: 12
          })
        } finally {
          engine.destroy()
        }
      }
    )
    it(`keeps the committed chart when an oversized body is rejected by ${mode}`, async () => {
      const engine = createGraphEngine({ graph, viewport: viewportSize })
      try {
        await applyGroupScene(engine, mode, groupScene(false), true)
        engine.store.updateNodeAttributes('storage-4', {
          'graphora:nodeSize': { width: 1000, height: 40 }
        })
        const source = engine.snapshot()
        const view = engine.viewSnapshot()
        const config = engine.getViewConfiguration()
        const viewport = engine.getViewport()
        await expect(
          applyGroupScene(engine, mode, groupScene(true), true)
        ).rejects.toThrow('The layout exceeds the region for Storage.')
        expect(engine.snapshot()).toStrictEqual(source)
        expect(engine.viewSnapshot()).toBe(view)
        expect(engine.getViewConfiguration()).toStrictEqual(config)
        expect(engine.getViewport()).toBe(viewport)
      } finally {
        engine.destroy()
      }
    })

    it.each(rejectedRegions)(
      `rejects %s before changing the committed ${mode} source or view`,
      async (_name, groupId, bounds, message) => {
        const engine = createGraphEngine({ graph, viewport: viewportSize })
        try {
          await applyGroupScene(engine, mode, groupScene(false), true)
          const source = engine.snapshot()
          const view = engine.viewSnapshot()
          const config = engine.getViewConfiguration()
          const viewport = engine.getViewport()
          const ownership = engine.getPositionRevision()
          const candidate = groupScene(true)
          candidate.regions = candidate.regions.map((region) =>
            region.groupId === groupId ? { groupId, bounds } : region
          )
          await expect(
            applyGroupScene(engine, mode, candidate, true)
          ).rejects.toThrow(message)
          expect(engine.snapshot()).toStrictEqual(source)
          expect(engine.viewSnapshot()).toBe(view)
          expect(engine.getViewConfiguration()).toStrictEqual(config)
          expect(engine.getViewport()).toBe(viewport)
          expect(engine.getPositionRevision()).toBe(ownership)
        } finally {
          engine.destroy()
        }
      }
    )
  }
})
