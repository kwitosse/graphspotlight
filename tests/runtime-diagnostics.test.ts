import { describe, expect, it, vi } from 'vitest'
import {
  createGraphDiagnostics,
  createGraphEngine,
  installGraphExtension,
  type GraphDiagnostics,
  type GraphEngineLifecycleEvent,
  type GraphEngineLifecycleListener,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import { createForceSimulation } from '@graphspotlight/layouts'

function renderer(): GraphEngineRenderer {
  return {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render: vi.fn(),
    pick: () => null,
    destroy: vi.fn()
  }
}
const container = {
  clientWidth: 600,
  clientHeight: 400,
  getBoundingClientRect: () => ({ width: 600, height: 400 })
} as HTMLElement
function observedHost() {
  const engine = createGraphEngine()
  const listeners = new Set<GraphEngineLifecycleListener>()
  return {
    engine,
    listeners,
    host: {
      getDiagnostics: vi.fn(engine.getDiagnostics.bind(engine)),
      onAnyLifecycle: vi.fn((listener: GraphEngineLifecycleListener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      })
    },
    emit(event: GraphEngineLifecycleEvent) {
      for (const listener of [...listeners]) listener(event)
    }
  }
}
const started = (runId: number): GraphEngineLifecycleEvent => ({
  type: 'layout:started',
  runId,
  layoutName: 'PRIVATE-NAME',
  snapshotVersion: 1
})
const completed = (runId: number): GraphEngineLifecycleEvent => ({
  type: 'layout:completed',
  runId,
  layoutName: 'PRIVATE-NAME',
  snapshotVersion: 1,
  appliedVersion: 2,
  appliedNodeCount: 0
})
const labelReport = () => ({ placements: [], checks: 3, exhausted: null })

describe('scalar engine diagnostics', () => {
  it('never renders, evaluates filters, measures or reveals opaque source data on read', () => {
    const predicate = vi.fn(() => true)
    const target = renderer()
    const engine = createGraphEngine({
      renderer: target,
      graph: {
        nodes: [
          {
            id: 'PRIVATE-ID',
            label: 'PRIVATE-LABEL',
            data: { secret: 'PRIVATE-DATA' }
          }
        ]
      },
      viewFilters: [{ id: 'PRIVATE-FILTER', kind: 'node-filter', predicate }]
    })
    predicate.mockClear()
    const version = engine.snapshot().version
    const state = engine.getDiagnostics()
    expect(state).toMatchObject({
      source: { nodeCount: 1 },
      view: { status: 'current', nodeCount: 1 },
      renderer: { status: 'not-requested' },
      runtime: { mounted: false, activeLayouts: 0 }
    })
    expect(predicate).not.toHaveBeenCalled()
    expect(target.render).not.toHaveBeenCalled()
    expect(JSON.stringify(state)).not.toContain('PRIVATE')
    expect(Object.isFrozen(state.view)).toBe(true)
    expect(engine.snapshot().version).toBe(version)
    engine.destroy()
  })
  it('reports stale committed counts without retrying a failed filter', () => {
    let fail = false
    const predicate = vi.fn(() => {
      if (fail) throw new Error('PRIVATE-ERROR')
      return true
    })
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      viewFilters: [{ id: 'filter', kind: 'node-filter', predicate }]
    })
    fail = true
    engine.store.addNode({ id: 'b' })
    predicate.mockClear()
    expect(engine.getDiagnostics()).toMatchObject({
      source: { nodeCount: 2 },
      view: { status: 'stale', nodeCount: 1 }
    })
    expect(predicate).not.toHaveBeenCalled()
    expect(JSON.stringify(engine.getDiagnostics())).not.toContain(
      'PRIVATE-ERROR'
    )
    engine.destroy()
  })
  it('observes real pending/rendering state and independent motion owners without scheduling work', () => {
    let callback: (() => void) | null = null
    const target = renderer()
    const engine = createGraphEngine({
      renderer: target,
      resizeObserverFactory: null,
      renderScheduler: {
        schedule(fn) {
          callback = fn
          return 1
        },
        cancel() {
          callback = null
        }
      }
    })
    target.render = () => {
      expect(engine.getDiagnostics().runtime.rendering).toBe(true)
    }
    engine.mount(container)
    const first = engine.acquireMotion('first'),
      second = engine.acquireMotion('second')
    expect(engine.getDiagnostics().runtime).toMatchObject({
      mounted: true,
      renderPending: true,
      motionOwners: 2
    })
    first()
    expect(engine.getDiagnostics().runtime.motionOwners).toBe(1)
    const next = callback as unknown as () => void
    next()
    expect(engine.getDiagnostics().runtime.renderPending).toBe(false)
    second()
    engine.destroy()
  })
  it('uses actual extension enable/disable, activation rollback and destroy ownership', () => {
    const engine = createGraphEngine()
    const handle = installGraphExtension(
      engine,
      {
        id: 'private-id',
        category: 'plugin',
        activate() {
          expect(engine.getDiagnostics().extensions).toEqual({
            installed: 1,
            enabled: 1
          })
        }
      },
      { enabled: false }
    )
    expect(engine.getDiagnostics().extensions).toEqual({
      installed: 1,
      enabled: 0
    })
    handle.enable()
    handle.disable()
    handle.enable()
    expect(() =>
      installGraphExtension(engine, {
        id: 'broken',
        category: 'plugin',
        activate() {
          throw new Error('failure')
        }
      })
    ).toThrow('failure')
    expect(engine.getDiagnostics().extensions).toEqual({
      installed: 1,
      enabled: 1
    })
    engine.destroy()
    expect(engine.getDiagnostics().extensions).toEqual({
      installed: 0,
      enabled: 0
    })
    expect(handle.disposed).toBe(true)
  })
  it('reports an active layout, error terminal and safe unavailable metadata after destroy', async () => {
    let reject!: (error: Error) => void
    const engine = createGraphEngine({
      layout: {
        name: 'PRIVATE-LAYOUT',
        run: () =>
          new Promise((_, fail) => {
            reject = fail
          })
      }
    })
    const recording = createGraphDiagnostics(engine, { enabled: true })
    const run = engine.runLayout()
    expect(engine.getDiagnostics().runtime.activeLayouts).toBe(1)
    reject(new Error('PRIVATE-ERROR'))
    await expect(run).rejects.toThrow('PRIVATE-ERROR')
    expect(engine.getDiagnostics().runtime.activeLayouts).toBe(0)
    expect(recording.snapshot().entries.at(-1)?.type).toBe('layout:error')
    engine.destroy()
    engine.store.addNode({ id: 'later externally owned store change' })
    expect(engine.getDiagnostics({ rendererReports: true })).toMatchObject({
      source: null,
      view: null,
      runtime: {
        destroyed: true,
        mounted: false,
        activeLayouts: 0,
        motionOwners: 0
      },
      renderer: { status: 'destroyed' }
    })
    const final = recording.snapshot()
    expect(final.disposed).toBe(true)
    expect(final.entries.at(-1)?.type).toBe('engine:destroyed')
    expect(JSON.stringify(final)).not.toContain('PRIVATE')
  })
  it('reads actual headless simulation state without advancing it', async () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] }
    })
    const run = engine.startSimulation(createForceSimulation(), {
      preview: false
    })
    expect(engine.getDiagnostics().runtime.simulation).toBe(run.getStatus())
    run.pause()
    expect(engine.getDiagnostics().runtime.simulation).toBe('paused')
    run.cancel()
    await run.finished
    expect(engine.getDiagnostics().runtime.simulation).toBe(null)
    engine.destroy()
  })
})

