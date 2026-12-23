// Offline only. Check the strict-LRU reconstruction against observed counters.
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  readSync
} from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { TextDecoder } from 'node:util'

const MAX_RECORDS = 262144,
  MAX_IDENTITIES = 65536,
  MAX_SUMMARIES = 256
const MAX_INPUT_BYTES = 128 * 1024 * 1024
const MAX_DRIVER_ROWS = 8
const ENTRY_LIMIT = 16384,
  UNIT_LIMIT = 262144,
  KEY_LIMIT = 4096
export const REPLAY_COUNTERS = [
  'requests',
  'lookups',
  'hits',
  'misses',
  'bypassText',
  'bypassState',
  'abortedBeforeLookup',
  'nativeCalls',
  'nativeSuccess',
  'nativeErrors',
  'requestErrors',
  'inserts',
  'promotions',
  'evictionsEntries',
  'evictionsUnits',
  'evictionsBoth',
  'clears',
  'clearedEntries',
  'clearedUnits',
  'resetExplicit',
  'resetUnmount',
  'resetUnknown',
  'generationDrops',
  'fingerprintReuse',
  'fingerprintMissAfterEviction',
  'fingerprintRequestAfterReset'
]
const counts = () => Object.fromEntries(REPLAY_COUNTERS.map((key) => [key, 0]))
const check = (condition, message) => {
  if (!condition) throw new Error(message)
}
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= min && value <= max
const hash = (value) =>
  typeof value === 'string' && /^[0-9a-f]{16}$/.test(value)
const rowKey = (row) => `${row.render}:${row.cache}:${row.generation}`
const renderRelation = (before, after) =>
  before === 0 || after === 0
    ? 'outsideRender'
    : before === after
      ? 'sameRender'
      : 'crossRender'
const relations = () => ({ sameRender: 0, crossRender: 0, outsideRender: 0 })

