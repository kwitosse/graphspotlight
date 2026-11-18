import { describe, expect, it } from 'vitest'
import {
  fixture,
  measurementContract,
  timed,
  EvidenceTrace,
  operationSpans,
  nativeCadence,
  nativeMetricCells,
  assertCurrentCanvasMiss,
  type EvidenceWindow,
  type TaggedSpan
} from '../spikes/geo-maplibre/src/native-fixtures'
describe('predeclared native evidence contract', () => {
  it('keeps deterministic representative workloads and original coordinates', () => {
    for (const name of ['sparse', 'dense', 'coincident', 'dateline'] as const) {
      const graph = fixture(name)
      expect(fixture(name)).toEqual(graph)
      expect(graph.nodes).toHaveLength(name === 'dense' ? 256 : 64)
      expect(graph.edges).toHaveLength(name === 'dense' ? 1024 : 63)
      const ids = new Set(graph.nodes!.map((node) => node.id))
      expect(
        graph.edges!.every(
          (edge) => ids.has(edge.source) && ids.has(edge.target)
        )
      ).toBe(true)
      expect(graph.nodes!.every((node) => node.position!.x > 9000)).toBe(true)
    }
    expect(
      new Set(
        fixture('coincident').nodes!.map((node) => JSON.stringify(node.data))
      ).size
    ).toBe(1)
    expect(
      fixture('dateline').nodes!.some((node) => node.data!.longitude < 0)
    ).toBe(true)
    expect(measurementContract.accuracyCssPixels).toBe(1)
    expect(measurementContract.latencyBudget).toBeNull()
  })
  it('records nested spans independently and preserves thrown failures', () => {
    const spans: Parameters<typeof timed>[0] = []
    expect(() =>
      timed(spans, 'outer', () =>
        timed(spans, 'inner', () => {
          throw Error('original')
        })
      )
    ).toThrow('original')
    expect(spans.map((span) => span.phase)).toEqual(['inner', 'outer'])
    expect(spans[0]!.start).toBeGreaterThanOrEqual(spans[1]!.start)
    expect(spans[0]!.end).toBeLessThanOrEqual(spans[1]!.end)
  })
})

