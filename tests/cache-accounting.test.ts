import { describe, expect, it, vi } from 'vitest'
import { CanvasLabelMetricsCache } from '../packages/renderer/src/canvas-label-metrics.js'
import {
  DEFAULT_RENDER_THEME,
  type RenderLabel
} from '@graphspotlight/renderer'
import {
  installCacheAccounting,
  readAccountingCache
} from '../examples/performance/incremental-diagnostic/src/cache-accounting.js'
import {
  probeCacheAccounting,
  probeOrderedCacheTrace
} from '../examples/performance/incremental-diagnostic/src/cache-accounting-probe.js'
import { replayCacheLookups } from '../scripts/replay-cache-lookups.mjs'

const label: RenderLabel = {
  id: 'probe',
  ownerType: 'node',
  ownerId: 'probe',
  ownerKey: 'probe',
  text: 'probe',
  position: { x: 0, y: 0 },
  style: { ...DEFAULT_RENDER_THEME.label }
}
function fixture() {
  const native = vi.fn(function (this: unknown, text: string) {
    return { width: text.length + 3, actualBoundingBoxLeft: 1 }
  })
  const context = {
    font: '',
    direction: 'ltr',
    textAlign: 'start',
    textBaseline: 'top',
    measureText: native
  }
  const canvas = {
    closest: () => null,
    ownerDocument: { documentElement: { lang: '' } }
  }
  const cache = new CanvasLabelMetricsCache(
    context as unknown as CanvasRenderingContext2D,
    canvas as unknown as HTMLCanvasElement
  )
  const prototype = {
    mount(this: { labelMetrics: unknown }) {
      this.labelMetrics = new CanvasLabelMetricsCache(
        context as unknown as CanvasRenderingContext2D,
        canvas as unknown as HTMLCanvasElement
      )
      return 17
    },
    render(run?: () => void) {
      run?.()
      return 23
    },
    pickLabel() {
      return 29
    },
    invalidateLabels(this: { labelMetrics: CanvasLabelMetricsCache }) {
      this.labelMetrics.clear()
    },
    unmount(this: { labelMetrics: CanvasLabelMetricsCache | null }) {
      this.labelMetrics?.clear()
      this.labelMetrics = null
    }
  }
  const renderer = Object.assign(Object.create(prototype), {
    labelMetrics: cache
  })
  return { native, context, canvas, cache, prototype, renderer }
}