/** Pure bounded replay, exported for small deterministic sequence/failure checks. */
export function replayCacheLookups(accounting) {
  const trace = accounting?.orderedLookupTrace
  check(
    trace?.schema === 'graphora-cache-ordered-lookups-v1',
    'Missing ordered lookup trace; old aggregate/digest evidence cannot reconstruct order'
  )
  check(
    trace.enabled === true && trace.complete === true,
    'Ordered lookup trace is ineligible/incomplete'
  )
  check(
    integer(trace.maxRecords, 1, MAX_RECORDS) &&
      Array.isArray(trace.records) &&
      trace.records.length <= trace.maxRecords,
    'Ordered record bound exceeded'
  )
  check(
    trace.dropped === 0 &&
      trace.omittedReasons === 0 &&
      Array.isArray(trace.invalidReasons) &&
      trace.invalidReasons.length === 0 &&
      trace.attempts === trace.records.length,
    'Ordered chronology is saturated or invalid'
  )
  check(
    accounting.enabled === true &&
      accounting.restored === true &&
      accounting.cleanupErrors === 0 &&
      accounting.coverageErrors === 0 &&
      accounting.observerErrors === 0,
    'Accounting coverage/cleanup failed'
  )
  check(
    [
      'covered',
      'observerClean',
      'bounded',
      'active',
      'accounted',
      'restored',
      'orderedTraceComplete'
    ].every((key) => accounting.controls?.[key] === true),
    'Accounting controls failed'
  )
  check(
    ['identities', 'summaries', 'events'].every(
      (key) => accounting.overflow?.[key] === 0
    ),
    'Accounting identity/summary/example coverage saturated'
  )
  check(
    Array.isArray(accounting.identities) &&
      accounting.identities.length > 0 &&
      accounting.identities.length <= MAX_IDENTITIES,
    'Identity bound invalid'
  )
  check(
    Array.isArray(accounting.summaries) &&
      accounting.summaries.length > 0 &&
      accounting.summaries.length <= MAX_SUMMARIES,
    'Summary bound invalid'
  )
  const identities = accounting.identities,
    classes = new Set(),
    identityRequests = new Uint32Array(identities.length)
  for (const identity of identities) {
    check(
      integer(identity.cache, 1, 32) &&
        integer(identity.renderer, 1, 32) &&
        hash(identity.fingerprint) &&
        integer(identity.keyUnits, 1, KEY_LIMIT) &&
        integer(identity.prefixUnits, 0, identity.keyUnits) &&
        hash(identity.textFingerprint) &&
        hash(identity.stateFingerprint) &&
        integer(identity.requests, 1, MAX_RECORDS),
      'Malformed fingerprint identity'
    )
    const key = `${identity.cache}:${identity.fingerprint}:${identity.keyUnits}`
    check(!classes.has(key), 'Duplicate fingerprint identity class')
    classes.add(key)
  }
  const totals = counts(),
    rows = new Map(),
    caches = new Map(),
    generationCounts = new Map()
  const history = new Map(),
    causalRows = new Map()
  const causal = {
    reconstructedEvictionRender: relations(),
    previousRequestRender: relations()
  }
  let digest = 2166136261,
    lookupCount = 0
  function row(record) {
    const key = rowKey(record)
    let value = rows.get(key)
    if (!value) {
      check(rows.size < MAX_SUMMARIES, 'Replay summary bound exceeded')
      value = {
        ...counts(),
        render: record.render,
        cache: record.cache,
        renderer: record.renderer,
        generation: record.generation,
        maxEntries: 0,
        maxUnits: 0
      }
      rows.set(key, value)
    }
    check(
      value.renderer === record.renderer,
      'Renderer identity changed within summary'
    )
    return value
  }
  function add(target, key, amount = 1) {
    target[key] += amount
    totals[key] += amount
  }
  function occupancy(target, cache) {
    target.maxEntries = Math.max(target.maxEntries, cache.entries.size)
    target.maxUnits = Math.max(target.maxUnits, cache.units)
  }
  function post(record, cache) {
    check(
      record.entriesAfter === cache.entries.size &&
        record.unitsAfter === cache.units,
      'Strict LRU occupancy mismatch'
    )
  }
  for (let i = 0; i < trace.records.length; i++) {
    const record = trace.records[i]
    check(
      record &&
        record.sequence === i + 1 &&
        record.complete === true &&
        integer(record.render) &&
        integer(record.cache, 1, 32) &&
        integer(record.renderer, 1, 32) &&
        integer(record.generation, 0, MAX_RECORDS) &&
        integer(record.entriesAfter, 0, ENTRY_LIMIT) &&
        integer(record.unitsAfter, 0, UNIT_LIMIT),
      'Malformed/incomplete ordered record'
    )
    if (record.type === 'cache') {
      check(
        !caches.has(record.cache) &&
          caches.size < 32 &&
          record.entriesAfter === 0 &&
          record.unitsAfter === 0,
        'Cache attachment is not uniquely cold'
      )
      const cache = {
        renderer: record.renderer,
        generation: record.generation,
        entries: new Map(),
        units: 0
      }
      caches.set(record.cache, cache)
      row(record)
      continue
    }
    const cache = caches.get(record.cache)
    check(
      cache && cache.renderer === record.renderer,
      'Lookup/clear precedes cache attachment'
    )
    if (record.type === 'clear') {
      check(
        record.generationBefore === cache.generation &&
          record.generation === cache.generation + 1 &&
          record.entriesBefore === cache.entries.size &&
          record.unitsBefore === cache.units &&
          ['explicit', 'unmount', 'unknown'].includes(record.cause),
        'Clear chronology/occupancy mismatch'
      )
      const target = row(record)
      add(target, 'clears')
      add(target, 'clearedEntries', cache.entries.size)
      add(target, 'clearedUnits', cache.units)
      add(
        target,
        record.cause === 'explicit'
          ? 'resetExplicit'
          : record.cause === 'unmount'
            ? 'resetUnmount'
            : 'resetUnknown'
      )
      cache.entries.clear()
      cache.units = 0
      cache.generation = record.generation
      post(record, cache)
      occupancy(target, cache)
      continue
    }
    check(
      record.type === 'lookup' &&
        record.generation === cache.generation &&
        integer(record.key, 1, identities.length) &&
        typeof record.hit === 'boolean',
      'Unsupported record or lookup generation/order'
    )
    const identity = identities[record.key - 1]
    check(
      identity.cache === record.cache &&
        identity.renderer === record.renderer &&
        identity.fingerprint === record.fingerprint &&
        identity.keyUnits === record.keyUnits,
      'Lookup identity/key-unit mismatch'
    )
    identityRequests[record.key - 1]++
    const target = row(record),
      replayHit = cache.entries.has(record.key)
    occupancy(target, cache)
    check(replayHit === record.hit, 'Strict LRU hit/miss mismatch')
    add(target, 'requests')
    add(target, 'lookups')
    add(target, replayHit ? 'hits' : 'misses')
    lookupCount++
    digest =
      Math.imul(
        digest ^ parseInt(record.fingerprint.slice(0, 8), 16),
        16777619
      ) >>> 0
    const generationKey = `${record.cache}:${record.generation}`
    generationCounts.set(
      generationKey,
      (generationCounts.get(generationKey) ?? 0) + 1
    )
    const old = history.get(record.key)
    if (old) {
      add(target, 'fingerprintReuse')
      if (old.generation !== record.generation)
        add(target, 'fingerprintRequestAfterReset')
      else if (!replayHit && old.eviction) {
        add(target, 'fingerprintMissAfterEviction')
        let perRow = causalRows.get(rowKey(record))
        if (!perRow) {
          perRow = {
            render: record.render,
            cache: record.cache,
            generation: record.generation,
            reconstructedEvictionRender: relations(),
            previousRequestRender: relations()
          }
          causalRows.set(rowKey(record), perRow)
        }
        const fromEviction = renderRelation(old.eviction.render, record.render),
          fromRequest = renderRelation(old.render, record.render)
        causal.reconstructedEvictionRender[fromEviction]++
        causal.previousRequestRender[fromRequest]++
        perRow.reconstructedEvictionRender[fromEviction]++
        perRow.previousRequestRender[fromRequest]++
      }
    }
    history.set(record.key, {
      generation: record.generation,
      render: record.render,
      eviction: null
    })
    if (replayHit) {
      cache.entries.delete(record.key)
      cache.entries.set(record.key, record.keyUnits)
      add(target, 'promotions')
    } else {
      add(target, 'nativeCalls')
      add(target, 'nativeSuccess')
      add(target, 'inserts')
      while (
        cache.entries.size >= ENTRY_LIMIT ||
        cache.units + record.keyUnits > UNIT_LIMIT
      ) {
        const byEntries = cache.entries.size >= ENTRY_LIMIT,
          byUnits = cache.units + record.keyUnits > UNIT_LIMIT
        const oldest = cache.entries.keys().next().value
        check(oldest !== undefined, 'LRU eviction has no victim')
        add(
          target,
          byEntries && byUnits
            ? 'evictionsBoth'
            : byEntries
              ? 'evictionsEntries'
              : 'evictionsUnits'
        )
        history.get(oldest).eviction = { render: record.render }
        cache.units -= cache.entries.get(oldest)
        cache.entries.delete(oldest)
      }
      cache.entries.set(record.key, record.keyUnits)
      cache.units += record.keyUnits
    }
    post(record, cache)
    occupancy(target, cache)
  }
  check(
    lookupCount > 0 &&
      accounting.lookupFingerprintDigestRecords === lookupCount &&
      accounting.lookupFingerprintDigest ===
        digest.toString(16).padStart(8, '0'),
    'Lookup chronology count/digest mismatch'
  )
  for (let i = 0; i < identities.length; i++)
    check(
      identityRequests[i] === identities[i].requests,
      'Incomplete identity request coverage'
    )
  function compare(actual, expected, label) {
    for (const name of REPLAY_COUNTERS)
      check(
        integer(expected?.[name]) && actual[name] === expected[name],
        `Strict LRU ${label} counter mismatch: ${name}`
      )
  }
  compare(totals, accounting.totals, 'total')
  check(
    rows.size === accounting.summaries.length,
    'Strict LRU summary count mismatch'
  )
  const observedRows = new Set()
  for (const expected of accounting.summaries) {
    const key = rowKey(expected),
      actual = rows.get(key)
    check(
      !observedRows.has(key) && actual && actual.renderer === expected.renderer,
      'Duplicate/missing observed summary'
    )
    observedRows.add(key)
    compare(actual, expected, 'per-summary')
    check(
      actual.maxEntries === expected.maxEntries &&
        actual.maxUnits === expected.maxUnits,
      'Strict LRU per-summary occupancy mismatch'
    )
  }
  check(caches.size === accounting.caches, 'Strict LRU cache count mismatch')
  // Interpret reuse after recorded outcomes, counters and occupancy agree.
  const reuse = reuseDistances(trace.records, identities, generationCounts)
  const perRender = new Map()
  for (const summary of rows.values()) {
    let aggregate = perRender.get(summary.render)
    if (!aggregate) {
      aggregate = {
        ...counts(),
        render: summary.render,
        maxEntriesPerCache: 0,
        maxUnitsPerCache: 0
      }
      perRender.set(summary.render, aggregate)
    }
    for (const name of REPLAY_COUNTERS) aggregate[name] += summary[name]
    aggregate.maxEntriesPerCache = Math.max(
      aggregate.maxEntriesPerCache,
      summary.maxEntries
    )
    aggregate.maxUnitsPerCache = Math.max(
      aggregate.maxUnitsPerCache,
      summary.maxUnits
    )
  }
  return {
    kind: 'offline-strict-lru-cache-replay',
    matchesRecordedBaseline: true,
    limits: {
      entries: ENTRY_LIMIT,
      utf16KeyUnits: UNIT_LIMIT,
      singleKeyUnits: KEY_LIMIT,
      orderedRecords: MAX_RECORDS
    },
    records: trace.records.length,
    lookupCount,
    fingerprintClasses: identities.length,
    totals,
    occupancy: {
      maxEntriesPerCache: Math.max(
        ...[...rows.values()].map((value) => value.maxEntries)
      ),
      maxUnitsPerCache: Math.max(
        ...[...rows.values()].map((value) => value.maxUnits)
      ),
      finalEntriesAcrossObservedCaches: [...caches.values()].reduce(
        (sum, value) => sum + value.entries.size,
        0
      ),
      finalUnitsAcrossObservedCaches: [...caches.values()].reduce(
        (sum, value) => sum + value.units,
        0
      )
    },
    perRender: [...perRender.values()],
    summaries: [...rows.values()],
    evictionRerequests: { ...causal, perSummary: [...causalRows.values()] },
    reuse,
    limitations:
      'Identity is scoped to collision-qualified fingerprint+length classes. Recorded outcomes, counters and occupancy constrain the strict-LRU model. Eviction victims and their render attribution are reconstructed by that model without independent victim-order evidence. Live observed cold caches only. Clear resets reuse stacks. No alternative policy/capacity simulation, timing, CPU, speed, heap/leak or production acceptance.'
  }
}

