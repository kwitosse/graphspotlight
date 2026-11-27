import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  REPLAY_COUNTERS,
  replayCacheDriverFile,
  replayCacheLookups
} from '../scripts/replay-cache-lookups.mjs'

const fingerprint = (key: number) => key.toString(16).padStart(16, '0')
const zeros = () =>
  Object.fromEntries(REPLAY_COUNTERS.map((name: string) => [name, 0]))
const row = (
  render: number,
  generation: number,
  values: Record<string, number>
): Record<string, number> => ({
  ...zeros(),
  render,
  generation,
  cache: 1,
  renderer: 1,
  maxEntries: 0,
  maxUnits: 0,
  ...values
})
const attachment = () => ({
  type: 'cache',
  cache: 1,
  renderer: 1,
  render: 0,
  generation: 0,
  entriesAfter: 0,
  unitsAfter: 0,
  complete: true
})
const lookup = (
  key: number,
  keyUnits: number,
  hit: boolean,
  render: number,
  generation: number,
  entriesAfter: number,
  unitsAfter: number
) => ({
  type: 'lookup',
  cache: 1,
  renderer: 1,
  render,
  generation,
  key,
  fingerprint: fingerprint(key),
  keyUnits,
  hit,
  entriesAfter,
  unitsAfter,
  complete: true
})
type InputRecord =
  | ReturnType<typeof attachment>
  | ReturnType<typeof lookup>
  | {
      type: string
      cache: number
      renderer: number
      render: number
      generation: number
      generationBefore: number
      entriesBefore: number
      unitsBefore: number
      entriesAfter: number
      unitsAfter: number
      cause: string
      complete: boolean
    }
function report(
  input: InputRecord[],
  units: number[],
  summaries: ReturnType<typeof row>[]
) {
  const records = input.map((record, i) => ({ sequence: i + 1, ...record }))
  const frequencies = new Map<number, number>()
  for (const record of records)
    if ('key' in record)
      frequencies.set(record.key, (frequencies.get(record.key) ?? 0) + 1)
  const identities = units.map((keyUnits, i) => ({
    cache: 1,
    renderer: 1,
    fingerprint: fingerprint(i + 1),
    keyUnits,
    prefixUnits: 0,
    textFingerprint: fingerprint(i + 1),
    stateFingerprint: 'f'.repeat(16),
    requests: frequencies.get(i + 1) ?? 0
  }))
  let digest = 2166136261
  for (const record of records)
    if ('fingerprint' in record)
      digest =
        Math.imul(
          digest ^ parseInt(record.fingerprint.slice(0, 8), 16),
          16777619
        ) >>> 0
  return {
    enabled: true,
    restored: true,
    cleanupErrors: 0,
    coverageErrors: 0,
    observerErrors: 0,
    controls: {
      covered: true,
      observerClean: true,
      active: true,
      accounted: true,
      bounded: true,
      restored: true,
      orderedTraceComplete: true
    },
    overflow: { identities: 0, summaries: 0, events: 0 },
    identities,
    summaries,
    caches: 1,
    totals: Object.fromEntries(
      REPLAY_COUNTERS.map((name: string) => [
        name,
        summaries.reduce((sum, value) => sum + value[name], 0)
      ])
    ),
    lookupFingerprintDigestRecords: records.filter(
      (record) => record.type === 'lookup'
    ).length,
    lookupFingerprintDigest: digest.toString(16).padStart(8, '0'),
    orderedLookupTrace: {
      schema: 'graphora-cache-ordered-lookups-v1',
      enabled: true,
      complete: true,
      maxRecords: 262144,
      records,
      attempts: records.length,
      dropped: 0,
      invalidReasons: [],
      omittedReasons: 0
    }
  }
}
function small() {
  return report(
    [
      attachment(),
      lookup(1, 10, false, 1, 0, 1, 10),
      lookup(2, 20, false, 1, 0, 2, 30),
      lookup(1, 10, true, 1, 0, 2, 30),
      {
        type: 'clear',
        cache: 1,
        renderer: 1,
        render: 0,
        generationBefore: 0,
        generation: 1,
        entriesBefore: 2,
        unitsBefore: 30,
        entriesAfter: 0,
        unitsAfter: 0,
        cause: 'unknown',
        complete: true
      },
      lookup(1, 10, false, 2, 1, 1, 10)
    ],
    [10, 20],
    [
      row(0, 0, {}),
      row(1, 0, {
        requests: 3,
        lookups: 3,
        hits: 1,
        misses: 2,
        nativeCalls: 2,
        nativeSuccess: 2,
        inserts: 2,
        promotions: 1,
        fingerprintReuse: 1,
        maxEntries: 2,
        maxUnits: 30
      }),
      row(0, 1, {
        clears: 1,
        clearedEntries: 2,
        clearedUnits: 30,
        resetUnknown: 1
      }),
      row(2, 1, {
        requests: 1,
        lookups: 1,
        misses: 1,
        nativeCalls: 1,
        nativeSuccess: 1,
        inserts: 1,
        fingerprintReuse: 1,
        fingerprintRequestAfterReset: 1,
        maxEntries: 1,
        maxUnits: 10
      })
    ]
  )
}
function boundary(
  kind: 'entries' | 'units' | 'both',
  rerequestRender?: number
) {
  const keyUnits = kind === 'entries' ? 1 : kind === 'units' ? 4096 : 128
  const capacity = kind === 'units' ? 64 : 2048,
    count = capacity + 1
  const records: InputRecord[] = [attachment()]
  for (let i = 1; i <= count; i++)
    records.push(
      lookup(
        i,
        keyUnits,
        false,
        1,
        0,
        Math.min(i, capacity),
        Math.min(i, capacity) * keyUnits
      )
    )
  const eviction =
    kind === 'entries'
      ? 'evictionsEntries'
      : kind === 'units'
        ? 'evictionsUnits'
        : 'evictionsBoth'
  const summaries = [
    row(0, 0, {}),
    row(1, 0, {
      requests: count,
      lookups: count,
      misses: count,
      nativeCalls: count,
      nativeSuccess: count,
      inserts: count,
      [eviction]: 1,
      maxEntries: capacity,
      maxUnits: capacity * keyUnits
    })
  ]
  if (rerequestRender !== undefined) {
    records.push(
      lookup(
        1,
        keyUnits,
        false,
        rerequestRender,
        0,
        capacity,
        capacity * keyUnits
      )
    )
    const addition = {
      requests: 1,
      lookups: 1,
      misses: 1,
      nativeCalls: 1,
      nativeSuccess: 1,
      inserts: 1,
      [eviction]: 1,
      fingerprintReuse: 1,
      fingerprintMissAfterEviction: 1
    }
    if (rerequestRender === 1)
      for (const [key, value] of Object.entries(addition))
        summaries[1][key] += value
    else
      summaries.push(
        row(rerequestRender, 0, {
          ...addition,
          maxEntries: capacity,
          maxUnits: capacity * keyUnits
        })
      )
  }
  return report(records, Array(count).fill(keyUnits), summaries)
}

