import type { RawGraph } from '@graphspotlight/core'
export type Workload = 'sparse' | 'dense' | 'coincident' | 'dateline'
export interface LocationData {
  longitude: number
  latitude: number
}
export const measurementContract = Object.freeze({
  profile: 'geo10-cloud-chromium-software-v1',
  seed: 69010,
  worldPolicies: {
    sparse: 'single',
    dense: 'single',
    coincident: 'single',
    dateline: 'nearest'
  } as const,
  renderWorldCopies: {
    sparse: false,
    dense: false,
    coincident: false,
    dateline: true
  },
  maplibre: '6.19.0',
  warmups: 1,
  samples: 5,
  cycles: 30,
  accuracyCssPixels: 1,
  latencyBudget: null,
  nativeRetentionBudget: null,
  viewport: { width: 1100, height: 800 },
  dprs: [1, 2],
  timeoutMs: 15000,
  radius: 4,
  labels: false,
  phases: {
    initialization:
      'before createMapLibreAdapter to first ready revision after Canvas render return',
    projection: 'public map.project entry to return; instrumented only',
    canvasDraw:
      'actual CanvasGraphRenderer.render entry to return; instrumented only',
    picking: 'public adapter.pickGeo entry to return with hit/miss assertion',
    sourceUpdate:
      'loadGraph call start to ready current revision after increased paintedFrames',
    viewUpdate:
      'setViewFilters call start to ready current revision after increased paintedFrames',
    panZoom:
      'jumpTo call start to ready current revision after increased paintedFrames',
    nativeFrame:
      'public render event timestamps; observed intervals only, no GPU attribution'
  }
})
export function fixture(workload: Workload): RawGraph<LocationData> {
  const count = workload === 'dense' ? 256 : 64
  const nodes = Array.from({ length: count }, (_, i) => ({
    id: `n${i}`,
    position: { x: 10000 + i, y: -20000 - i },
    data: {
      longitude:
        workload === 'coincident'
          ? 0
          : workload === 'dateline'
            ? (i % 2 === 0 ? 179 : -179) + Math.floor(i / 2) * 0.001
            : ((i % 16) - 7.5) * 0.25,
      latitude:
        workload === 'coincident' ? 0 : (Math.floor(i / 16) - 1.5) * 0.25
    }
  }))
  const edges = Array.from(
    { length: workload === 'dense' ? 1024 : count - 1 },
    (_, i) => ({
      id: `e${i}`,
      source: `n${i % count}`,
      target: `n${((i % count) + 1 + Math.floor(i / count)) % count}`
    })
  )
  return { nodes, edges }
}
export interface Span {
  phase: string
  start: number
  end: number
  durationMs: number
}
export function timed<T>(
  samples: Span[],
  phase: string,
  operation: () => T
): T {
  const start = performance.now()
  try {
    return operation()
  } finally {
    const end = performance.now()
    samples.push({ phase, start, end, durationMs: end - start })
  }
}