describe('diagnostic cache observer', () => {
  it('passes its positive and negative isolated controls without retaining probe objects', () => {
    const control = probeCacheAccounting(() => {
      const f = fixture()
      return {
        renderer: f.renderer,
        prototype: f.prototype,
        context: f.context as unknown as CanvasRenderingContext2D,
        remount: () => f.renderer.mount(),
        dispose: () => f.renderer.unmount()
      }
    })
    expect(control.passed).toBe(true)
    expect(control.excludedFromWorkload).toBe(true)
    expect(Object.values(control.checks).every(Boolean)).toBe(true)
    expect(JSON.parse(JSON.stringify(control))).toEqual(control)
  })

  it('counts all requests and actual promotions, preserves receiver/results and naturally mutated state on stop', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype)
    const descriptors = ['createPass', 'readMetrics', 'clear'].map((key) =>
      Object.getOwnPropertyDescriptor(f.cache, key)
    )
    observer.attach(f.renderer)
    const pass = f.cache.createPass(),
      first = pass('same', label)
    expect(pass('same', label)).toBe(first)
    expect(f.cache.createPass()('same', label)).toBe(first)
    expect(f.native).toHaveBeenCalledTimes(1)
    expect(f.native.mock.instances[0]).toBe(f.context)
    const units = readAccountingCache(f.renderer).units
    const report = observer.stop()
    expect(report.totals).toMatchObject({
      requests: 3,
      hits: 2,
      misses: 1,
      promotions: 2,
      inserts: 1,
      nativeCalls: 1
    })
    expect(report.restored).toBe(true)
    expect(observer.stop()).toBe(report)
    expect(readAccountingCache(f.renderer).units).toBe(units)
    expect(readAccountingCache(f.renderer).entries.size).toBe(1)
    expect(
      ['createPass', 'readMetrics', 'clear'].map((key) =>
        Object.getOwnPropertyDescriptor(f.cache, key)
      )
    ).toEqual(descriptors)
    expect(pass('same', label)).toBe(first) // Outstanding callback forwards after stop.
    expect(report.totals.requests).toBe(3)
    expect(Object.hasOwn(readAccountingCache(f.renderer).entries, 'get')).toBe(
      false
    )
    expect(JSON.stringify(report)).not.toContain('same')
  })

  it('preserves original throw identity and observes invalidation-in-flight without stale insertion', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype)
    observer.attach(f.renderer)
    const pass = f.cache.createPass(),
      error = { original: true }
    f.native.mockImplementationOnce(() => {
      throw error
    })
    try {
      pass('failed', label)
      expect.unreachable()
    } catch (actual) {
      expect(actual).toBe(error)
    }
    f.native.mockImplementationOnce(() => {
      f.renderer.invalidateLabels()
      return { width: 11, actualBoundingBoxLeft: 1 }
    })
    pass('reentrant', label)
    expect(readAccountingCache(f.renderer).entries.size).toBe(0)
    pass('reentrant', label)
    const report = observer.stop()
    expect(report.totals).toMatchObject({
      requests: 3,
      misses: 3,
      nativeCalls: 3,
      nativeErrors: 1,
      requestErrors: 1,
      generationDrops: 1,
      resetExplicit: 1,
      inserts: 1
    })
    expect(report.restored).toBe(true)
  })

  it('bounds identities, examples and summaries while retaining exact aggregate counters', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype, {
        identities: 1,
        events: 1,
        summaries: 1
      })
    observer.attach(f.renderer)
    const pass = f.cache.createPass()
    pass('a', label)
    pass('b', label)
    pass('c', label)
    f.renderer.invalidateLabels()
    pass('a', label)
    const report = observer.stop()
    expect(report.totals.requests).toBe(4)
    expect(report.identities).toHaveLength(1)
    expect(report.events.length).toBeLessThanOrEqual(1)
    expect(report.summaries).toHaveLength(1)
    expect(report.overflow.identities).toBeGreaterThan(0)
    expect(report.overflow.summaries).toBeGreaterThan(0)
    expect(report.controls.bounded).toBe(false)
    expect(report.fingerprintsAreExactIdentity).toBe(false)
  })

  it('rejects uncovered lazy creation and unknown private shapes without changing original results', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype)
    f.renderer.labelMetrics = null
    expect(f.renderer.render()).toBe(23)
    f.renderer.labelMetrics = { entries: new Map() }
    expect(observer.attach(f.renderer)).toBe(false)
    const report = observer.stop()
    expect(report.coverageErrors).toBeGreaterThan(0)
    expect(report.controls.covered).toBe(false)
    expect(report.restored).toBe(true)
  })

  it('rolls back a partially attached cache without touching cache data', () => {
    const f = fixture(),
      originalClear = f.cache.clear
    Object.defineProperty(f.cache, 'clear', {
      value: originalClear,
      configurable: false,
      writable: false
    })
    const observer = installCacheAccounting(f.prototype)
    expect(observer.attach(f.renderer)).toBe(false)
    const cache = readAccountingCache(f.renderer)
    expect(Object.hasOwn(cache.entries, 'get')).toBe(false)
    expect(Object.hasOwn(cache.entries, 'delete')).toBe(false)
    expect(Object.hasOwn(cache.entries, 'set')).toBe(false)
    expect(Object.hasOwn(f.cache, 'readMetrics')).toBe(false)
    expect(f.cache.clear).toBe(originalClear)
    expect(cache.entries.size).toBe(0)
    expect(cache.units).toBe(0)
    expect(observer.stop().restored).toBe(true)
  })

  it('restores request scopes across reentrant requests', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype)
    observer.attach(f.renderer)
    const pass = f.cache.createPass()
    f.native.mockImplementationOnce(() => {
      pass('inner', label)
      return { width: 7, actualBoundingBoxLeft: 1 }
    })
    pass('outer', label)
    const report = observer.stop()
    expect(report.totals).toMatchObject({
      requests: 2,
      misses: 2,
      nativeCalls: 2,
      inserts: 2
    })
    expect(report.coverageErrors).toBe(0)
    expect(report.observerErrors).toBe(0)
    expect(report.restored).toBe(true)
  })

  it('rolls back partial installation and restores other descriptors even when one cleanup fails', () => {
    const f = fixture(),
      originalMount = Object.getOwnPropertyDescriptor(f.prototype, 'mount')
    Object.defineProperty(f.prototype, 'render', {
      configurable: false,
      writable: false
    })
    expect(() => installCacheAccounting(f.prototype)).toThrow()
    expect(Object.getOwnPropertyDescriptor(f.prototype, 'mount')).toEqual(
      originalMount
    )
    const g = fixture(),
      observer = installCacheAccounting(g.prototype)
    observer.attach(g.renderer)
    Object.defineProperty(g.cache, 'clear', {
      configurable: false,
      writable: false
    })
    const report = observer.stop()
    expect(report.restored).toBe(false)
    expect(report.cleanupErrors).toBe(1)
    expect(Object.hasOwn(g.cache, 'createPass')).toBe(false)
    expect(Object.hasOwn(g.cache, 'readMetrics')).toBe(false)
    expect(Object.hasOwn(readAccountingCache(g.renderer).entries, 'get')).toBe(
      false
    )
  })
})