describe('offline ordered strict LRU control', () => {
  it('matches totals and every render/generation before reset-aware distinct/weighted reuse analysis', () => {
    const result = replayCacheLookups(small())
    expect(result.matchesRecordedBaseline).toBe(true)
    expect(result.totals).toMatchObject({
      hits: 1,
      misses: 3,
      promotions: 1,
      clears: 1,
      clearedUnits: 30
    })
    expect(result.summaries).toHaveLength(4)
    expect(result.reuse.cold).toEqual({ all: 3, hits: 0, misses: 3 })
    expect(result.reuse.distinctKeys.hits[1]).toBe(1) // B is newer than A.
    expect(result.reuse.utf16KeyUnits.hits[5]).toBe(1) // B contributes20 units.
    expect(
      result.reuse.distinctKeys.all.reduce((a: number, b: number) => a + b, 0)
    ).toBe(1)
  })
  it.each(['entries', 'units', 'both'] as const)(
    'reproduces the unchanged %s boundary',
    (kind) => {
      const result = replayCacheLookups(boundary(kind))
      expect(result.totals.evictionsEntries).toBe(kind === 'entries' ? 1 : 0)
      expect(result.totals.evictionsUnits).toBe(kind === 'units' ? 1 : 0)
      expect(result.totals.evictionsBoth).toBe(kind === 'both' ? 1 : 0)
    }
  )
  it('keeps evicted keys in the reuse stack and separates same/cross render rerequests', () => {
    const cross = replayCacheLookups(boundary('units', 2))
    expect(cross.evictionRerequests.reconstructedEvictionRender).toEqual({
      sameRender: 0,
      crossRender: 1,
      outsideRender: 0
    })
    expect(cross.reuse.distinctKeys.misses[7]).toBe(1) //64 distinct newer keys.
    expect(cross.reuse.utf16KeyUnits.misses[19]).toBe(1) //64*4096 units.
    expect(
      replayCacheLookups(boundary('units', 1)).evictionRerequests
        .previousRequestRender.sameRender
    ).toBe(1)
  })
  it('rejects old digest-only evidence, saturation, incomplete order, identity and generation errors', () => {
    expect(() => replayCacheLookups({})).toThrow('Missing ordered lookup trace')
    const capped = small()
    capped.orderedLookupTrace.complete = false
    capped.orderedLookupTrace.dropped = 1
    expect(() => replayCacheLookups(capped)).toThrow('ineligible/incomplete')
    const capLie = small()
    capLie.orderedLookupTrace.maxRecords = 2
    expect(() => replayCacheLookups(capLie)).toThrow('bound')
    const pending = small()
    pending.orderedLookupTrace.records[1].complete = false
    expect(() => replayCacheLookups(pending)).toThrow(
      'incomplete ordered record'
    )
    const reordered = small()
    ;[
      reordered.orderedLookupTrace.records[1],
      reordered.orderedLookupTrace.records[2]
    ] = [
      reordered.orderedLookupTrace.records[2],
      reordered.orderedLookupTrace.records[1]
    ]
    expect(() => replayCacheLookups(reordered)).toThrow('ordered record')
    const identity = small()
    identity.identities[0].requests++
    expect(() => replayCacheLookups(identity)).toThrow(
      'identity request coverage'
    )
    const generation = small()
    generation.orderedLookupTrace.records[4].generation = 2
    expect(() => replayCacheLookups(generation)).toThrow('Clear chronology')
  })
  it('rejects hit, total, per-render and occupancy mismatches instead of publishing reuse interpretation', () => {
    const hit = small()
    Object.assign(hit.orderedLookupTrace.records[1], { hit: true })
    expect(() => replayCacheLookups(hit)).toThrow('hit/miss mismatch')
    const total = small()
    total.totals.hits++
    expect(() => replayCacheLookups(total)).toThrow('total counter mismatch')
    const perRender = small()
    perRender.summaries[1].misses++
    expect(() => replayCacheLookups(perRender)).toThrow(
      'per-summary counter mismatch'
    )
    const occupancy = small()
    occupancy.orderedLookupTrace.records[2].unitsAfter++
    expect(() => replayCacheLookups(occupancy)).toThrow('occupancy mismatch')
  })
})