export type EvidencePurpose = 'operation' | 'validation' | 'setup'
export interface EvidenceWindow {
  id: number
  phase: string
  purpose: EvidencePurpose
  start: number
  end: number | null
  outcome: 'complete' | 'failure' | null
}
export interface TaggedSpan extends Span {
  windowId: number | null
  purpose: EvidencePurpose | 'idle'
}
export interface NativeRenderEvent {
  at: number
  windowId: number | null
  purpose: EvidencePurpose | 'idle'
}
/** Flat windows make readback/validation contamination explicit in the raw trace. */
export class EvidenceTrace {
  readonly windows: EvidenceWindow[] = []
  readonly spans: TaggedSpan[] = []
  readonly events: NativeRenderEvent[] = []
  private active: EvidenceWindow | null = null
  begin(phase: string, purpose: EvidencePurpose): EvidenceWindow {
    if (this.active) throw Error('Evidence windows must not overlap')
    const window: EvidenceWindow = {
      id: this.windows.length,
      phase,
      purpose,
      start: performance.now(),
      end: null,
      outcome: null
    }
    this.windows.push(window)
    this.active = window
    return window
  }
  end(
    window: EvidenceWindow,
    outcome: 'complete' | 'failure' = 'complete'
  ): void {
    if (window !== this.active) throw Error('Evidence window is not active')
    window.end = performance.now()
    window.outcome = outcome
    this.active = null
  }
  run<T>(phase: string, purpose: EvidencePurpose, operation: () => T): T {
    const window = this.begin(phase, purpose)
    try {
      const result = operation()
      this.end(window)
      return result
    } catch (error) {
      this.end(window, 'failure')
      throw error
    }
  }
  time<T>(phase: string, operation: () => T): T {
    const start = performance.now(),
      windowId = this.active?.id ?? null,
      purpose = this.active?.purpose ?? 'idle'
    try {
      return operation()
    } finally {
      const end = performance.now()
      this.spans.push({
        phase,
        start,
        end,
        durationMs: end - start,
        windowId,
        purpose
      })
    }
  }
  renderEvent(): void {
    this.events.push({
      at: performance.now(),
      windowId: this.active?.id ?? null,
      purpose: this.active?.purpose ?? 'idle'
    })
  }
}
export function operationSpans(
  spans: readonly TaggedSpan[],
  windows: readonly EvidenceWindow[]
): TaggedSpan[] {
  return spans.filter((span) => {
    const window = windows.find((window) => window.id === span.windowId)
    return (
      span.purpose === 'operation' &&
      window?.purpose === 'operation' &&
      window.outcome === 'complete' &&
      window.end !== null &&
      span.start >= window.start &&
      span.end <= window.end
    )
  })
}
export function nativeCadence(
  events: readonly NativeRenderEvent[],
  windows: readonly EvidenceWindow[]
) {
  return events.slice(1).map((event, index) => {
    const previous = events[index]!,
      window = windows.find((window) => window.id === event.windowId)
    const included =
      event.purpose === 'operation' &&
      previous.purpose === 'operation' &&
      previous.windowId === event.windowId &&
      window?.purpose === 'operation' &&
      window.outcome === 'complete' &&
      window.end !== null &&
      previous.at >= window.start &&
      event.at <= window.end
    return {
      start: previous.at,
      end: event.at,
      durationMs: event.at - previous.at,
      startWindowId: previous.windowId,
      endWindowId: event.windowId,
      classification: included ? 'diagnostic-operation-interval' : 'excluded',
      reason: included
        ? null
        : 'Cross-window, validation/setup/idle, failed or out-of-window endpoints; not production cadence'
    }
  })
}
export function nativeMetricCells(
  metrics: readonly { name: string; value: number }[] | undefined
) {
  return Object.fromEntries(
    [
      'JSHeapUsedSize',
      'JSHeapTotalSize',
      'Nodes',
      'Documents',
      'JSEventListeners'
    ].map((name) => {
      const found = metrics?.find((metric) => metric.name === name)
      return [
        name,
        found && Number.isFinite(found.value)
          ? { status: 'available', value: found.value }
          : {
              status: 'unavailable',
              value: null,
              reason: 'Metric not returned as a finite native measurement'
            }
      ]
    })
  )
}

/** A valid background pick is a current canvas hit; null means no current frame. */
export function assertCurrentCanvasMiss(
  result: {
    hit: { type: string }
    revision: { sequence: number; sourceVersion: number }
  } | null,
  expected: { sequence: number; sourceVersion: number }
): void {
  if (
    !result ||
    result.hit.type !== 'canvas' ||
    result.revision.sequence !== expected.sequence ||
    result.revision.sourceVersion !== expected.sourceVersion
  )
    throw Error(
      `Expected current canvas background miss: ${JSON.stringify(result)}`
    )
}
