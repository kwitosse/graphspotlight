import { describe, expect, it, vi } from 'vitest'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { mkdtemp, open, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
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
import { resolveQualityPage } from '../scripts/quality-evidence.mjs'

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
  it('runs primitive CLI validation through a directory alias', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'graphora-quality-cli-'))
    const alias = join(directory, 'workspace')
    try {
      await symlink(
        fileURLToPath(new URL('..', import.meta.url)),
        alias,
        'junction'
      )
      const script = join(alias, 'scripts', 'quality-evidence.mjs')
      const output = join(directory, 'report.jsonl')
      for (const flags of [[], ['--preserve-symlinks-main']]) {
        const stdout = await open(output, 'w')
        try {
          const child = spawn(
            process.execPath,
            [
              ...flags,
              script,
              '--phase',
              'primitive',
              '--base-url',
              'https://example.test/consumer'
            ],
            { stdio: ['ignore', stdout.fd, 'inherit'] }
          )
          const [status] = await once(child, 'close')
          expect(status).toBe(1)
        } finally {
          await stdout.close()
        }
        expect(JSON.parse(readFileSync(output, 'utf8'))).toMatchObject({
          kind: 'quality-error',
          message: expect.stringContaining(
            'Primitive measurements require --base-url at the origin root'
          )
        })
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('verifies the same origin-root page the historical primitive runner visits', () => {
    const { origin, url } = resolveQualityPage(
      'http://localhost:4188/',
      'primitive'
    )

    expect(origin).toBe('http://localhost:4188')
    expect(url.href).toBe('http://localhost:4188/performance/medium-graph/')
    expect(`${origin}/performance/medium-graph/`).toBe(url.href)
  })

  it.each([
    'https://example.test/consumer',
    'https://example.test/consumer/',
    'https://example.test/?variant=other',
    'https://example.test/#preview'
  ])('rejects a primitive base outside the origin root: %s', (baseUrl) => {
    expect(() => resolveQualityPage(baseUrl, 'primitive')).toThrow(
      'Primitive measurements require --base-url at the origin root'
    )
  })

  it.each(['combined', 'lifecycle', 'smoke'])(
    'retains a path prefix for the %s runner',
    (phase) => {
      const { url } = resolveQualityPage('https://example.test/consumer', phase)

      expect(url.href).toBe(
        'https://example.test/consumer/performance/combined-quality/'
      )
    }
  )

  it('reads a persisted synthetic primitive benchmark record schema', () => {
    const records = readFileSync(
      new URL(
        './fixtures/standalone/primitive-contract.jsonl',
        import.meta.url
      ),
      'utf8'
    )
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).record)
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
