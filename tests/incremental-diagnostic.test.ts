import { describe, expect, it, vi } from 'vitest'
import {
  installIncrementalTrace,
  analyzeTrace,
  union,
  type TraceReport
} from '../examples/performance/incremental-diagnostic/src/trace.js'

function fixture() {
  let time = 0
  let resolve!: (value: { positions: unknown[] }) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<{ positions: unknown[] }>((yes, no) => {
    resolve = yes
    reject = no
  })
  const callbacks: (() => unknown)[] = []
  const listeners = new Map<string, Set<(event: object) => void>>()
  const canvas = { measureText: vi.fn(() => ({ width: 8 })) }
  const renderer = {
    render: vi.fn<(snapshot: unknown) => void>(() => {
      canvas.measureText()
      time += 2
    })
  }
  const layout = {
    run: vi.fn<(snapshot: unknown) => Promise<{ positions: unknown[] }>>(
      () => promise
    )
  }
  const engine = {
    mount: vi.fn(() => {}),
    onLifecycle(type: string, callback: (event: object) => void) {
      let group = listeners.get(type)
      if (!group) {
        group = new Set()
        listeners.set(type, group)
      }
      group.add(callback)
      return () => {
        group.delete(callback)
      }
    }
  }
  const timers = {
    setTimeout(callback: () => unknown, _delay: number) {
      void _delay
      callbacks.push(callback)
      return callbacks.length
    }
  }
  const targets = { layout, renderer, engine, canvas, timers }
  const originals = {
    run: layout.run,
    render: renderer.render,
    mount: engine.mount,
    measureText: canvas.measureText,
    setTimeout: timers.setTimeout
  }
  const trace = () => installIncrementalTrace(targets, () => time)
  return {
    targets,
    originals,
    trace,
    promise,
    resolve,
    reject,
    callbacks,
    listeners,
    tick: (value: number) => {
      time = value
    },
    now: () => time,
    fire(type: string) {
      for (const callback of listeners.get(type) ?? [])
        callback({ snapshotVersion: 7, reasons: ['layout'] })
    }
  }
}
const frame = {
  nodes: Array.from({ length: 1025 }),
  viewport: { width: 1200, height: 650 }
}

