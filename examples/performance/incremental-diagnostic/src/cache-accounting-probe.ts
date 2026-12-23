import {
  DEFAULT_RENDER_THEME,
  type RenderLabel
} from '@graphspotlight/renderer'
import {
  installCacheAccounting,
  readAccountingCache,
  type AccountingCache
} from './cache-accounting.js'

type Callable = (this: unknown, ...args: unknown[]) => unknown
export interface CacheProbeFixture {
  renderer: object
  prototype: object
  context: CanvasRenderingContext2D
  remount: () => void
  dispose: () => void
}
const label: RenderLabel = {
  id: 'cache-probe',
  ownerType: 'node',
  ownerId: 'cache-probe',
  ownerKey: 'cache-probe',
  text: 'cache-probe',
  position: { x: 0, y: 0 },
  style: { ...DEFAULT_RENDER_THEME.label }
}
/** Isolated actual caches only; called before all workload/trace/sampler collection. */
export function probeCacheAccounting(createFixture: () => CacheProbeFixture) {
  const checks: Record<string, boolean> = {}
  function run(
    name: string,
    exercise: (
      fixture: CacheProbeFixture,
      cache: AccountingCache,
      observer: ReturnType<typeof installCacheAccounting>,
      defer: (undo: () => void) => void
    ) => boolean,
    seed?: (cache: AccountingCache) => void,
    limits: Parameters<typeof installCacheAccounting>[1] = {}
  ) {
    const fixture = createFixture(),
      cleanup: (() => void)[] = []
    let observer: ReturnType<typeof installCacheAccounting> | undefined
    let clean = true
    try {
      const cache = readAccountingCache(fixture.renderer)
      seed?.(cache)
      observer = installCacheAccounting(
        fixture.prototype,
        limits,
        Boolean(seed)
      )
      const attached = observer.attach(fixture.renderer)
      checks[name] =
        attached &&
        exercise(fixture, cache, observer, (undo) => cleanup.push(undo))
    } catch {
      checks[name] = false
    } finally {
      const report = observer?.stop()
      if (
        report &&
        (!report.restored ||
          report.cleanupErrors ||
          report.coverageErrors ||
          report.observerErrors)
      )
        clean = false
      for (const undo of cleanup.reverse()) {
        try {
          undo()
        } catch {
          clean = false
        }
      }
      try {
        fixture.dispose()
      } catch {
        clean = false
      }
      checks[name + 'Cleanup'] = clean
    }
  }
  function pass(cache: AccountingCache) {
    return Reflect.apply(cache.createPass, cache, []) as (
      text: string,
      label: RenderLabel
    ) => { readonly width: number }
  }
  function patchContext(
    fixture: CacheProbeFixture,
    key: string,
    value: unknown,
    defer: (undo: () => void) => void
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(fixture.context, key)
    Object.defineProperty(fixture.context, key, {
      configurable: true,
      writable: true,
      value
    })
    defer(() => {
      if (descriptor) Object.defineProperty(fixture.context, key, descriptor)
      else if (!Reflect.deleteProperty(fixture.context, key))
        throw new Error('Probe descriptor cleanup failed')
      const actual = Object.getOwnPropertyDescriptor(fixture.context, key)
      if (
        descriptor
          ? !actual ||
            actual.value !== descriptor.value ||
            actual.get !== descriptor.get ||
            actual.set !== descriptor.set ||
            actual.configurable !== descriptor.configurable ||
            actual.enumerable !== descriptor.enumerable ||
            actual.writable !== descriptor.writable
          : actual !== undefined
      )
        throw new Error('Probe descriptor restoration mismatch')
    })
  }
  run(
    'hitMissPromotionForwardingAndNegatives',
    (fixture, cache, observer, defer) => {
      const native = Reflect.get(fixture.context, 'measureText') as Callable
      let forwarded = 0,
        receiverCorrect = true,
        argumentsCorrect = true
      patchContext(
        fixture,
        'measureText',
        function (this: unknown, ...args: unknown[]) {
          forwarded++
          receiverCorrect = receiverCorrect && this === fixture.context
          argumentsCorrect =
            argumentsCorrect &&
            args.length === 1 &&
            (args[0] === 'probe-metric' || args[0] === 'direct-negative')
          return Reflect.apply(native, this, args)
        },
        defer
      )
      const measure = pass(cache),
        first = measure('probe-metric', label)
      const second = measure('probe-metric', label),
        third = pass(cache)('probe-metric', label)
      // Compare real scalar metrics with one direct native call under the same state.
      const baseline = Reflect.apply(native, fixture.context, [
        'probe-metric'
      ]) as Record<string, unknown>
      const metricsMatch = Object.entries(first).every(
        ([key, value]) => baseline[key] === value
      )
      const unrelated = new Map<string, number>()
      unrelated.set('negative', 1)
      unrelated.get('negative')
      unrelated.delete('negative')
      fixture.context.measureText('direct-negative')
      const report = observer.stop()
      return (
        first === second &&
        second === third &&
        metricsMatch &&
        forwarded === 2 &&
        receiverCorrect &&
        argumentsCorrect &&
        report.totals.requests === 3 &&
        report.totals.misses === 1 &&
        report.totals.hits === 2 &&
        report.totals.promotions === 2 &&
        report.totals.nativeCalls === 1 &&
        report.totals.inserts === 1
      )
    }
  )
  // Coherent synthetic initial state ONLY in disposable probe caches, before attachment.
  // No production limit changes; ordinary normalized-key prefix lengths vary by browser.
  const seed = (length: number) => (cache: AccountingCache) => {
    let units = 0
    for (let i = 0; i < 16384; i++) {
      const key = String(i).padStart(length, 's')
      cache.entries.set(key, Object.freeze({ width: i }))
      units += key.length
    }
    cache.units = units
  }
  run(
    'entryPredicate',
    (_fixture, cache, observer) => {
      pass(cache)('entry-probe', label)
      const report = observer.stop()
      return (
        report.totals.evictionsEntries === 1 &&
        report.totals.evictionsUnits === 0 &&
        report.totals.evictionsBoth === 0
      )
    },
    seed(5)
  )
  run(
    'bothPredicates',
    (_fixture, cache, observer) => {
      pass(cache)('both-probe', label)
      const report = observer.stop()
      return (
        report.totals.evictionsBoth === 1 &&
        report.totals.evictionsEntries === 0
      )
    },
    seed(16)
  )
  run('unitPredicate', (_fixture, cache, observer) => {
    const measure = pass(cache)
    for (let i = 0; i < 300; i++) measure(String(i) + 'u'.repeat(1200), label)
    measure(String(299) + 'u'.repeat(1200), label)
    measure(String(0) + 'u'.repeat(1200), label)
    const report = observer.stop()
    return (
      report.totals.fingerprintMissAfterEviction === 1 &&
      report.totals.hits === 1 &&
      report.totals.evictionsUnits > 0 &&
      report.totals.evictionsEntries === 0 &&
      report.totals.evictionsBoth === 0 &&
      cache.entries.size < 16384 &&
      cache.units <= 262144
    )
  })
  run('bothBypasses', (fixture, cache, observer, defer) => {
    const measure = pass(cache),
      oversized = '🧪'.repeat(2049)
    measure(oversized, label)
    measure(oversized, label)
    patchContext(fixture, 'lang', 'z'.repeat(5000), defer)
    measure('short-probe', label)
    measure('short-probe', label)
    const report = observer.stop()
    return (
      report.totals.requests === 4 &&
      report.totals.bypassText === 2 &&
      report.totals.bypassState === 2 &&
      report.totals.nativeCalls === 4 &&
      report.totals.lookups === 0 &&
      cache.entries.size === 0
    )
  })
  run('clearAndExplicitReset', (fixture, cache, observer) => {
    const measure = pass(cache)
    measure('reset-probe', label)
    Reflect.apply(cache.clear, cache, [])
    measure('reset-probe', label)
    Reflect.apply(
      Reflect.get(fixture.renderer, 'invalidateLabels'),
      fixture.renderer,
      []
    )
    measure('reset-probe', label)
    const report = observer.stop()
    return (
      report.totals.resetUnknown === 1 &&
      report.totals.resetExplicit === 1 &&
      report.totals.fingerprintRequestAfterReset === 2 &&
      report.totals.misses === 3
    )
  })
  run('generationDrop', (fixture, cache, observer, defer) => {
    const native = Reflect.get(fixture.context, 'measureText') as Callable
    let once = true
    patchContext(
      fixture,
      'measureText',
      function (this: unknown, ...args: unknown[]) {
        if (once) {
          once = false
          Reflect.apply(
            Reflect.get(fixture.renderer, 'invalidateLabels'),
            fixture.renderer,
            []
          )
        }
        return Reflect.apply(native, this, args)
      },
      defer
    )
    const measure = pass(cache)
    measure('generation-probe', label)
    const emptyAfterDrop = cache.entries.size === 0
    measure('generation-probe', label)
    const report = observer.stop()
    return (
      emptyAfterDrop &&
      report.totals.generationDrops === 1 &&
      report.totals.inserts === 1 &&
      report.totals.nativeCalls === 2 &&
      report.totals.resetExplicit === 1
    )
  })
  run('stateChangeWithoutReset', (_fixture, cache, observer) => {
    const measure = pass(cache)
    measure('state-probe', label)
    measure('state-probe', {
      ...label,
      style: { ...label.style, fontWeight: '700' }
    })
    measure('state-probe', label)
    const report = observer.stop()
    return (
      report.totals.hits === 1 &&
      report.totals.misses === 2 &&
      report.totals.clears === 0 &&
      report.identities.length === 2 &&
      report.identities[0].textFingerprint ===
        report.identities[1].textFingerprint &&
      report.identities[0].stateFingerprint !==
        report.identities[1].stateFingerprint
    )
  })
  run('unmountAndReplacement', (fixture, cache, observer) => {
    pass(cache)('unmount-probe', label)
    Reflect.apply(
      Reflect.get(fixture.renderer, 'unmount'),
      fixture.renderer,
      []
    )
    fixture.remount()
    pass(readAccountingCache(fixture.renderer))('unmount-probe', label)
    const report = observer.stop()
    return (
      report.totals.resetUnmount === 1 &&
      report.replacements === 1 &&
      report.caches === 2 &&
      report.totals.misses === 2
    )
  })
  run('originalFailure', (fixture, cache, observer, defer) => {
    const originalError = new Error('isolated native control')
    patchContext(
      fixture,
      'measureText',
      function () {
        throw originalError
      },
      defer
    )
    let identical = false
    try {
      pass(cache)('error-probe', label)
    } catch (actual) {
      identical = actual === originalError
    }
    const result = observer.stop()
    return (
      identical &&
      result.totals.nativeErrors === 1 &&
      result.totals.requestErrors === 1 &&
      cache.entries.size === 0
    )
  })
  run(
    'identityAndEventCaps',
    (_fixture, cache, observer) => {
      const measure = pass(cache)
      measure('cap-a', label)
      measure('cap-b', label)
      measure('cap-c', label)
      Reflect.apply(cache.clear, cache, [])
      Reflect.apply(cache.clear, cache, [])
      const result = observer.stop()
      return (
        result.totals.requests === 3 &&
        result.identities.length === 1 &&
        result.events.length === 1 &&
        result.overflow.identities > 0 &&
        result.overflow.events > 0 &&
        !result.controls.bounded
      )
    },
    undefined,
    { identities: 1, events: 1 }
  )
  run(
    'summaryCap',
    (_fixture, cache, observer) => {
      const measure = pass(cache)
      measure('cap-a', label)
      Reflect.apply(cache.clear, cache, [])
      measure('cap-a', label)
      const result = observer.stop()
      return (
        result.totals.requests === 2 &&
        result.summaries.length === 1 &&
        result.overflow.summaries > 0 &&
        !result.controls.bounded
      )
    },
    undefined,
    { summaries: 1 }
  )
  return {
    passed: Object.values(checks).every(Boolean),
    checks,
    excludedFromWorkload: true,
    seededDisposableStateOnly: true,
    limitations:
      'Isolated synthetic observer controls, not another workload, cache optimization, native timing, font-load event or heap/leak proof.'
  }
}

