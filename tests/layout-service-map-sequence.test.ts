import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import {
  BLOCKED_ROUTE,
  GATEWAY_LABEL,
  REUSED_ROUTE,
  SERVICE_MAP_MODES,
  SERVICE_MAP_PINS,
  SERVICE_MAP_PROFILE,
  routeHitsBox,
  runServiceMapSequence,
  serviceMapGraph,
  type ServiceMapEvidence,
  type ServiceMapOptions,
  type StepEvidence
} from './fixtures/service-map-sequence.js'

// LAY-15 (#103): acceptance is versioned in the shared fixture before any
// measurement. Pins and camera have exact-zero drift in every mode.
async function run(options: ServiceMapOptions) {
  const engine = createGraphEngine({
    graph: serviceMapGraph(),
    viewport: createViewport({
      width: 800,
      height: 600,
      zoom: 0.9,
      center: { x: 100, y: 150 }
    })
  })
  try {
    return await runServiceMapSequence(engine, options)
  } finally {
    engine.destroy()
  }
}
const step = (evidence: ServiceMapEvidence, name: string): StepEvidence =>
  evidence.steps.find((item) => item.step === name)!
const route = (item: StepEvidence, key: string) =>
  item.routes.find((candidate) => candidate.key === key)
const withoutTimings = (evidence: ServiceMapEvidence) =>
  evidence.steps.map((item) => ({ ...item, timings: null }))