describe('explicit bounded renderer report inspection', () => {
  it('preserves receivers, copies fixed scalars only and never traverses item arrays', () => {
    const placements = new Array(1)
    Object.defineProperty(placements, 0, {
      get() {
        throw new Error('Do not traverse private placement')
      }
    })
    const target = {
      ...renderer(),
      getLabelPlacements() {
        expect(this).toBe(target)
        return { placements, checks: 3, exhausted: null, data: 'PRIVATE-DATA' }
      }
    }
    const read = vi.spyOn(target, 'getLabelPlacements')
    const engine = createGraphEngine({ renderer: target })
    engine.getDiagnostics()
    expect(read).not.toHaveBeenCalled()
    const report = engine.getDiagnostics({ rendererReports: true }).renderer
    expect(report).toEqual({
      status: 'inspected',
      labels: {
        status: 'available',
        state: 'complete',
        counts: { labels: 1, checks: 3 }
      },
      crossings: { status: 'unsupported' },
      flow: { status: 'unsupported' }
    })
    expect(JSON.stringify(report)).not.toContain('PRIVATE')
    engine.destroy()
  })
  it('distinguishes unavailable, malformed and thrown reports without leaking errors', () => {
    const target = {
      ...renderer(),
      getLabelPlacements: () => null,
      getEdgeCrossings: () => ({ checks: Infinity }),
      getEdgeFlowReport() {
        throw { message: 'PRIVATE-ERROR', data: 'PRIVATE-DATA' }
      }
    }
    const engine = createGraphEngine({ renderer: target })
    const result = engine.getDiagnostics({ rendererReports: true }).renderer
    expect(result).toEqual({
      status: 'inspected',
      labels: { status: 'unavailable' },
      crossings: { status: 'malformed' },
      flow: { status: 'error' }
    })
    expect(JSON.stringify(result)).not.toContain('PRIVATE')
    engine.destroy()
  })
  it.each([NaN, Infinity, -1, 1.5])(
    'rejects malformed fixed count %s',
    (value) => {
      const engine = createGraphEngine({
        renderer: {
          ...renderer(),
          ...{ getLabelPlacements: () => ({ ...labelReport(), checks: value }) }
        }
      })
      expect(
        engine.getDiagnostics({ rendererReports: true }).renderer
      ).toMatchObject({ labels: { status: 'malformed' } })
      engine.destroy()
    }
  )
  it('bounds reentrant report reads', () => {
    const nested: string[] = []
    const target = {
      ...renderer(),
      getLabelPlacements() {
        const report = engine.getDiagnostics({ rendererReports: true }).renderer
        if (report.status === 'reentrant') nested.push(report.status)
        else nested.push('unexpected status')
        return labelReport()
      }
    }
    const engine = createGraphEngine({ renderer: target })
    expect(
      engine.getDiagnostics({ rendererReports: true }).renderer.status
    ).toBe('inspected')
    expect(nested).toEqual(['reentrant'])
    engine.destroy()
  })
  it.each(['mutate', 'destroy'])(
    'stops remaining renderer getters when a report callback does %s',
    (action) => {
      const next = vi.fn()
      const target = {
        ...renderer(),
        getLabelPlacements() {
          if (action === 'destroy') engine.destroy()
          else engine.store.addNode({ id: 'new' })
          return labelReport()
        },
        getEdgeCrossings: next,
        getEdgeFlowReport: next
      }
      const engine = createGraphEngine({ renderer: target })
      const result = engine.getDiagnostics({ rendererReports: true })
      expect(result.renderer).toMatchObject({ status: 'superseded' })
      expect(next).not.toHaveBeenCalled()
      expect(result.runtime.destroyed).toBe(action === 'destroy')
      engine.destroy()
    }
  )
})

