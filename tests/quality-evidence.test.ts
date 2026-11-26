import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  createCombinedQualityFixture,
  normalizeCombinedOptions
} from '../examples/performance/combined-quality/src/fixture.js'
import {
  createQualityLedger,
  createQualityFrameClock
} from '../examples/performance/combined-quality/src/resources.js'
// The diagnostic comparator is also a standalone Node CLI; test its pure exports.
import {
  comparePrimitiveEvidence,
  comparePrimitiveReports,
  summarizeQualitySamples,
  combinedTargetLimits
} from '../scripts/quality-comparison.mjs'

function primitive(median = 10) {
  return {
    environment: {
      sourceRevision: 'abc',
      sourceDirty: false,
      node: '22',
      browser: 'Chromium',
      cpu: 'fixture',
      os: 'linux',
      architecture: 'x64',
      viewport: { width: 1280, height: 800 },
      headless: true,
      runs: 3
    },
    fixture: {
      nodeCount: 1000,
      edgeCount: 3000,
      fixtureSeed: 20260910,
      layoutSeed: 82,
      shape: 'clustered'
    },
    layoutMode: 'worker',
    workload: { pickingIterations: 5 },
    displayDetail: 'off',
    labeled: false,
    labelWorkload: { sourceLabels: 40, drawnLabels: 40 },
    statistics: Object.fromEntries(
      ['firstRenderMs', 'panRenderBoundaryMs', 'zoomRenderBoundaryMs'].map(
        (name) => [
          name,
          { minMs: median - 1, medianMs: median, maxMs: median + 1 }
        ]
      )
    )
  }
}
describe('quality evidence contract', () => {
  it('reads the actual persisted primitive benchmark record schema', () => {
    const records = readFileSync(
      new URL('../docs/performance-evidence-2026-09-11.jsonl', import.meta.url),
      'utf8'
    )
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const record = records.find(
      (value) =>
        value.environment?.sourceDirty === false &&
        typeof value.statistics?.firstRenderMs?.medianMs === 'number'
    )
    expect(record).toBeDefined()
    const result = comparePrimitiveEvidence(record, structuredClone(record))
    expect(result.withinOriginalBudget).toBe(true)
    expect(result.comparisons[0].baseline.medianMs).toBe(
      record.statistics.firstRenderMs.medianMs
    )
  })
  it('applies new renderer/viewport targets only to Auto, retaining Off as a reference control', () => {
    expect(combinedTargetLimits(180, 'auto').rendererCallMs).toBe(50)
    expect(combinedTargetLimits(1000, 'auto').panBoundaryMs).toBe(200)
    expect(combinedTargetLimits(1000, 'off').rendererCallMs).toBeUndefined()
    expect(combinedTargetLimits(1000, 'off').fiveNodePicksMs).toBe(20)
  })
  it('preserves the original20% primitive budget and flags noisy samples without a timing CI gate', () => {
    expect(
      comparePrimitiveEvidence(primitive(), primitive(12)).withinOriginalBudget
    ).toBe(true)
    expect(
      comparePrimitiveEvidence(primitive(), primitive(12.01))
    ).toMatchObject({ withinOriginalBudget: false, needsRepeat: true })
    const noisy = primitive()
    noisy.statistics.firstRenderMs.maxMs = 20
    expect(comparePrimitiveEvidence(primitive(), noisy).needsRepeat).toBe(true)
  })
  it('rejects mismatched work/environments, dirty revisions and stale artifact stamps', () => {
    expect(() =>
      comparePrimitiveEvidence(primitive(), {
        ...primitive(),
        fixture: { nodeCount: 1001 }
      })
    ).toThrow('workloads differ')
    const changed = primitive()
    changed.environment.browser = 'Other browser'
    expect(() => comparePrimitiveEvidence(primitive(), changed)).toThrow(
      'environments differ'
    )
    const dirty = primitive()
    dirty.environment.sourceDirty = true
    expect(() => comparePrimitiveEvidence(primitive(), dirty)).toThrow(
      'clean source'
    )
    expect(() =>
      comparePrimitiveEvidence(
        {
          record: primitive(),
          artifact: {
            sourceRevision: 'stale',
            sourceDirty: false,
            sha256: 'a'.repeat(64)
          }
        },
        primitive()
      )
    ).toThrow('artifact provenance')
  })
  it('pairs every archived scenario in baseline order and permits matched subsets', () => {
    const clustered = primitive()
    const dense = primitive()
    dense.fixture.shape = 'dense-hubs'
    const wrap = (record: ReturnType<typeof primitive>) => ({
      kind: 'primitive',
      record
    })

    expect(
      comparePrimitiveReports(
        [clustered, dense],
        [wrap(dense), wrap(clustered)]
      )
    ).toEqual([
      comparePrimitiveEvidence(clustered, wrap(clustered)),
      comparePrimitiveEvidence(dense, wrap(dense))
    ])
    expect(comparePrimitiveReports([dense], [wrap(dense)])).toEqual([
      comparePrimitiveEvidence(dense, wrap(dense))
    ])
  })
  it('rejects missing, extra, duplicate and non-primitive report rows', () => {
    const clustered = primitive()
    const dense = primitive()
    dense.fixture.shape = 'dense-hubs'

    expect(() =>
      comparePrimitiveReports([clustered, dense], [clustered])
    ).toThrow('Missing current primitive scenario')
    expect(() =>
      comparePrimitiveReports([clustered], [clustered, dense])
    ).toThrow('Unexpected current primitive scenario')
    expect(() =>
      comparePrimitiveReports([clustered, clustered], [clustered])
    ).toThrow('Duplicate baseline primitive scenario')
    expect(() =>
      comparePrimitiveReports([clustered], [clustered, clustered])
    ).toThrow('Duplicate current primitive scenario')
    expect(() =>
      comparePrimitiveReports([clustered], [clustered, { kind: 'error' }])
    ).toThrow('Invalid current primitive scenario at row 2')
    expect(() => comparePrimitiveReports([clustered], [])).toThrow(
      'The current report contains no primitive scenarios'
    )
  })
  it('retains every sample and rejects missing/nonfinite metric values', () => {
    expect(
      summarizeQualitySamples([{ draw: 3 }, { draw: 1 }, { draw: 2 }]).draw
    ).toEqual({ min: 1, median: 2, max: 3, samples: [3, 1, 2] })
    expect(() => summarizeQualitySamples([{ draw: 1 }, { other: 2 }])).toThrow(
      'metric keys'
    )
    expect(() => summarizeQualitySamples([{ draw: NaN }])).toThrow('Invalid')
  })
  it('reuses deterministic fixtures with explicit capacities and independent options', () => {
    const a = createCombinedQualityFixture(),
      b = createCombinedQualityFixture()
    expect(a.graph).toEqual(b.graph)
    expect(a.facts).toMatchObject({
      nodeCount: 180,
      edgeCount: 324,
      maximumDomCards: 20,
      routeEdgeLimit: 24,
      addedNodeCount: 25
    })
    expect(a.groups[0].id).toBe('quality-organization')
    expect(
      createCombinedQualityFixture({ nodeCount: 1000, shape: 'dense-hubs' })
        .graph.edges
    ).toHaveLength(1800)
    for (const options of [
      { nodeCount: 0 },
      { nodeCount: 5001 },
      { seed: NaN },
      { detail: 'minimal' },
      { overview: 'yes' }
    ])
      expect(() => normalizeCombinedOptions(options as never)).toThrow()
  })
  it('tracks only scalar ownership, makes releases idempotent and ignores late disposed frames', () => {
    const ledger = createQualityLedger(),
      release = ledger.acquire('sessions')
    expect(() => ledger.assertEmpty()).toThrow('sessions')
    release()
    release()
    ledger.assertEmpty()
    const callbacks: Array<(time: number) => void> = [],
      cancel = vi.fn()
    const clock = createQualityFrameClock(ledger, {
      now: () => 0,
      requestFrame(callback) {
        callbacks.push(callback)
        return callbacks.length
      },
      cancelFrame: cancel
    })
    const applied = vi.fn()
    clock.requestFrame(applied)
    clock.requestFrame(applied)
    expect(ledger.snapshot().frames).toBe(2)
    expect(ledger.peak().frames).toBe(2)
    callbacks[0](1)
    expect(ledger.snapshot().frames).toBe(1)
    clock.dispose()
    clock.dispose()
    callbacks[1](2)
    expect(applied).toHaveBeenCalledOnce()
    expect(cancel).toHaveBeenCalledWith(2)
    ledger.assertEmpty()
  })
  it('rolls back frame allocation failures and cleans every handle even when cancellation throws', () => {
    const ledger = createQualityLedger()
    const failed = createQualityFrameClock(ledger, {
      now: () => 0,
      requestFrame() {
        throw new Error('request failed')
      },
      cancelFrame() {}
    })
    expect(() => failed.requestFrame(() => {})).toThrow('request failed')
    ledger.assertEmpty()
    const synchronous = createQualityFrameClock(ledger, {
      now: () => 0,
      requestFrame(callback) {
        callback(0)
        return 1
      },
      cancelFrame() {}
    })
    expect(() => synchronous.requestFrame(() => {})).toThrow('asynchronous')
    ledger.assertEmpty()
    const clock = createQualityFrameClock(ledger, {
      now: () => 0,
      requestFrame: () => 1,
      cancelFrame() {
        throw new Error('cancel failed')
      }
    })
    clock.requestFrame(() => {})
    clock.requestFrame(() => {})
    expect(() => clock.dispose()).toThrow('cleanup failed')
    ledger.assertEmpty()
  })
})