describe('LAY-15 service-map sequence', () => {
  for (const mode of SERVICE_MAP_MODES)
    it(`keeps pins, camera and the merged component stable in ${mode} mode`, async () => {
      const evidence = await run({ mode })
      expect(evidence.profile).toBe(SERVICE_MAP_PROFILE)
      expect(evidence.steps.map((item) => item.step)).toEqual([
        'initial',
        'service-loaded',
        'card-grown',
        'group-closed',
        'group-opened',
        'service-filtered',
        'filter-cleared'
      ])
      // Loading the service merges two components into one.
      expect(evidence.componentsBefore).toBe(2)
      expect(evidence.componentsAfter).toBe(1)
      expect(['applied', 'no-op']).toContain(evidence.placement.status)
      for (const pin of SERVICE_MAP_PINS)
        expect(evidence.placement.movedNodeIds).not.toContain(pin)

      const initial = step(evidence, 'initial')
      for (const item of evidence.steps) {
        expect(item.pins, item.step).toEqual(initial.pins)
        expect(item.camera, item.step).toEqual(initial.camera)
        // Nothing is silently omitted: any fallback would be listed here.
        expect(item.fallbackEdgeKeys, item.step).toEqual([])
        expect(item.fallbackLabelIds, item.step).toEqual([])
      }
      // The new node is part of the success result, not silently missing.
      for (const item of evidence.steps.slice(1)) {
        expect(item.service, item.step).toEqual({
          x: expect.any(Number),
          y: expect.any(Number)
        })
        expect(Number.isFinite(item.service!.x)).toBe(true)
      }
      expect(step(evidence, 'service-loaded').visibleNodeIds).toContain(
        'service'
      )
      expect(step(evidence, 'service-filtered').visibleNodeIds).not.toContain(
        'service'
      )
      expect(step(evidence, 'filter-cleared').visibleNodeIds).toContain(
        'service'
      )
    })

  for (const mode of SERVICE_MAP_MODES)
    it(`reroutes only the blocked nonincident route when the card grows in ${mode} mode`, async () => {
      const evidence = await run({ mode })
      const loaded = step(evidence, 'service-loaded')
      const grown = step(evidence, 'card-grown')
      const card = { center: grown.service!, size: evidence.cardSize }
      const blockedBefore = route(loaded, BLOCKED_ROUTE)!
      const blockedAfter = route(grown, BLOCKED_ROUTE)!

      // Before growth the straight route is still valid and reused.
      expect(blockedBefore.status).toBe('reused')
      expect(blockedBefore.points).toEqual([
        initialPoint('gateway'),
        initialPoint('db')
      ])
      expect(routeHitsBox(blockedBefore.points, card.center, card.size)).toBe(
        true
      )
      // Growth reroutes it around the authoritative card.
      expect(blockedAfter.status).toBe('routed')
      expect(blockedAfter.points).not.toEqual(blockedBefore.points)
      expect(routeHitsBox(blockedAfter.points, card.center, card.size)).toBe(
        false
      )
      expect(blockedAfter.points[0]).toEqual(initialPoint('gateway'))
      expect(blockedAfter.points.at(-1)).toEqual(initialPoint('db'))
      // The outside route is reused verbatim and says so.
      expect(route(grown, REUSED_ROUTE)).toEqual(route(loaded, REUSED_ROUTE))
      expect(route(grown, REUSED_ROUTE)!.status).toBe('reused')
      // The gateway label is either reused unchanged or moved off the card.
      if (grown.reusedLabelIds.includes(GATEWAY_LABEL))
        expect(grown.labelCenter).toEqual(loaded.labelCenter)
      else
        expect(
          routeHitsBox([grown.labelCenter!, grown.labelCenter!], card.center, {
            width: card.size.width + 64,
            height: card.size.height + 14
          })
        ).toBe(false)

      // Group close hides the backend route; the detour is reused unchanged.
      const closed = step(evidence, 'group-closed')
      expect(route(closed, REUSED_ROUTE)).toBeUndefined()
      expect(route(closed, BLOCKED_ROUTE)).toEqual({
        ...blockedAfter,
        status: 'reused'
      })
      const opened = step(evidence, 'group-opened')
      expect(route(opened, REUSED_ROUTE)!.points).toEqual(
        route(loaded, REUSED_ROUTE)!.points
      )
      expect(route(opened, BLOCKED_ROUTE)!.points).toEqual(blockedAfter.points)
      expect(opened.reusedLabelIds).toContain(GATEWAY_LABEL)

      // Filtering the card keeps a still-valid detour; clearing keeps it valid.
      for (const name of ['service-filtered', 'filter-cleared']) {
        const item = step(evidence, name)
        expect(route(item, BLOCKED_ROUTE), name).toEqual({
          ...blockedAfter,
          status: 'reused'
        })
        expect(route(item, REUSED_ROUTE)!.status, name).toBe('reused')
      }
      expect(route(step(evidence, 'service-filtered'), 'ops-service')).toBe(
        undefined
      )
      expect(
        route(step(evidence, 'filter-cleared'), 'ops-service')!.status
      ).toBe('routed')
    })

  it('records identical raw evidence for repeated runs of the same mode', async () => {
    for (const mode of SERVICE_MAP_MODES)
      expect(withoutTimings(await run({ mode }))).toEqual(
        withoutTimings(await run({ mode }))
      )
  })

  it('keeps the same start positions and only differs where the mode allows movement', async () => {
    const results = await Promise.all(
      SERVICE_MAP_MODES.map((mode) => run({ mode }))
    )
    const initial = results.map((evidence) => withoutTimings(evidence)[0])
    expect(initial[1]).toEqual(initial[0])
    expect(initial[2]).toEqual(initial[0])
    const [full, local, newOnly] = results
    // The offered service position is verified clear, so the bounded modes
    // keep it. The full refinement may move every unpinned node.
    expect(step(newOnly, 'service-loaded').service).toEqual({ x: 210, y: 130 })
    expect(step(local, 'service-loaded').service).toEqual({ x: 210, y: 130 })
    expect(newOnly.placement).toMatchObject({ status: 'no-op' })
    expect(local.placement).toMatchObject({ status: 'no-op' })
    expect(full.placement.status).toBe('applied')
    expect(full.placement.movedNodeIds).toEqual(
      expect.arrayContaining(['service'])
    )
  })

  it('reports an exhausted routing budget as residual status instead of success', async () => {
    const evidence = await run({ mode: 'new-only', maxSegmentChecks: 1 })
    const grown = step(evidence, 'card-grown')
    expect(grown.fallbackEdgeKeys).toContain(BLOCKED_ROUTE)
    expect(route(grown, BLOCKED_ROUTE)).toBeUndefined()
    const initial = step(evidence, 'initial')
    for (const item of evidence.steps) {
      expect(item.pins).toEqual(initial.pins)
      expect(item.camera).toEqual(initial.camera)
    }
  })
})

function initialPoint(id: string) {
  return serviceMapGraph().nodes.find((node) => node.id === id)!.position
}
