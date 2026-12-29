import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport, type RenderSnapshot } from '@graphspotlight/renderer'
import {
  EdgeFlowRuntime,
  type EdgeFlowOptions
} from '../packages/renderer/src/edge-flow.js'
import { resolveEdgeCrossings } from '../packages/renderer/src/edge-crossings.js'
import { createSpatialScene } from '../packages/renderer/src/spatial-scene.js'

function environment() {
  const visibility = new Set<() => void>(),
    changes = new Set<() => void>()
  const media = {
    matches: false,
    addEventListener: (_: string, listener: () => void) =>
      changes.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      changes.delete(listener)
  }
  const document = {
    hidden: false,
    defaultView: { matchMedia: () => media },
    addEventListener: (_: string, listener: () => void) =>
      visibility.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      visibility.delete(listener)
  }
  return {
    document: document as unknown as Document,
    raw: document,
    media,
    visibility,
    changes,
    hidden(value: boolean) {
      document.hidden = value
      for (const listener of visibility) listener()
    },
    reduced(value: boolean) {
      media.matches = value
      for (const listener of changes) listener()
    }
  }
}
function harness() {
  let snapshot!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -150, y: 0 } },
        { id: 'b', position: { x: 150, y: 0 } },
        { id: 'c', position: { x: 0, y: -150 } },
        { id: 'd', position: { x: 0, y: 150 } }
      ],
      edges: [
        { id: 1, source: 'a', target: 'b', directed: true },
        { id: '', source: 'c', target: 'd', directed: true }
      ]
    },
    viewport: createViewport({ width: 400, height: 400 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        snapshot = value
      }
    }
  })
  engine.render()
  const context = () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  })
  const make = (options: Partial<EdgeFlowOptions> = {}) => {
    const invalidate = vi.fn(),
      env = environment(),
      runtime = new EdgeFlowRuntime(
        {
          enabled: true,
          activeEdgeIds: [1],
          sourceContext: context,
          ...options
        },
        invalidate
      )
    runtime.mount(env.document)
    return { runtime, env, invalidate }
  }
  return { engine, snapshot: () => snapshot, context, make }
}
describe('bounded directed flow presentation', () => {
  it('excludes real semantic aggregates even when their original members are registered active', () => {
    const { engine, snapshot, make } = harness()
    engine.store.addEdge({
      id: 'parallel',
      source: 'a',
      target: 'b',
      directed: true
    })
    expect(
      engine.setViewEdgeAggregation({ id: 'count', key: () => [] }).ok
    ).toBe(true)
    engine.render()
    expect(
      engine
        .viewSnapshot()
        .provenance.edges.some(
          (p) => p.kind === 'aggregate' && p.aggregation !== undefined
        )
    ).toBe(true)
    const { runtime } = make({ activeEdgeIds: [1, 'parallel'] })
    const frame = snapshot()
    expect(
      runtime.resolve(frame, createSpatialScene(frame), undefined)
        .eligibleEdgeIds
    ).toEqual([])
    runtime.unmount()
    engine.destroy()
  })
  it('cleans an environment registration that throws after installation and stops the generation', () => {
    const { engine, context } = harness(),
      env = environment(),
      failure = new Error('registration failed')
    const add = env.raw.addEventListener
    let installedBeforeFailure = false
    env.raw.addEventListener = (type, listener) => {
      add(type, listener)
      installedBeforeFailure = env.visibility.has(listener)
      throw failure
    }
    const runtime = new EdgeFlowRuntime(
      { enabled: true, activeEdgeIds: [1], sourceContext: context },
      () => {}
    )
    expect(() => runtime.mount(env.document)).toThrow(failure)
    expect(installedBeforeFailure).toBe(true)
    expect(env.visibility.size + env.changes.size).toBe(0)
    expect(runtime.capture().pauseReason).toBe('failed')
    expect(runtime.frame.needsFrame()).toBe(false)
    runtime.unmount()
    engine.destroy()
  })
  it('makes a failed-to-remove old environment scope inert after unmount/remount', () => {
    const { engine, make } = harness(),
      { runtime, env, invalidate } = make()
    const removeDocument = env.raw.removeEventListener,
      removeMedia = env.media.removeEventListener
    env.raw.removeEventListener = () => {
      throw new Error('document cleanup failed')
    }
    env.media.removeEventListener = () => {
      throw new Error('media cleanup failed')
    }
    expect(() => runtime.unmount()).toThrow('environment cleanup failed')
    expect(env.visibility.size).toBe(1)
    env.hidden(true)
    expect(invalidate).not.toHaveBeenCalled()
    runtime.mount(env.document)
    env.hidden(false)
    expect(invalidate).toHaveBeenCalledTimes(1)
    env.raw.removeEventListener = removeDocument
    env.media.removeEventListener = removeMedia
    runtime.unmount()
    env.visibility.clear()
    env.changes.clear()
    engine.destroy()
  })
  it('does not retry a failed owner callback during ordinary paints, and valid reconfiguration recovers', () => {
    const { engine, snapshot, context, make } = harness(),
      sourceContext = vi.fn(context),
      { runtime } = make({ sourceContext })
    const scene = createSpatialScene(snapshot())
    runtime.resolve(snapshot(), scene, undefined, runtime.capture(), true)
    expect(sourceContext).toHaveBeenCalledTimes(1)
    const failure = new Error('owner callback failed')
    sourceContext.mockImplementationOnce(() => {
      throw failure
    })
    runtime.configure({ enabled: true, activeEdgeIds: [1], sourceContext })
    expect(() =>
      runtime.resolve(snapshot(), scene, undefined, runtime.capture(), true)
    ).toThrow(failure)
    runtime.frame.onError(failure)
    const failed = runtime.resolve(
      snapshot(),
      scene,
      undefined,
      runtime.capture(),
      true
    )
    expect(failed.status).toBe('failed')
    expect(sourceContext).toHaveBeenCalledTimes(2)
    expect(runtime.frame.needsFrame()).toBe(false)
    runtime.configure({ enabled: true, activeEdgeIds: [1], sourceContext })
    const resumed = runtime.resolve(
      snapshot(),
      scene,
      undefined,
      runtime.capture(),
      true
    )
    expect(sourceContext).toHaveBeenCalledTimes(3)
    expect(resumed.dots.length).toBeGreaterThan(0)
    expect(runtime.frame.needsFrame()).toBe(true)
    runtime.unmount()
    engine.destroy()
  })
  it('requires a visibly painted direction marker and never emits invalid dot opacity', () => {
    const { engine, snapshot, make } = harness(),
      { runtime } = make()
    for (const stroke of ['transparent', '#ffffff00', 'rgba(10, 20, 30, 0)']) {
      const frame = {
        ...snapshot(),
        edges: snapshot().edges.map((edge) => ({
          ...edge,
          style: { ...edge.style, stroke }
        }))
      }
      const report = runtime.resolve(
        frame,
        createSpatialScene(frame),
        undefined,
        runtime.capture(),
        true
      )
      expect(report.omissions).toHaveProperty('static-direction-unavailable')
      expect(report.dots).toHaveLength(0)
      expect(runtime.frame.needsFrame()).toBe(false)
    }
    const invalid = {
      ...snapshot(),
      edges: snapshot().edges.map((edge) => ({
        ...edge,
        style: { ...edge.style, opacity: NaN }
      }))
    }
    const report = runtime.resolve(
      invalid,
      createSpatialScene(invalid),
      undefined
    )
    expect(report.omissions).toHaveProperty('invalid-opacity')
    expect(report.dots).toHaveLength(0)
    runtime.unmount()
    engine.destroy()
  })
  it('keeps the same plan across phase-only frames and never publishes detached export state', () => {
    const { engine, snapshot, context, make } = harness(),
      sourceContext = vi.fn(context)
    const { runtime } = make({ sourceContext })
    const frame = snapshot(),
      scene = createSpatialScene(frame)
    runtime.advance({ timeMs: 0 })
    const first = runtime.resolve(
      frame,
      scene,
      undefined,
      runtime.capture(),
      true
    )
    const plan = (runtime as unknown as { cache: { plan: unknown } }).cache.plan
    runtime.advance({ timeMs: 100 })
    const second = runtime.resolve(
      frame,
      scene,
      undefined,
      runtime.capture(),
      true
    )
    expect(second.phase).toBeCloseTo(4.8)
    expect(second.dots[0].x).toBeGreaterThan(first.dots[0].x)
    expect(
      (runtime as unknown as { cache: { plan: unknown } }).cache.plan
    ).toBe(plan)
    expect(sourceContext).toHaveBeenCalledTimes(1)
    const selected = { ...frame, edges: [] }
    const exported = runtime.resolve(
      selected,
      createSpatialScene(selected),
      undefined,
      runtime.capture(),
      false
    )
    expect(exported.dots).toHaveLength(0)
    expect(runtime.getReport()).toBe(second)
    expect(
      (runtime as unknown as { cache: { plan: unknown } }).cache.plan
    ).toBe(plan)
    expect(engine.snapshot().version).toBe(frame.sourceVersion)
    runtime.unmount()
    engine.destroy()
  })
  it('normalizes core IDs, supports empty owners and rejects duplicate aliases atomically', () => {
    const { engine, snapshot, make } = harness(),
      { runtime } = make({ activeEdgeIds: ['1', ''] })
    const report = runtime.resolve(
      snapshot(),
      createSpatialScene(snapshot()),
      undefined,
      runtime.capture(),
      true
    )
    expect(report.eligibleEdgeIds).toEqual([1, ''])
    const capture = runtime.capture()
    expect(() =>
      runtime.configure({ enabled: true, activeEdgeIds: [1, '1'] })
    ).toThrow()
    expect(runtime.capture()).toEqual(capture)
    expect(runtime.getReport()).toBe(report)
    runtime.unmount()
    engine.destroy()
  })
  it('respects native endpoint direction, custom visuals, filtered owners and source provenance', () => {
    const { engine, snapshot, context, make } = harness(),
      { runtime } = make()
    const frame = snapshot(),
      hiddenArrow = {
        ...frame,
        displayDetail: {
          mode: 'off' as const,
          nodeLabels: 'all' as const,
          edgeLabels: 'all' as const,
          arrows: false
        }
      }
    expect(
      runtime.resolve(hiddenArrow, createSpatialScene(hiddenArrow), undefined)
        .omissions
    ).toHaveProperty('static-direction-unavailable')
    expect(
      runtime.resolve(frame, createSpatialScene(frame), new Map([['1', true]]))
        .omissions
    ).toHaveProperty('custom-visual')
    const synthetic = context()
    runtime.configure({
      enabled: true,
      activeEdgeIds: [1],
      sourceContext: () => ({
        ...synthetic,
        view: {
          ...synthetic.view,
          provenance: {
            edges: synthetic.view.provenance.edges.map((entry) => ({
              ...entry,
              kind: 'aggregate'
            }))
          }
        }
      })
    })
    expect(
      runtime.resolve(frame, createSpatialScene(frame), undefined)
        .eligibleEdgeIds
    ).toHaveLength(0)
    runtime.configure({
      enabled: true,
      activeEdgeIds: [1],
      sourceContext: context
    })
    engine.setViewFilters([
      { id: 'hide', kind: 'edge-filter', predicate: (edge) => edge.key !== '1' }
    ])
    engine.render()
    expect(
      runtime.resolve(snapshot(), createSpatialScene(snapshot()), undefined)
        .omissions
    ).toHaveProperty('owner-hidden')
    engine.setViewFilters([])
    engine.render()
    expect(
      runtime.resolve(snapshot(), createSpatialScene(snapshot()), undefined)
        .eligibleEdgeIds
    ).toEqual([1])
    runtime.unmount()
    engine.destroy()
  })
  it('does not claim missing owners without complete bounded input coverage', () => {
    const { engine, snapshot, make } = harness(),
      { runtime } = make({ activeEdgeIds: ['absent'], maxOwnerRecords: 1 })
    const report = runtime.resolve(
      snapshot(),
      createSpatialScene(snapshot()),
      undefined
    )
    expect(report.omissions).toHaveProperty('owner-unchecked')
    expect(report.omissions).not.toHaveProperty('owner-missing')
    runtime.configure({
      enabled: true,
      activeEdgeIds: ['absent'],
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      })
    })
    expect(
      runtime.resolve(snapshot(), createSpatialScene(snapshot()), undefined)
        .omissions
    ).toHaveProperty('owner-missing')
    runtime.unmount()
    engine.destroy()
  })
  it('freezes on pause/hidden/reduced motion and resumes without catch-up or listener retention', () => {
    const { engine, snapshot, make } = harness(),
      { runtime, env } = make()
    const frame = snapshot(),
      scene = createSpatialScene(frame)
    runtime.advance({ timeMs: 0 })
    runtime.resolve(frame, scene, undefined, runtime.capture(), true)
    expect(runtime.frame.needsFrame()).toBe(true)
    runtime.advance({ timeMs: 100 })
    const phase = runtime.capture().phase
    for (const pause of [
      () => runtime.pause(true),
      () => env.hidden(true),
      () => env.reduced(true)
    ]) {
      pause()
      expect(runtime.frame.needsFrame()).toBe(false)
      runtime.advance({ timeMs: 100000 })
      expect(runtime.capture().phase).toBe(phase)
      runtime.pause(false)
      env.hidden(false)
      env.reduced(false)
      runtime.advance({ timeMs: 200000 })
      expect(runtime.capture().phase).toBe(phase)
    }
    expect(env.visibility.size).toBe(1)
    expect(env.changes.size).toBe(1)
    runtime.unmount()
    expect(env.visibility.size).toBe(0)
    expect(env.changes.size).toBe(0)
    expect(runtime.frame.needsFrame()).toBe(false)
    runtime.mount(env.document)
    runtime.unmount()
    expect(env.visibility.size).toBe(0)
    expect(env.changes.size).toBe(0)
    engine.destroy()
  })
  it('uses raised bridge arc length and points instead of cutting through its native owner line', () => {
    const { engine, snapshot, make } = harness(),
      { runtime } = make({
        activeEdgeIds: [''],
        speed: 120,
        spacing: 12,
        dotRadius: 2,
        maxDotsPerEdge: 32
      })
    const frame = snapshot(),
      scene = createSpatialScene(frame, {
        resolveCrossings: (snapshot, geometries, context) =>
          resolveEdgeCrossings(
            snapshot,
            geometries,
            { enabled: true, radius: 16 },
            context
          )
      })
    const bridge = scene.crossings!.bridges[0]
    expect(bridge.edgeKey).toBe('')
    const phase =
      (bridge.startDistance + (bridge.radius * Math.PI) / 2 - 2) % 12
    runtime.advance({ timeMs: 0 })
    runtime.advance({ timeMs: (phase / 120) * 1000 })
    const report = runtime.resolve(
      frame,
      scene,
      undefined,
      runtime.capture(),
      true
    )
    const angle = bridge.startAngle + Math.PI / 2
    const x = bridge.center.x + Math.cos(angle) * bridge.radius,
      y = bridge.center.y + Math.sin(angle) * bridge.radius
    expect(
      Math.min(...report.dots.map((dot) => Math.hypot(dot.x - x, dot.y - y)))
    ).toBeLessThan(1e-6)
    expect(report.crossingStatus).toBe('complete')
    runtime.unmount()
    engine.destroy()
  })
  it('spends its dots where a long edge is in view', () => {
    const { engine, snapshot, make } = harness(),
      { runtime } = make({ maxDotsPerEdge: 8, spacing: 48, speed: 0 })
    const picture = snapshot()
    const along = (edge: (typeof picture.edges)[number], y = 0) => ({
      ...edge,
      route: [
        { x: -90000, y },
        { x: 90000, y }
      ],
      sourcePoint: { x: -90000, y },
      targetPoint: { x: 90000, y }
    })
    const flow = (y: number) => {
      const next = {
        ...picture,
        edges: picture.edges.map((edge) => along(edge, y))
      }
      return runtime.resolve(next, createSpatialScene(next), undefined)
    }
    const { dots } = flow(0)
    // One of the eight waits just before the picture to move in.
    expect(dots).toHaveLength(7)
    for (const { x } of dots.map((dot) =>
      'point' in dot ? dot.point : dot
    ) as {
      x: number
    }[]) {
      expect(x).toBeGreaterThan(-60)
      expect(x).toBeLessThan(460)
    }
    const outside = flow(5000)
    expect(outside.dots).toEqual([])
    expect(outside.omissions).toHaveProperty('offscreen')
    runtime.unmount()
    engine.destroy()
  })
  it('bounds dots/path work and rejects malformed policy without evaluating getters', () => {
    const { engine, snapshot, make } = harness(),
      { runtime } = make({ maxDots: 1, maxDotsPerEdge: 1 })
    const report = runtime.resolve(
      snapshot(),
      createSpatialScene(snapshot()),
      undefined
    )
    expect(report.dots.length).toBeLessThanOrEqual(1)
    expect(report.omissions).toHaveProperty('dot-budget')
    let reads = 0
    const invalid = Object.defineProperty({}, 'enabled', {
      get() {
        reads++
        return true
      },
      enumerable: true
    })
    expect(() => runtime.configure(invalid)).toThrow()
    expect(reads).toBe(0)
    for (const bad of [
      { speed: Infinity },
      { dotRadius: 7 },
      { maxSegments: 50001 },
      { dotColor: 'url(x)' }
    ])
      expect(() => runtime.configure(bad)).toThrow()
    runtime.unmount()
    engine.destroy()
  })
  it('discards reentrant source callbacks and lets an old failure leave the new generation alone', () => {
    const { engine, snapshot, context, make } = harness(),
      { runtime } = make()
    runtime.configure({
      enabled: true,
      activeEdgeIds: [1],
      sourceContext: () => {
        runtime.configure({
          enabled: true,
          activeEdgeIds: [''],
          sourceContext: context
        })
        return context()
      }
    })
    const old = runtime.frame
    const report = runtime.resolve(
      snapshot(),
      createSpatialScene(snapshot()),
      undefined,
      runtime.capture(),
      true
    )
    expect(report.status).toBe('superseded')
    expect(runtime.getReport()).toBeNull()
    old.onError(new Error('old frame'))
    const current = runtime.resolve(
      snapshot(),
      createSpatialScene(snapshot()),
      undefined,
      runtime.capture(),
      true
    )
    expect(current.eligibleEdgeIds).toEqual([''])
    expect(runtime.frame.needsFrame()).toBe(true)
    runtime.unmount()
    engine.destroy()
  })
  it('does not allocate environment listeners while flow is disabled', () => {
    const env = environment(),
      runtime = new EdgeFlowRuntime({}, () => {})
    runtime.mount(env.document)
    expect(env.visibility.size + env.changes.size).toBe(0)
    expect(runtime.frame.needsFrame()).toBe(false)
    runtime.unmount()
  })
})