function reuseDistances(records, identities, generationCounts) {
  const upperBounds = Array.from({ length: 33 }, (_, i) =>
    i === 0 ? 0 : 2 ** i - 1
  )
  const histogram = () => ({
    all: Array(33).fill(0),
    hits: Array(33).fill(0),
    misses: Array(33).fill(0)
  })
  const distinctKeys = histogram(),
    utf16KeyUnits = histogram(),
    cold = { all: 0, hits: 0, misses: 0 },
    stacks = new Map()
  const bucket = (value) => (value === 0 ? 0 : Math.floor(Math.log2(value)) + 1)
  function stack(record) {
    const size =
      generationCounts.get(`${record.cache}:${record.generation}`) ?? 0
    return {
      generation: record.generation,
      position: 0,
      latest: new Map(),
      counts: new Float64Array(size + 1),
      units: new Float64Array(size + 1)
    }
  }
  function update(tree, index, delta) {
    for (let i = index; i < tree.length; i += i & -i) tree[i] += delta
  }
  function prefix(tree, index) {
    let sum = 0
    for (let i = index; i > 0; i -= i & -i) sum += tree[i]
    return sum
  }
  for (const record of records) {
    if (record.type === 'cache' || record.type === 'clear') {
      stacks.set(record.cache, stack(record))
      continue
    }
    const current = stacks.get(record.cache),
      previous = current.latest.get(record.key),
      outcome = record.hit ? 'hits' : 'misses'
    if (previous === undefined) {
      cold.all++
      cold[outcome]++
    } else {
      const keyDistance =
        prefix(current.counts, current.position) -
        prefix(current.counts, previous)
      const unitDistance =
        prefix(current.units, current.position) -
        prefix(current.units, previous)
      const kb = bucket(keyDistance),
        ub = bucket(unitDistance)
      check(kb < 33 && ub < 33, 'Reuse distance histogram bound exceeded')
      distinctKeys.all[kb]++
      distinctKeys[outcome][kb]++
      utf16KeyUnits.all[ub]++
      utf16KeyUnits[outcome][ub]++
      update(current.counts, previous, -1)
      update(current.units, previous, -identities[record.key - 1].keyUnits)
    }
    const next = ++current.position
    update(current.counts, next, 1)
    update(current.units, next, identities[record.key - 1].keyUnits)
    current.latest.set(record.key, next)
  }
  return {
    definition:
      'Other distinct latest-reference keys since the previous same-cache/generation lookup; requested key excluded, evicted keys included. UTF-16 distance sums complete key units once per such key.',
    upperBounds,
    cold,
    distinctKeys,
    utf16KeyUnits,
    complexity:
      'O(records log records), total Fenwick allocation O(records), bounded identities; no all-pairs scan.'
  }
}