/** New ordered-observation control; never added to the workload collector. */
export function probeOrderedCacheTrace(createFixture: () => CacheProbeFixture) {
  const checks: Record<string, boolean> = {}
  for (const maxRecords of [262144, 2]) {
    const fixture = createFixture()
    let observer: ReturnType<typeof installCacheAccounting> | undefined
    let clean = true
    const name = maxRecords === 2 ? 'cap' : 'chronology'
    try {
      const cache = readAccountingCache(fixture.renderer)
      observer = installCacheAccounting(fixture.prototype, {}, false, {
        maxRecords
      })
      const attached = observer.attach(fixture.renderer)
      const measure = Reflect.apply(cache.createPass, cache, []) as (
        text: string,
        label: RenderLabel
      ) => unknown
      measure('ordered-probe', label)
      measure('ordered-probe', label)
      Reflect.apply(cache.clear, cache, [])
      measure('ordered-probe', label)
      const report = observer.stop(),
        ordered = report.orderedLookupTrace
      checks[name] = Boolean(
        attached &&
        ordered &&
        (maxRecords === 2
          ? ordered.records.length === 2 &&
            ordered.dropped === 3 &&
            ordered.attempts === 5 &&
            !ordered.complete
          : ordered.complete &&
            ordered.records.length === 5 &&
            ordered.records.every(
              (record, i) => record.sequence === i + 1 && record.complete
            ) &&
            ordered.records.map((record) => record.type).join(',') ===
              'cache,lookup,lookup,clear,lookup' &&
            ordered.records[1].hit === false &&
            ordered.records[2].hit === true &&
            ordered.records[4].hit === false &&
            ordered.records[1].labelGroup === 1 &&
            ordered.records[2].labelGroup === 1 &&
            ordered.records[4].labelGroup === 2 &&
            ordered.records[1].key === ordered.records[4].key &&
            ordered.records[3].generationBefore === 0 &&
            ordered.records[3].generation === 1 &&
            report.totals.lookups === 3 &&
            report.totals.hits === 1 &&
            report.totals.misses === 2)
      )
    } catch {
      checks[name] = false
    } finally {
      const result = observer?.stop()
      if (
        result &&
        (!result.restored ||
          result.cleanupErrors ||
          result.coverageErrors ||
          result.observerErrors)
      )
        clean = false
      try {
        fixture.dispose()
      } catch {
        clean = false
      }
      checks[name + 'Cleanup'] = clean
    }
  }
  return {
    passed: Object.values(checks).every(Boolean),
    checks,
    excludedFromWorkload: true
  }
}