describe('ordered cache observation opt-in', () => {
  it('replays real cache evictions and resets after empty renders', () => {
    const f = fixture()
    const observer = installCacheAccounting(f.prototype, {}, false, {})
    observer.attach(f.renderer)
    const pass = f.cache.createPass()
    const key = (index: number) =>
      String(index).padStart(2, '0').padEnd(3800, 'x')

    let capacity = 0
    for (let i = 0; i < 256; i++) f.renderer.render()
    f.renderer.render(() => {
      pass(key(0), label)
      capacity = Math.floor(262144 / readAccountingCache(f.renderer).units)
      expect(capacity).toBeGreaterThan(1)
      expect(capacity).toBeLessThan(100)
      for (let i = 1; i < capacity; i++) pass(key(i), label)
    })
    f.renderer.render(() => {
      pass(key(capacity), label)
      pass(key(0), label)
    })
    f.renderer.invalidateLabels()
    pass(key(0), label)

    const report = observer.stop()
    expect(report.orderedLookupTrace?.invalidReasons).toEqual([])
    expect(report.failureCodes).toEqual([])
    expect(report.overflow).toEqual({ identities: 0, summaries: 0, events: 0 })
    const result = replayCacheLookups(report)
    expect(result.matchesRecordedBaseline).toBe(true)
    expect(
      result.perRender.map((row: { render: number }) => row.render)
    ).toEqual([0, 257, 258])
    expect(result.totals).toMatchObject({
      hits: 0,
      misses: capacity + 3,
      evictionsUnits: 2,
      fingerprintMissAfterEviction: 1,
      fingerprintRequestAfterReset: 1,
      resetExplicit: 1
    })
    expect(
      result.evictionRerequests.reconstructedEvictionRender.sameRender
    ).toBe(1)
    expect(result.evictionRerequests.previousRequestRender.crossRender).toBe(1)
  })

  it('keeps default accounting output unchanged and passes isolated trace chronology/cap controls', () => {
    const f = fixture(),
      normal = installCacheAccounting(f.prototype)
    normal.attach(f.renderer)
    f.cache.createPass()('ordinary', label)
    expect(normal.stop()).not.toHaveProperty('orderedLookupTrace')
    const control = probeOrderedCacheTrace(() => {
      const g = fixture()
      return {
        renderer: g.renderer,
        prototype: g.prototype,
        context: g.context as unknown as CanvasRenderingContext2D,
        remount: () => g.renderer.mount(),
        dispose: () => g.renderer.unmount()
      }
    })
    expect(control.passed).toBe(true)
    expect(control.excludedFromWorkload).toBe(true)
  })
  it('records true lookup order, hit outcome and completion occupancy without changing counters', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype, {}, false, {})
    observer.attach(f.renderer)
    const pass = f.cache.createPass()
    pass('ordered-request-secret', label)
    pass('ordered-request-secret', label)
    f.renderer.invalidateLabels()
    pass('ordered-request-secret', label)
    const result = observer.stop(),
      ordered = result.orderedLookupTrace!
    expect(ordered.complete).toBe(true)
    expect(ordered.records.map((record) => record.type)).toEqual([
      'cache',
      'lookup',
      'lookup',
      'clear',
      'lookup'
    ])
    expect(ordered.records.map((record) => record.sequence)).toEqual([
      1, 2, 3, 4, 5
    ])
    expect(ordered.records[1]).toMatchObject({
      key: 1,
      hit: false,
      entriesAfter: 1,
      complete: true
    })
    expect(ordered.records[2]).toMatchObject({
      key: 1,
      hit: true,
      entriesAfter: 1
    })
    expect(ordered.records[3]).toMatchObject({
      generationBefore: 0,
      generation: 1,
      cause: 'explicit',
      entriesAfter: 0,
      unitsAfter: 0
    })
    expect(result.totals).toMatchObject({
      requests: 3,
      hits: 1,
      misses: 2,
      promotions: 1,
      resetExplicit: 1
    })
    expect(JSON.stringify(ordered)).not.toContain('ordered-request-secret')
  })

  it('groups adjacent lookups by the supplied label object within one pass/render', () => {
    const f = fixture()
    const observer = installCacheAccounting(f.prototype, {}, false, {})
    observer.attach(f.renderer)
    const pass = f.cache.createPass(),
      nextPass = f.cache.createPass(),
      secondLabel = { ...label, text: 'unreported-label-data' }
    f.renderer.render(() => {
      pass('a', label)
      pass('b', label)
      pass('a', secondLabel)
      pass('b', secondLabel)
      pass('a', label)
      nextPass('a', label)
    })
    f.renderer.render(() => nextPass('a', label))

    const report = observer.stop(),
      ordered = report.orderedLookupTrace!
    expect(ordered.complete).toBe(true)
    expect(ordered.records.map((record) => record.labelGroup)).toEqual([
      undefined,
      1,
      1,
      2,
      2,
      3,
      4,
      5
    ])
    expect(
      ordered.records
        .filter((record) => record.type === 'lookup')
        .map((record) => record.key)
    ).toEqual([1, 2, 1, 2, 1, 1, 1])
    expect(JSON.stringify(ordered)).not.toContain(secondLabel.text)
    const legacy = structuredClone(report)
    for (const record of legacy.orderedLookupTrace!.records)
      delete record.labelGroup
    expect(replayCacheLookups(report)).toEqual(replayCacheLookups(legacy))
  })

  it('forwards an ungroupable label argument and breaks the observed group', () => {
    const f = fixture()
    const createPass = f.cache.createPass.bind(f.cache)
    f.cache.createPass = () => {
      const measure = createPass()
      return (text, value) => measure(text, value ?? label)
    }
    const observer = installCacheAccounting(f.prototype, {}, false, {})
    observer.attach(f.renderer)
    const pass = f.cache.createPass()
    const first = pass('same', label)
    expect(Reflect.apply(pass, undefined, ['same', null])).toBe(first)
    expect(pass('same', label)).toBe(first)
    const report = observer.stop()
    expect(report.orderedLookupTrace?.complete).toBe(true)
    expect(
      report.orderedLookupTrace?.records.map((record) => record.labelGroup)
    ).toEqual([undefined, 1, undefined, 2])
    expect(replayCacheLookups(report).totals).toMatchObject({
      lookups: 3,
      hits: 2,
      misses: 1
    })
  })

  it('fails replay eligibility on nested/error/bypass/generation-drop requests while forwarding unchanged', () => {
    const f = fixture(),
      observer = installCacheAccounting(f.prototype, {}, false, {})
    observer.attach(f.renderer)
    const pass = f.cache.createPass()
    f.native.mockImplementationOnce(() => {
      pass('inner', label)
      return { width: 7, actualBoundingBoxLeft: 1 }
    })
    pass('outer', label)
    const original = { native: true }
    f.native.mockImplementationOnce(() => {
      throw original
    })
    try {
      pass('failed', label)
      expect.unreachable()
    } catch (actual) {
      expect(actual).toBe(original)
    }
    f.native.mockImplementationOnce(() => {
      f.renderer.invalidateLabels()
      return { width: 8, actualBoundingBoxLeft: 1 }
    })
    pass('drop', label)
    pass('x'.repeat(4097), label)
    const result = observer.stop(),
      ordered = result.orderedLookupTrace!
    expect(ordered.complete).toBe(false)
    expect(ordered.records[2]).toMatchObject({ type: 'lookup' })
    expect(ordered.records[2]).not.toHaveProperty('labelGroup')
    expect(ordered.invalidReasons).toEqual(
      expect.arrayContaining([
        'reentrant-request',
        'request-error',
        'clear-during-request',
        'generation-change-during-request',
        'missing-keyed-request'
      ])
    )
    expect(result.totals).toMatchObject({
      requests: 5,
      nativeCalls: 5,
      nativeErrors: 1,
      bypassText: 1,
      generationDrops: 1
    })
    expect(result.restored).toBe(true)
  })
})