function readRawDriverFile(rawFile) {
  const fd = openSync(rawFile, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    check(stat.isFile(), 'Raw input must be a regular file')
    check(stat.size <= MAX_INPUT_BYTES, 'Raw input exceeds 128 MiB bound')
    // Read at most one byte beyond the checked size to detect concurrent growth.
    const buffer = Buffer.alloc(stat.size + 1)
    let read = 0
    while (read < buffer.length) {
      const bytes = readSync(fd, buffer, read, buffer.length - read, null)
      if (!bytes) break
      read += bytes
    }
    check(read <= MAX_INPUT_BYTES, 'Raw input exceeds 128 MiB bound')
    check(read === stat.size, 'Raw input size changed while reading')
    return new TextDecoder('utf-8', { fatal: true }).decode(
      buffer.subarray(0, read)
    )
  } finally {
    closeSync(fd)
  }
}

export function replayCacheDriverFile(rawFile) {
  const lines = readRawDriverFile(rawFile)
    .trim()
    .split('\n', MAX_DRIVER_ROWS + 1)
  check(lines.length <= MAX_DRIVER_ROWS, 'Too many raw driver records')
  const rows = lines.map((line) => JSON.parse(line)),
    diagnostics = rows.filter(
      (row) => row.kind === 'single-incremental-diagnostic'
    )
  check(diagnostics.length === 1, 'Expected exactly one diagnostic record')
  check(
    rows.length === 2 &&
      rows.every((row) =>
        ['single-incremental-diagnostic', 'diagnostic-driver-cleanup'].includes(
          row.kind
        )
      ),
    'Unexpected/incomplete driver record set'
  )
  const raw = diagnostics[0],
    accounting = raw.result?.cacheAccounting
  check(
    accounting?.orderedLookupTrace,
    'Missing ordered lookup trace; old aggregate/digest evidence cannot reconstruct order'
  )
  check(
    raw.result.controlsPassed === true &&
      Array.isArray(raw.errors) &&
      raw.errors.length === 0,
    'Diagnostic workload controls/errors failed'
  )
  check(
    raw.result.cacheAccountingControl?.passed === true &&
      raw.result.cacheAccountingControl.excludedFromWorkload === true &&
      raw.result.orderedLookupTraceControl?.passed === true &&
      raw.result.orderedLookupTraceControl.excludedFromWorkload === true,
    'Isolated cache/ordered preflight controls missing or failed'
  )
  const cleanup = rows.filter((row) => row.kind === 'diagnostic-driver-cleanup')
  check(
    cleanup.length === 1 &&
      cleanup[0].browserClosed === true &&
      cleanup[0].serverClosed === true &&
      Array.isArray(cleanup[0].cleanupErrors) &&
      cleanup[0].cleanupErrors.length === 0,
    'Driver cleanup not verified'
  )
  const helperHash = createHash('sha256')
    .update(readFileSync(fileURLToPath(import.meta.url)))
    .digest('hex')
  check(
    raw.build?.harness?.['scripts/replay-cache-lookups.mjs'] === helperHash,
    'Raw build proof does not include this exact replay helper'
  )
  check(
    raw.build.sourceDirty === false &&
      /^[0-9a-f]{40}$/.test(raw.build.sourceRevision) &&
      /^[0-9a-f]{40}$/.test(raw.build.runtimeBase) &&
      /^[0-9a-f]{64}$/.test(raw.artifact?.sha256),
    'Raw source/runtime/artifact provenance is incomplete'
  )
  return {
    ...replayCacheLookups(accounting),
    sourceRevision: raw.build.sourceRevision,
    runtimeBase: raw.build.runtimeBase,
    recordedArtifactSha256: raw.artifact?.sha256,
    replayHelperSha256: helperHash,
    node: process.version
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const [rawFile, ...extra] = process.argv.slice(2)
    check(
      rawFile && extra.length === 0,
      'Use: node scripts/replay-cache-lookups.mjs RAW.jsonl'
    )
    process.stdout.write(JSON.stringify(replayCacheDriverFile(rawFile)) + '\n')
  } catch (error) {
    process.stderr.write(
      (error instanceof Error ? error.message : 'Offline replay failed') + '\n'
    )
    process.exitCode = 1
  }
}