describe('offline replay driver input', () => {
  const helper = fileURLToPath(
    new URL('../scripts/replay-cache-lookups.mjs', import.meta.url)
  )
  it('reads a complete JSONL pair with the current helper hash', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'graphora-cache-replay-'))
    try {
      const input = path.join(directory, 'driver.jsonl')
      const control = { passed: true, excludedFromWorkload: true }
      const records = [
        {
          kind: 'single-incremental-diagnostic',
          errors: [],
          result: {
            controlsPassed: true,
            cacheAccounting: small(),
            cacheAccountingControl: control,
            orderedLookupTraceControl: control
          },
          build: {
            sourceDirty: false,
            sourceRevision: 'a'.repeat(40),
            runtimeBase: 'b'.repeat(40),
            harness: {
              'scripts/replay-cache-lookups.mjs': createHash('sha256')
                .update(readFileSync(helper))
                .digest('hex')
            }
          },
          artifact: { sha256: 'c'.repeat(64) }
        },
        {
          kind: 'diagnostic-driver-cleanup',
          browserClosed: true,
          serverClosed: true,
          cleanupErrors: []
        }
      ]
      writeFileSync(input, records.map((row) => JSON.stringify(row)).join('\n'))
      expect(replayCacheDriverFile(input)).toMatchObject({
        matchesRecordedBaseline: true,
        lookupCount: 4
      })
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('rejects nonregular files, oversized files and excessive rows', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'graphora-cache-replay-'))
    try {
      const input = path.join(directory, 'driver.jsonl')
      expect(() => replayCacheDriverFile(directory)).toThrow(
        'Raw input must be a regular file'
      )
      writeFileSync(input, '')
      truncateSync(input, 128 * 1024 * 1024 + 1)
      expect(() => replayCacheDriverFile(input)).toThrow(
        'Raw input exceeds 128 MiB bound'
      )
      writeFileSync(input, '{}\n'.repeat(9))
      expect(() => replayCacheDriverFile(input)).toThrow(
        'Too many raw driver records'
      )
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