describe('single-case interval diagnostic', () => {
  it('delegates real Segmenter construction/segmentation, excludes its hook probe and restores both descriptors', async () => {
    const f = fixture(),
      Native = Intl.Segmenter,
      segment = Native.prototype.segment
    const holder = { Segmenter: Native }
    const trace = installIncrementalTrace(
      { ...f.targets, intl: holder, segmenter: Native.prototype },
      f.now
    )
    try {
      expect(trace.probeSegmenter()).toEqual({
        constructors: 1,
        calls: 1,
        segments: 2,
        excludedFromWorkload: true
      })
      f.originals.render.mockImplementation(() => {
        const native = new holder.Segmenter(undefined, {
          granularity: 'grapheme'
        })
        expect(native.resolvedOptions().granularity).toBe('grapheme')
        expect([...native.segment('a🧪')]).toHaveLength(2)
      })
      const returned = f.targets.layout.run(frame)
      f.targets.renderer.render(frame)
      f.resolve({ positions: Array.from({ length: 25 }) })
      await returned
      const report = trace.stop()
      expect(report.segmenterConstructs).toBe(1)
      expect(report.segmentCalls).toBe(1)
      expect(report.renders[0]).toMatchObject({
        segmenterConstructs: 1,
        segmentCalls: 1
      })
      expect(report.layouts[0]).toMatchObject({
        segmenterConstructs: 1,
        segmentCalls: 1
      })
      expect(report.restored).toBe(true)
      expect(holder.Segmenter).toBe(Native)
      expect(Native.prototype.segment).toBe(segment)
    } finally {
      trace.stop()
    }
  })
  it('returns the original Promise, preserves method results and restores all methods/listeners', async () => {
    const f = fixture(),
      trace = f.trace()
    f.targets.engine.mount()
    for (const type of ['render:scheduled', 'render:before', 'render:after'])
      f.fire(type)
    const returned = f.targets.layout.run(frame)
    expect(returned).toBe(f.promise)
    expect(f.originals.run).toHaveBeenCalledWith(frame)
    for (let i = 0; i < 6; i++) {
      f.tick(i * 10 + 1)
      const handle = f.targets.timers.setTimeout(
        () => f.targets.renderer.render(frame),
        0
      )
      expect(handle).toBe(1)
      f.tick(i * 10 + 4)
      f.callbacks.shift()!()
    }
    f.tick(80)
    f.resolve({ positions: Array.from({ length: 25 }) })
    await returned
    const report = trace.stop(),
      analysis = analyzeTrace(report)
    expect(Object.values(analysis.controls).every(Boolean)).toBe(true)
    expect(analysis.sixYields).toBe(true)
    expect(report.renders).toHaveLength(6)
    expect(report.nativeMeasures).toBe(6)
    expect(report.layouts[0]).toMatchObject({
      start: 0,
      end: 80,
      inputNodes: 1025,
      resultPositions: 25
    })
    expect(trace.stop()).toBe(report)
    expect(f.targets.layout.run).toBe(f.originals.run)
    expect(f.targets.renderer.render).toBe(f.originals.render)
    expect(f.targets.canvas.measureText).toBe(f.originals.measureText)
    expect(f.targets.engine.mount).toBe(f.originals.mount)
    expect(f.targets.timers.setTimeout).toBe(f.originals.setTimeout)
    expect([...f.listeners.values()].every((group) => group.size === 0)).toBe(
      true
    )
    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
  })

  it('preserves rejection and stops pending observers without retaining result objects', async () => {
    const f = fixture(),
      trace = f.trace(),
      error = new Error('original rejection')
    const returned = f.targets.layout.run(frame)
    f.reject(error)
    await expect(returned).rejects.toBe(error)
    const report = trace.stop()
    expect(report.layouts[0].status).toBe('rejected')
    expect(report.restored).toBe(true)
    expect(analyzeTrace(report).sixYields).toBe(false)
    const g = fixture(),
      pending = g.trace()
    const original = g.targets.layout.run(frame)
    const before = pending.stop()
    g.resolve({ positions: [] })
    await original
    expect(before.layouts[0].status).toBe('pending')
    expect(g.targets.layout.run).toBe(g.originals.run)
  })

  it('rolls back partial installation when a native method cannot be patched', () => {
    const f = fixture()
    Object.defineProperty(f.targets.canvas, 'measureText', {
      value: f.originals.measureText,
      writable: false,
      configurable: false
    })
    expect(() => f.trace()).toThrow()
    expect(f.targets.layout.run).toBe(f.originals.run)
    expect(f.targets.canvas.measureText).toBe(f.originals.measureText)
  })

  it('preserves synchronous original failures and restores after a failed draw', () => {
    const f = fixture(),
      error = new Error('original synchronous failure')
    f.targets.layout.run.mockImplementation(() => {
      throw error
    })
    f.targets.renderer.render.mockImplementation(() => {
      throw error
    })
    const trace = f.trace()
    expect(() => f.targets.layout.run(frame)).toThrow(error)
    expect(() => f.targets.renderer.render(frame)).toThrow(error)
    const report = trace.stop()
    expect(report.layouts[0].status).toBe('rejected')
    expect(report.renders).toHaveLength(1)
    expect(report.restored).toBe(true)
    expect(f.targets.layout.run).toBe(f.originals.run)
    expect(f.targets.renderer.render).toBe(f.originals.render)
  })

  it('restores remaining methods and listeners even when subscription cleanup throws', () => {
    const f = fixture()
    const subscribe = f.targets.engine.onLifecycle
    f.targets.engine.onLifecycle = function (type, callback) {
      const off = subscribe(type, callback)
      return () => {
        off()
        throw Error('cleanup failed')
      }
    }
    const trace = f.trace()
    f.targets.engine.mount()
    const report = trace.stop()
    expect(report.restored).toBe(false)
    expect(report.cleanupErrors).toHaveLength(3)
    expect([...f.listeners.values()].every((group) => group.size === 0)).toBe(
      true
    )
    expect(f.targets.layout.run).toBe(f.originals.run)
    expect(f.targets.timers.setTimeout).toBe(f.originals.setTimeout)
  })

  it('bounds report arrays and rejects overflow as positive control failure', () => {
    const f = fixture(),
      trace = f.trace()
    for (let i = 0; i < 300; i++) f.targets.renderer.render(frame)
    const report = trace.stop()
    expect(report.renderCalls).toBe(300)
    expect(report.renders).toHaveLength(256)
    expect(report.overflow).toBe(44)
    expect(analyzeTrace(report).controls.bounded).toBe(false)
  })

  it('unions nested/clipped intervals without mutating source or double counting render/yield overlap', () => {
    const intervals = [
      { start: 10, end: 30 },
      { start: 20, end: 40 }
    ]
    expect(union(intervals, { start: 12, end: 35 })).toEqual([
      { start: 12, end: 35 }
    ])
    expect(intervals).toEqual([
      { start: 10, end: 30 },
      { start: 20, end: 40 }
    ])
    const report: TraceReport = {
      layouts: [
        {
          id: 1,
          start: 0,
          end: 100,
          inputNodes: 1025,
          resultPositions: 25,
          status: 'fulfilled'
        }
      ],
      renders: intervals.map((row) => ({
        ...row,
        id: 1,
        nodes: 1025,
        width: 1200,
        height: 650,
        nativeMeasures: 1
      })),
      timers: [
        [0, 10],
        [15, 20],
        [45, 50],
        [55, 60],
        [65, 70],
        [75, 80]
      ].map(([start, end], i) => ({
        id: i,
        layoutId: 1,
        scheduled: start,
        callbackStart: end,
        callbackEnd: end
      })),
      lifecycle: ['render:scheduled', 'render:before', 'render:after'].map(
        (type) => ({ type, time: 0, reason: 'layout', version: 1 })
      ),
      layoutCalls: 1,
      renderCalls: 2,
      mountCalls: 1,
      nativeMeasures: 2,
      overflow: 0,
      restored: true,
      cleanupErrors: []
    }
    expect(analyzeTrace(report)).toMatchObject({
      sixYields: true,
      intervals: {
        wallMs: 100,
        renderMs: 30,
        yieldWaitMs: 35,
        renderWithinYieldWaitMs: 5,
        residualMs: 40
      }
    })
    report.timers.push({
      id: 7,
      layoutId: 1,
      scheduled: 80,
      callbackStart: 90,
      callbackEnd: 90
    })
    expect(analyzeTrace(report)).toMatchObject({
      sixYields: false,
      intervals: { yieldWaitMs: null, residualMs: null }
    })
  })
})
