/** Diagnostic only: never import into a package or retain raw keys in reports. */
type Callable = (this: unknown, ...args: unknown[]) => unknown
export interface AccountingCache {
  entries: Map<string, unknown>
  units: number
  generation: number
  createPass: Callable
  readMetrics: Callable
  clear: Callable
}
const ENTRY_LIMIT = 16384,
  UNIT_LIMIT = 262144,
  KEY_LIMIT = 4096
const DEFAULT_BOUNDS = {
  summaries: 256,
  identities: 65536,
  events: 512,
  caches: 32
}
const newCounts = () => ({
  requests: 0,
  lookups: 0,
  hits: 0,
  misses: 0,
  bypassText: 0,
  bypassState: 0,
  abortedBeforeLookup: 0,
  nativeCalls: 0,
  nativeSuccess: 0,
  nativeErrors: 0,
  requestErrors: 0,
  inserts: 0,
  promotions: 0,
  evictionsEntries: 0,
  evictionsUnits: 0,
  evictionsBoth: 0,
  clears: 0,
  clearedEntries: 0,
  clearedUnits: 0,
  resetExplicit: 0,
  resetUnmount: 0,
  resetUnknown: 0,
  generationDrops: 0,
  fingerprintReuse: 0,
  fingerprintMissAfterEviction: 0,
  fingerprintRequestAfterReset: 0
})
type Counts = ReturnType<typeof newCounts>
type CountKey = keyof Counts
interface Meta {
  cache: number
  renderer: number
}
interface Summary extends Counts, Meta {
  render: number
  generation: number
  maxEntries: number
  maxUnits: number
}
interface Identity extends Meta {
  fingerprint: string
  textFingerprint: string
  stateFingerprint: string
  keyUnits: number
  prefixUnits: number
  requests: number
  lastRequest: number
  generation: number
  lastEviction: string
}
type OrderedRecord = {
  sequence: number
  type: 'cache' | 'lookup' | 'clear'
  cache: number
  renderer: number
  render: number
  generation: number
  entriesAfter: number
  unitsAfter: number
  complete: boolean
  key?: number
  fingerprint?: string
  keyUnits?: number
  hit?: boolean
  labelGroup?: number
  generationBefore?: number
  entriesBefore?: number
  unitsBefore?: number
  cause?: string
}
const MAX_ORDERED_RECORDS = 262144
interface LabelGroup {
  label: WeakRef<object>
  pass: symbol
  record: OrderedRecord
  ordinal: number
}
interface Frame {
  meta: Meta
  cache: AccountingCache
  row: Summary | undefined
  textUnits: number
  generation: number
  lookups: number
  native: number
  hit: boolean
  keyUnits: number
  inserted: boolean
  label?: object
  labelPass?: symbol
  orderedRecord?: OrderedRecord
}
function ownValue(target: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  if (!descriptor || !('value' in descriptor))
    throw new Error('Unsupported cache field descriptor')
  return descriptor.value
}
/** Explicit private-shape check: fail rather than guess after property mangling. */
export function readAccountingCache(renderer: object): AccountingCache {
  const value = ownValue(renderer, 'labelMetrics')
  if (!value || typeof value !== 'object') throw new Error('Missing live cache')
  const entries = ownValue(value, 'entries'),
    units = ownValue(value, 'units'),
    generation = ownValue(value, 'generation')
  if (
    !(entries instanceof Map) ||
    !Number.isSafeInteger(units) ||
    !Number.isSafeInteger(generation) ||
    (units as number) < 0 ||
    (units as number) > UNIT_LIMIT ||
    (generation as number) < 0 ||
    entries.size > ENTRY_LIMIT ||
    !['createPass', 'readMetrics', 'clear'].every(
      (key) => typeof Reflect.get(value, key) === 'function'
    )
  )
    throw new Error('Unsupported live cache shape')
  return value as AccountingCache
}
function fingerprint(key: string, start = 0, end = key.length): string {
  let a = 2166136261,
    b = 3339675911
  for (let i = start; i < end; i++) {
    const unit = key.charCodeAt(i)
    a = Math.imul(a ^ unit, 16777619) >>> 0
    b = Math.imul(b ^ unit, 2246822519) >>> 0
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}
function sameDescriptor(
  a: PropertyDescriptor | undefined,
  b: PropertyDescriptor | undefined
) {
  return a === undefined
    ? b === undefined
    : b !== undefined &&
        a.value === b.value &&
        a.get === b.get &&
        a.set === b.set &&
        a.writable === b.writable &&
        a.enumerable === b.enumerable &&
        a.configurable === b.configurable
}

export function installCacheAccounting(
  rendererPrototype: object,
  limits: Partial<typeof DEFAULT_BOUNDS> = {},
  allowSeededProbe = false,
  orderedTrace?: { maxRecords?: number }
) {
  const ordered =
    orderedTrace === undefined
      ? undefined
      : {
          maxRecords: orderedTrace.maxRecords ?? MAX_ORDERED_RECORDS,
          records: [] as OrderedRecord[],
          ids: new WeakMap<Identity, number>(),
          attempts: 0,
          dropped: 0,
          labelGroups: 0,
          lastLabelGroup: undefined as LabelGroup | undefined,
          invalidReasons: [] as string[],
          omittedReasons: 0
        }
  if (
    ordered &&
    (!Number.isSafeInteger(ordered.maxRecords) ||
      ordered.maxRecords < 1 ||
      ordered.maxRecords > MAX_ORDERED_RECORDS)
  )
    throw new Error('Invalid ordered lookup record bound')
  function invalidateOrder(code: string) {
    if (!ordered) return
    ordered.lastLabelGroup = undefined
    if (ordered.invalidReasons.includes(code)) return
    if (ordered.invalidReasons.length < 16) ordered.invalidReasons.push(code)
    else ordered.omittedReasons++
  }
  function appendOrder(value: Omit<OrderedRecord, 'sequence'>) {
    if (!ordered) return undefined
    ordered.attempts++
    if (ordered.records.length >= ordered.maxRecords) {
      ordered.dropped++
      invalidateOrder('record-cap')
      return undefined
    }
    const record = { sequence: ordered.attempts, ...value }
    ordered.records.push(record)
    return record
  }
  function recordLabelGroup(record: OrderedRecord, request: Frame) {
    if (!ordered) return
    const { label, labelPass } = request
    if (label === undefined || labelPass === undefined) {
      ordered.lastLabelGroup = undefined
      return
    }
    const last = ordered.lastLabelGroup
    if (
      last &&
      last.pass === labelPass &&
      last.record.sequence + 1 === record.sequence &&
      last.record.cache === record.cache &&
      last.record.render === record.render &&
      last.record.generation === record.generation &&
      last.label.deref() === label
    ) {
      record.labelGroup = last.ordinal
      last.record = record
    } else {
      const ordinal = ++ordered.labelGroups
      record.labelGroup = ordinal
      ordered.lastLabelGroup = {
        label: new WeakRef(label),
        pass: labelPass,
        record,
        ordinal
      }
    }
  }
  const bounds = { ...DEFAULT_BOUNDS, ...limits }
  for (const key of Object.keys(bounds) as (keyof typeof bounds)[])
    if (
      !Number.isSafeInteger(bounds[key]) ||
      bounds[key] < 1 ||
      bounds[key] > DEFAULT_BOUNDS[key]
    )
      throw new Error('Invalid cache accounting bound')
  const totals = newCounts(),
    summaries = new Map<string, Summary>(),
    identities = new Map<string, Identity>()
  const events: (Meta & {
    render: number
    generation: number
    type: string
    fingerprint?: string
    entries?: number
    units?: number
  })[] = []
  const overflow = { summaries: 0, identities: 0, events: 0 }
  const exampleCounts = new WeakMap<Summary, Map<string, number>>()
  const cacheIds = new WeakMap<object, Meta>(),
    rendererIds = new WeakMap<object, number>()
  const seenRendererCaches = new WeakMap<object, WeakRef<object>>()
  const restorers: (() => boolean)[] = []
  let cacheSequence = 0,
    rendererSequence = 0,
    renderSequence = 0,
    activeRender = 0,
    reason = 'unknown',
    reasonRenderer = 0,
    examplesSkipped = 0,
    frame: Frame | undefined,
    stopped = false,
    restored = false,
    cleanupErrors = 0,
    coverageErrors = 0,
    failureCodesOmitted = 0,
    observerErrors = 0,
    replacements = 0,
    digest = 2166136261
  let finalReport: ReturnType<typeof report> | undefined
  const failureCodes: string[] = []
  function fail(code: string) {
    invalidateOrder('accounting-coverage')
    coverageErrors++
    if (!failureCodes.includes(code)) {
      if (failureCodes.length < 16) failureCodes.push(code)
      else failureCodesOmitted++
    }
  }
  function observe(work: () => void) {
    if (stopped) return
    try {
      work()
    } catch {
      invalidateOrder('observer-error')
      observerErrors++
    }
  }
  function row(meta: Meta, cache: AccountingCache) {
    const key = `${activeRender}:${meta.cache}:${cache.generation}`
    let value = summaries.get(key)
    if (!value) {
      if (summaries.size >= bounds.summaries) {
        overflow.summaries++
        return undefined
      }
      value = {
        ...newCounts(),
        ...meta,
        render: activeRender,
        generation: cache.generation,
        maxEntries: cache.entries.size,
        maxUnits: cache.units
      }
      summaries.set(key, value)
    }
    return value
  }
  function add(key: CountKey, r: Summary | undefined, amount = 1) {
    totals[key] += amount
    if (r) r[key] += amount
  }
  function occupancy(cache: AccountingCache, r: Summary | undefined) {
    if (
      cache.units < 0 ||
      cache.units > UNIT_LIMIT ||
      cache.entries.size > ENTRY_LIMIT
    )
      fail('cache-budget')
    if (r) {
      r.maxEntries = Math.max(r.maxEntries, cache.entries.size)
      r.maxUnits = Math.max(r.maxUnits, cache.units)
    }
  }
  function event(
    meta: Meta,
    cache: AccountingCache,
    type: string,
    hash?: string
  ) {
    const summary = row(meta, cache)
    if (!summary) return
    let counts = exampleCounts.get(summary)
    if (!counts) {
      counts = new Map()
      exampleCounts.set(summary, counts)
    }
    const count = counts.get(type) ?? 0
    // Illustrative examples, not an all-event stream: first two per type/summary.
    if (count >= 2) {
      examplesSkipped++
      return
    }
    counts.set(type, count + 1)
    if (events.length >= bounds.events) {
      overflow.events++
      return
    }
    events.push({
      ...meta,
      render: activeRender,
      generation: cache.generation,
      type,
      ...(hash ? { fingerprint: hash } : {}),
      entries: cache.entries.size,
      units: cache.units
    })
  }
  function identity(
    meta: Meta,
    key: string,
    cache: AccountingCache,
    prefixUnits: number,
    create: boolean
  ) {
    const hash = fingerprint(key),
      id = `${meta.cache}:${hash}:${key.length}`
    let value = identities.get(id)
    if (!value && create) {
      if (identities.size >= bounds.identities) overflow.identities++
      else {
        value = {
          ...meta,
          fingerprint: hash,
          textFingerprint: fingerprint(key, prefixUnits),
          stateFingerprint: fingerprint(key, 0, prefixUnits),
          keyUnits: key.length,
          prefixUnits,
          requests: 0,
          lastRequest: 0,
          generation: cache.generation,
          lastEviction: ''
        }
        identities.set(id, value)
        ordered?.ids.set(value, identities.size)
      }
    }
    if (
      ordered &&
      value &&
      create &&
      (value.prefixUnits !== prefixUnits ||
        value.textFingerprint !== fingerprint(key, prefixUnits) ||
        value.stateFingerprint !== fingerprint(key, 0, prefixUnits))
    )
      invalidateOrder('fingerprint-metadata-conflict')
    return { hash, value }
  }
  function patch(
    target: object,
    key: string,
    wrap: (original: Callable) => Callable
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key)
    const original = Reflect.get(target, key)
    if (typeof original !== 'function' || descriptor?.get || descriptor?.set)
      throw new Error('Unsupported cache accounting method')
    const ref = new WeakRef(target)
    const wrapped = wrap(original as Callable)
    Object.defineProperty(target, key, {
      ...descriptor,
      configurable: descriptor?.configurable ?? true,
      writable: descriptor?.writable ?? true,
      value: wrapped
    })
    restorers.push(() => {
      const live = ref.deref()
      if (!live) return true
      if (descriptor) Object.defineProperty(live, key, descriptor)
      else if (!Reflect.deleteProperty(live, key)) return false
      return sameDescriptor(
        descriptor,
        Object.getOwnPropertyDescriptor(live, key)
      )
    })
  }
  function restoreFrom(index: number) {
    for (const restore of restorers.splice(index).reverse()) {
      try {
        if (!restore()) {
          restored = false
          cleanupErrors++
        }
      } catch {
        restored = false
        cleanupErrors++
      }
    }
  }
  function attach(renderer: object): boolean {
    if (stopped) return false
    const mark = restorers.length
    try {
      const cache = readAccountingCache(renderer)
      if (cacheIds.has(cache)) return true
      if (cacheSequence >= bounds.caches) {
        fail('cache-attachment-cap')
        return false
      }
      if (
        !allowSeededProbe &&
        (cache.entries.size !== 0 || cache.units !== 0)
      ) {
        fail('initial-cache-not-empty')
        return false
      }
      let rendererId = rendererIds.get(renderer)
      if (rendererId === undefined) {
        rendererId = ++rendererSequence
        rendererIds.set(renderer, rendererId)
      }
      const previous = seenRendererCaches.get(renderer)?.deref()
      if (previous && previous !== cache) replacements++
      const meta = { cache: ++cacheSequence, renderer: rendererId },
        ref = new WeakRef(cache)
      // Only this cache's own Map is patched; never Map.prototype.
      for (const name of ['get', 'delete', 'set']) {
        if (
          Object.hasOwn(cache.entries, name) ||
          Reflect.get(cache.entries, name) !== Reflect.get(Map.prototype, name)
        )
          throw new Error('Unexpected private map methods')
      }
      patch(
        cache.entries,
        'get',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            observe(() => {
              const current = ref.deref(),
                f = frame
              if (
                !current ||
                !f ||
                f.cache !== current ||
                typeof args[0] !== 'string'
              ) {
                fail('unscoped-get')
                return
              }
              f.lookups++
              f.hit = Boolean(result)
              f.keyUnits = args[0].length
              if (f.lookups !== 1 || f.keyUnits > KEY_LIMIT)
                fail('lookup-shape')
              add('lookups', f.row)
              add(f.hit ? 'hits' : 'misses', f.row)
              const item = identity(
                meta,
                args[0],
                current,
                f.keyUnits - f.textUnits,
                true
              )
              digest =
                Math.imul(
                  digest ^ parseInt(item.hash.slice(0, 8), 16),
                  16777619
                ) >>> 0
              if (ordered) {
                const key = item.value && ordered.ids.get(item.value)
                if (!key) invalidateOrder('identity-unavailable')
                else {
                  f.orderedRecord = appendOrder({
                    type: 'lookup',
                    ...meta,
                    render: f.row?.render ?? activeRender,
                    generation: current.generation,
                    key,
                    fingerprint: item.hash,
                    keyUnits: f.keyUnits,
                    hit: f.hit,
                    entriesAfter: -1,
                    unitsAfter: -1,
                    complete: false
                  })
                  if (f.orderedRecord) recordLabelGroup(f.orderedRecord, f)
                }
              }
              if (item.value) {
                if (item.value.requests) {
                  add('fingerprintReuse', f.row)
                  if (item.value.generation !== current.generation)
                    add('fingerprintRequestAfterReset', f.row)
                  else if (!f.hit && item.value.lastEviction) {
                    add('fingerprintMissAfterEviction', f.row)
                    event(
                      meta,
                      current,
                      'fingerprint-miss-after-' + item.value.lastEviction,
                      item.hash
                    )
                  }
                }
                item.value.requests++
                item.value.lastRequest = totals.requests
                item.value.generation = current.generation
                item.value.lastEviction = ''
              }
            })
            return result
          }
      )
      patch(
        cache.entries,
        'delete',
        (original) =>
          function (...args) {
            observe(() => {
              const current = ref.deref(),
                f = frame
              if (
                !current ||
                !f ||
                f.cache !== current ||
                typeof args[0] !== 'string'
              ) {
                fail('unscoped-delete')
                return
              }
              if (f.hit) return // Hit promotion is counted once, at set.
              const byEntries = current.entries.size >= ENTRY_LIMIT,
                byUnits = current.units + f.keyUnits > UNIT_LIMIT
              if (!f.native || (!byEntries && !byUnits)) {
                fail('unexpected-delete')
                return
              }
              const cause =
                byEntries && byUnits ? 'both' : byEntries ? 'entries' : 'units'
              add(
                cause === 'both'
                  ? 'evictionsBoth'
                  : cause === 'entries'
                    ? 'evictionsEntries'
                    : 'evictionsUnits',
                f.row
              )
              const item = identity(meta, args[0], current, 0, false)
              if (item.value) {
                item.value.lastEviction = cause
                item.value.generation = current.generation
              }
              event(meta, current, 'evict-' + cause, item.hash)
            })
            return Reflect.apply(original, this, args)
          }
      )
      patch(
        cache.entries,
        'set',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            observe(() => {
              const current = ref.deref(),
                f = frame
              if (!current || !f || f.cache !== current) {
                fail('unscoped-set')
                return
              }
              add(f.hit ? 'promotions' : 'inserts', f.row)
              if (!f.hit) f.inserted = true
            })
            return result
          }
      )
      patch(
        cache,
        'readMetrics',
        (original) =>
          function (...args) {
            const f = frame
            observe(() => {
              if (!f || f.cache !== this) {
                fail('unscoped-native')
                return
              }
              f.native++
              add('nativeCalls', f.row)
            })
            try {
              const result = Reflect.apply(original, this, args)
              observe(() => {
                if (f && f.cache === this) add('nativeSuccess', f.row)
              })
              return result
            } catch (error) {
              observe(() => {
                if (f && f.cache === this) add('nativeErrors', f.row)
              })
              throw error
            }
          }
      )
      patch(
        cache,
        'clear',
        (original) =>
          function (...args) {
            const current = this as AccountingCache
            let generation = 0,
              entries = 0,
              units = 0
            observe(() => {
              if (frame) invalidateOrder('clear-during-request')
              generation = current.generation
              entries = current.entries.size
              units = current.units
            })
            const result = Reflect.apply(original, this, args)
            observe(() => {
              const r = row(meta, current),
                cause = reasonRenderer === meta.renderer ? reason : 'unknown'
              add('clears', r)
              add('clearedEntries', r, entries)
              add('clearedUnits', r, units)
              add(
                cause === 'explicit'
                  ? 'resetExplicit'
                  : cause === 'unmount'
                    ? 'resetUnmount'
                    : 'resetUnknown',
                r
              )
              if (
                current.generation !== generation + 1 ||
                current.units !== 0 ||
                current.entries.size !== 0
              )
                fail('clear-shape')
              event(meta, current, 'clear-' + cause)
              appendOrder({
                type: 'clear',
                ...meta,
                render: activeRender,
                generation: current.generation,
                generationBefore: generation,
                entriesBefore: entries,
                unitsBefore: units,
                cause,
                entriesAfter: current.entries.size,
                unitsAfter: current.units,
                complete: true
              })
            })
            return result
          }
      )
      patch(
        cache,
        'createPass',
        (original) =>
          function (...args) {
            const pass = Reflect.apply(original, this, args)
            if (stopped) return pass
            if (typeof pass !== 'function') {
              observe(() => fail('pass-shape'))
              return pass
            }
            const labelPass = ordered ? Symbol() : undefined
            return function (this: unknown, ...values: unknown[]) {
              if (stopped) return Reflect.apply(pass, this, values)
              const current = ref.deref(),
                previousFrame = frame
              let request: Frame | undefined,
                failed = false
              observe(() => {
                if (!current || typeof values[0] !== 'string') {
                  fail('request-shape')
                  return
                }
                if (previousFrame) invalidateOrder('reentrant-request')
                const label = values[1]
                request = {
                  meta,
                  cache: current,
                  row: row(meta, current),
                  textUnits: values[0].length,
                  generation: current.generation,
                  lookups: 0,
                  native: 0,
                  hit: false,
                  keyUnits: 0,
                  inserted: false,
                  ...(labelPass &&
                  !previousFrame &&
                  label !== null &&
                  typeof label === 'object'
                    ? { label, labelPass }
                    : {})
                }
                frame = request
                add('requests', request.row)
              })
              try {
                return Reflect.apply(pass, this, values)
              } catch (error) {
                failed = true
                observe(() => {
                  invalidateOrder('request-error')
                  if (request) add('requestErrors', request.row)
                })
                throw error
              } finally {
                observe(() => {
                  if (!request || !current) return
                  if (!request.lookups) {
                    if (request.native)
                      add(
                        request.textUnits > KEY_LIMIT
                          ? 'bypassText'
                          : 'bypassState',
                        request.row
                      )
                    else {
                      add('abortedBeforeLookup', request.row)
                      if (!failed) fail('unaccounted-request')
                    }
                  }
                  if (request.native > 1) fail('multiple-native-per-request')
                  if (
                    !failed &&
                    request.lookups &&
                    !request.hit &&
                    !request.inserted &&
                    request.generation !== current.generation
                  )
                    add('generationDrops', request.row)
                  occupancy(current, request.row)
                  if (ordered) {
                    if (request.lookups !== 1 || !request.orderedRecord)
                      invalidateOrder('missing-keyed-request')
                    if (request.generation !== current.generation)
                      invalidateOrder('generation-change-during-request')
                    if (request.orderedRecord) {
                      request.orderedRecord.entriesAfter = current.entries.size
                      request.orderedRecord.unitsAfter = current.units
                      request.orderedRecord.complete =
                        !failed && request.generation === current.generation
                    }
                  }
                })
                frame = stopped ? undefined : previousFrame
              }
            }
          }
      )
      cacheIds.set(cache, meta)
      seenRendererCaches.set(renderer, new WeakRef(cache))
      occupancy(cache, row(meta, cache))
      if (cache.entries.size || cache.units)
        invalidateOrder('nonempty-initial-cache')
      appendOrder({
        type: 'cache',
        ...meta,
        render: activeRender,
        generation: cache.generation,
        entriesAfter: cache.entries.size,
        unitsAfter: cache.units,
        complete: true
      })
      return true
    } catch {
      fail('cache-attachment')
      restoreFrom(mark)
      return false
    }
  }
  function verify(renderer: object) {
    observe(() => {
      try {
        const cache = readAccountingCache(renderer)
        if (!cacheIds.has(cache)) {
          fail('unattached-cache-at-use')
          attach(renderer)
        }
      } catch {
        fail('missing-private-cache-at-use')
      }
    })
  }
  function report() {
    const partition =
      totals.hits +
      totals.misses +
      totals.bypassText +
      totals.bypassState +
      totals.abortedBeforeLookup
    const orderComplete =
      !ordered ||
      (ordered.invalidReasons.length === 0 &&
        ordered.omittedReasons === 0 &&
        ordered.dropped === 0 &&
        ordered.records.every((record) => record.complete) &&
        Object.values(overflow).every((value) => value === 0) &&
        coverageErrors === 0 &&
        observerErrors === 0 &&
        restored &&
        cleanupErrors === 0 &&
        totals.requests === totals.lookups &&
        totals.nativeErrors === 0 &&
        totals.requestErrors === 0 &&
        totals.generationDrops === 0)
    return {
      ...(ordered
        ? {
            orderedLookupTrace: {
              schema: 'graphora-cache-ordered-lookups-v1',
              enabled: true,
              maxRecords: ordered.maxRecords,
              records: [...ordered.records],
              attempts: ordered.attempts,
              dropped: ordered.dropped,
              invalidReasons: [...ordered.invalidReasons],
              omittedReasons: ordered.omittedReasons,
              complete: orderComplete,
              identityQualification:
                'Key IDs reference accounting.identities insertion order (one-based); fingerprint+length classes are collision-qualified, not mathematical raw-key identity.',
              labelGroupQualification:
                'Optional ordinals identify contiguous lookups supplied the same object in the label argument within one measured pass, render, cache and generation. Argument identity alone cannot establish a native layout invocation.',
              scope:
                'Cold observed live caches; keyed nonreentrant successful requests and out-of-request clears only. No scratch/export caches or timing acceptance.'
            }
          }
        : {}),
      enabled: true,
      totals: { ...totals },
      summaries: [...summaries.values()].map((value) => ({ ...value })),
      identities: [...identities.values()].map((value) => ({ ...value })),
      events: events.map((value) => ({ ...value })),
      examplePolicy:
        'First two events per type/render/cache/generation summary; examples are not a full event stream.',
      examplesSkipped,
      bounds: { ...bounds },
      overflow: { ...overflow },
      coverageErrors,
      observerErrors,
      failureCodes: [...failureCodes],
      failureCodesOmitted,
      restored,
      cleanupErrors,
      replacements,
      caches: cacheSequence,
      renderers: rendererSequence,
      lookupFingerprintDigest: digest.toString(16).padStart(8, '0'),
      lookupFingerprintDigestRecords: totals.lookups,
      lookupHitFraction: totals.lookups ? totals.hits / totals.lookups : null,
      allRequestServedFromCacheFraction: totals.requests
        ? totals.hits / totals.requests
        : null,
      fingerprintsAreExactIdentity: false,
      limitations:
        'Live renderer caches only; scratch/export caches excluded. Fingerprints/digest cover keyed lookups; bypasses have counts only. Distinct fingerprints are lower bounds on distinct keys per cache; fingerprint reuse is not mathematical identity. Caps further limit reuse/working-set conclusions. No timing, CPU, speed or heap/leak acceptance.',
      controls: {
        ...(ordered ? { orderedTraceComplete: orderComplete } : {}),
        covered: coverageErrors === 0,
        observerClean: observerErrors === 0,
        bounded: Object.values(overflow).every((value) => value === 0),
        active:
          totals.requests > 0 && totals.lookups > 0 && totals.nativeCalls > 0,
        accounted:
          partition === totals.requests &&
          totals.lookups === totals.hits + totals.misses,
        restored: restored && cleanupErrors === 0
      }
    }
  }
  function stop() {
    if (!finalReport) {
      if (frame) fail('stopped-during-request')
      stopped = true
      restored = cleanupErrors === 0
      restoreFrom(0)
      frame = undefined
      if (ordered) ordered.lastLabelGroup = undefined
      finalReport = report()
      // No strong restoration targets remain; identity tables have weak keys.
    }
    return finalReport
  }
  try {
    patch(
      rendererPrototype,
      'mount',
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args)
          observe(() => {
            attach(this as object)
          })
          return result
        }
    )
    for (const name of ['render', 'pickLabel'])
      patch(
        rendererPrototype,
        name,
        (original) =>
          function (...args) {
            if (stopped) return Reflect.apply(original, this, args)
            verify(this as object)
            const previous = activeRender
            if (name === 'render') activeRender = ++renderSequence
            try {
              return Reflect.apply(original, this, args)
            } finally {
              activeRender = previous
            }
          }
      )
    for (const [name, scope] of [
      ['invalidateLabels', 'explicit'],
      ['unmount', 'unmount']
    ])
      patch(
        rendererPrototype,
        name,
        (original) =>
          function (...args) {
            const previous = reason,
              previousRenderer = reasonRenderer
            reason = scope
            reasonRenderer = rendererIds.get(this as object) ?? 0
            try {
              return Reflect.apply(original, this, args)
            } finally {
              reason = previous
              reasonRenderer = previousRenderer
            }
          }
      )
  } catch (error) {
    stop()
    throw error
  }
  return { attach, stop }
}