describe('opt-in lifecycle recorder', () => {
  it('defaults to zero engine reads, listeners and clock work', () => {
    const fixture = observedHost(),
      now = vi.fn()
    const recorder = createGraphDiagnostics(fixture.host, { now })
    expect(fixture.host.getDiagnostics).not.toHaveBeenCalled()
    expect(fixture.host.onAnyLifecycle).not.toHaveBeenCalled()
    fixture.emit(started(1))
    expect(now).not.toHaveBeenCalled()
    expect(recorder.snapshot()).toMatchObject({
      enabled: false,
      observedEvents: 0
    })
    recorder.dispose()
    fixture.engine.destroy()
  })
  it('observes counters while enabled without calling an unrequested clock', () => {
    const fixture = observedHost(),
      now = vi.fn()
    const recorder = createGraphDiagnostics(fixture.host, {
      enabled: true,
      now
    })
    fixture.emit(started(1))
    fixture.emit(completed(1))
    expect(now).not.toHaveBeenCalled()
    expect(recorder.snapshot().entries.map((x) => x.durationMs)).toEqual([
      null,
      null
    ])
    recorder.dispose()
    expect(fixture.listeners.size).toBe(0)
    fixture.engine.destroy()
  })
  it('bounds event history and in-flight timing state, preserving explicit overflow', () => {
    const fixture = observedHost()
    let time = 0
    const recorder = createGraphDiagnostics(fixture.host, {
      enabled: true,
      timings: true,
      now: () => ++time,
      maxEntries: 2
    })
    fixture.emit(started(1))
    fixture.emit(started(2))
    fixture.emit(started(3))
    expect(recorder.snapshot()).toMatchObject({
      pendingTimings: 2,
      droppedTimings: 1,
      observedEvents: 3,
      evictedEvents: 1
    })
    fixture.emit(completed(3))
    fixture.emit(completed(1))
    expect(recorder.snapshot().entries.map((x) => x.durationMs)).toEqual([
      null,
      4
    ])
    expect(JSON.stringify(recorder.snapshot())).not.toContain('PRIVATE-NAME')
    recorder.dispose()
    fixture.engine.destroy()
  })
  it('clears incomplete intervals on disable and reset without stopping engine jobs', () => {
    const fixture = observedHost(),
      now = vi.fn(() => 1)
    const recorder = createGraphDiagnostics(fixture.host, {
      enabled: true,
      timings: true,
      now
    })
    fixture.emit(started(1))
    recorder.disable()
    expect(fixture.listeners.size).toBe(0)
    recorder.enable()
    fixture.emit(completed(1))
    expect(recorder.snapshot().entries.at(-1)?.durationMs).toBe(null)
    recorder.reset()
    expect(recorder.snapshot().entries).toEqual([])
    expect(fixture.listeners.size).toBe(1)
    recorder.dispose()
    fixture.engine.destroy()
  })
  it.each([
    () => NaN,
    () => Infinity,
    () => -1,
    () => {
      throw new Error('PRIVATE-CLOCK')
    }
  ])('records unavailable timing for invalid/throwing clocks', (now) => {
    const fixture = observedHost()
    const recorder = createGraphDiagnostics(fixture.host, {
      enabled: true,
      timings: true,
      now
    })
    fixture.emit(started(1))
    fixture.emit(completed(1))
    expect(recorder.snapshot()).toMatchObject({
      clockErrors: 2,
      pendingTimings: 0
    })
    expect(
      recorder.snapshot().entries.every((x) => x.durationMs === null)
    ).toBe(true)
    recorder.dispose()
    fixture.engine.destroy()
  })
  it.each(['reset', 'disable', 'dispose'] as const)(
    'does not publish work after a clock reenters %s',
    (action) => {
      const fixture = observedHost()
      const now = vi.fn(() => {
        recorder[action]()
        return 1
      })
      const recorder: GraphDiagnostics = createGraphDiagnostics(fixture.host, {
        enabled: true,
        timings: true,
        now
      })
      fixture.emit(started(1))
      expect(recorder.snapshot()).toMatchObject({
        observedEvents: 0,
        pendingTimings: 0
      })
      recorder.dispose()
      fixture.engine.destroy()
    }
  )
  it('never reports a negative duration for a backwards clock', () => {
    const fixture = observedHost()
    const values = [10, 5]
    const recorder = createGraphDiagnostics(fixture.host, {
      enabled: true,
      timings: true,
      now: () => values.shift()!
    })
    fixture.emit(started(1))
    fixture.emit(completed(1))
    expect(recorder.snapshot().entries.at(-1)?.durationMs).toBe(null)
    expect(recorder.snapshot().pendingTimings).toBe(0)
    recorder.dispose()
    fixture.engine.destroy()
  })
  it('releases host/clock/unsubscribe even when both final state and unsubscribe fail', () => {
    const fixture = observedHost(),
      now = vi.fn(() => 1)
    const on = fixture.host.onAnyLifecycle.getMockImplementation()!
    fixture.host.onAnyLifecycle.mockImplementation((listener) => {
      const off = on(listener)
      return () => {
        off()
        throw new Error('cleanup')
      }
    })
    const recorder = createGraphDiagnostics(fixture.host, {
      enabled: true,
      timings: true,
      now
    })
    fixture.host.getDiagnostics.mockImplementation(() => {
      throw new Error('read')
    })
    expect(() => recorder.dispose()).toThrow(AggregateError)
    expect(fixture.listeners.size).toBe(0)
    fixture.host.getDiagnostics.mockClear()
    now.mockClear()
    recorder.snapshot()
    recorder.dispose()
    fixture.emit(started(1))
    expect(fixture.host.getDiagnostics).not.toHaveBeenCalled()
    expect(now).not.toHaveBeenCalled()
    expect(recorder.snapshot().disposed).toBe(true)
    fixture.engine.destroy()
  })
  it.each([0, -1, 257, 1.5, NaN])(
    'rejects invalid capacity %s before observing',
    (maxEntries) => {
      const fixture = observedHost()
      expect(() =>
        createGraphDiagnostics(fixture.host, { enabled: true, maxEntries })
      ).toThrow(RangeError)
      expect(fixture.host.onAnyLifecycle).not.toHaveBeenCalled()
      fixture.engine.destroy()
    }
  )
})