describe('phase windows exclude validation and delayed observations', () => {
  const windows: EvidenceWindow[] = [
    {
      id: 0,
      phase: 'initialization',
      purpose: 'operation',
      start: 0,
      end: 10,
      outcome: 'complete'
    },
    {
      id: 1,
      phase: 'pixels',
      purpose: 'validation',
      start: 10,
      end: 20,
      outcome: 'complete'
    },
    {
      id: 2,
      phase: 'panZoom',
      purpose: 'operation',
      start: 20,
      end: 30,
      outcome: 'complete'
    },
    {
      id: 3,
      phase: 'failed-update',
      purpose: 'operation',
      start: 30,
      end: 40,
      outcome: 'failure'
    },
    {
      id: 4,
      phase: 'pending-update',
      purpose: 'operation',
      start: 40,
      end: null,
      outcome: null
    }
  ]
  it('retains only spans entirely within completed operation windows, without summing nested calls', () => {
    const span = (
      windowId: number | null,
      start: number,
      end: number,
      purpose: TaggedSpan['purpose'] = 'operation'
    ): TaggedSpan => ({
      phase: 'projection',
      windowId,
      purpose,
      start,
      end,
      durationMs: end - start
    })
    const samples = [
      span(0, 2, 8),
      span(0, 3, 4),
      span(1, 12, 13, 'validation'),
      span(0, 9, 11),
      span(1, 12, 13),
      span(3, 31, 32),
      span(4, 41, 42),
      span(null, 50, 51, 'idle')
    ]
    expect(operationSpans(samples, windows)).toEqual(samples.slice(0, 2))
    expect(samples).toHaveLength(8)
  })
  it('qualifies cadence only when both endpoints remain inside the same operation window', () => {
    const events = [
      { at: 1, windowId: 0, purpose: 'operation' as const },
      { at: 2, windowId: 0, purpose: 'operation' as const },
      { at: 11, windowId: 1, purpose: 'validation' as const },
      { at: 12, windowId: 1, purpose: 'validation' as const },
      { at: 21, windowId: 2, purpose: 'operation' as const },
      { at: 22, windowId: 2, purpose: 'operation' as const },
      { at: 31, windowId: 2, purpose: 'operation' as const }
    ]
    const intervals = nativeCadence(events, windows)
    expect(intervals).toHaveLength(6)
    expect(
      intervals
        .filter(
          (interval) =>
            interval.classification === 'diagnostic-operation-interval'
        )
        .map((interval) => interval.durationMs)
    ).toEqual([1, 1])
    expect(
      intervals
        .filter((interval) => interval.classification === 'excluded')
        .every((interval) => interval.reason)
    ).toBe(true)
  })
  it('keeps an async operation window active until its caller settles and preserves validation spans separately', async () => {
    const trace = new EvidenceTrace()
    trace.run('control-project', 'validation', () =>
      trace.time('projection', () => 1)
    )
    const window = trace.begin('panZoom', 'operation')
    await Promise.resolve()
    expect(window.end).toBeNull()
    trace.time('projection', () => trace.time('canvasDraw', () => 2))
    trace.renderEvent()
    trace.end(window)
    expect(trace.spans).toHaveLength(3)
    expect(
      operationSpans(trace.spans, trace.windows).map((span) => span.phase)
    ).toEqual(['canvasDraw', 'projection'])
    expect(() => {
      const active = trace.begin('one', 'operation')
      try {
        trace.begin('two', 'validation')
      } finally {
        trace.end(active)
      }
    }).toThrow('must not overlap')
  })
  it('keeps missing/nonfinite native cells unavailable while a measured zero remains available', () => {
    const cells = nativeMetricCells([
      { name: 'Nodes', value: 0 },
      { name: 'Documents', value: NaN }
    ])
    expect(cells.Nodes).toEqual({ status: 'available', value: 0 })
    expect(cells.Documents).toMatchObject({
      status: 'unavailable',
      value: null
    })
    expect(cells.JSHeapUsedSize).toMatchObject({
      status: 'unavailable',
      value: null
    })
    expect(
      Object.values(nativeMetricCells(undefined)).every(
        (cell) => cell.status === 'unavailable' && cell.value === null
      )
    ).toBe(true)
  })
})

it('requires a current canvas miss and rejects graph hits, null and stale revisions', () => {
  const revision = { sequence: 4, sourceVersion: 2 }
  expect(() =>
    assertCurrentCanvasMiss({ hit: { type: 'canvas' }, revision }, revision)
  ).not.toThrow()
  for (const type of ['node', 'edge', 'label'])
    expect(() =>
      assertCurrentCanvasMiss({ hit: { type }, revision }, revision)
    ).toThrow('current canvas background miss')
  expect(() => assertCurrentCanvasMiss(null, revision)).toThrow(
    'current canvas background miss'
  )
  expect(() =>
    assertCurrentCanvasMiss(
      { hit: { type: 'canvas' }, revision: { ...revision, sequence: 3 } },
      revision
    )
  ).toThrow('current canvas background miss')
  expect(() =>
    assertCurrentCanvasMiss(
      { hit: { type: 'canvas' }, revision: { ...revision, sourceVersion: 1 } },
      revision
    )
  ).toThrow('current canvas background miss')
})

it('freezes single-world sparse/dense/coincident and nearest-world dateline admission', () => {
  for (const workload of [
    'sparse',
    'dense',
    'coincident',
    'dateline'
  ] as const) {
    expect(measurementContract.worldPolicies[workload]).toBe(
      workload === 'dateline' ? 'nearest' : 'single'
    )
    expect(measurementContract.renderWorldCopies[workload]).toBe(
      workload === 'dateline'
    )
  }
})
