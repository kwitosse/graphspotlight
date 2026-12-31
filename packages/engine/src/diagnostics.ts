import type { Unsubscribe } from '@graphspotlight/core'
import type { GraphSimulationStatus } from './simulation.js'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleListener
} from './lifecycle.js'

export interface GraphDiagnosticsReadOptions {
  readonly rendererReports?: boolean
}
export type GraphDiagnosticReport =
  | {
      readonly status: 'available'
      readonly state: string
      readonly counts: Readonly<Record<string, number>>
    }
  | { readonly status: 'unsupported' | 'unavailable' | 'error' | 'malformed' }
export type GraphRendererDiagnostics =
  | {
      readonly status: 'inspected'
      readonly labels: GraphDiagnosticReport
      readonly crossings: GraphDiagnosticReport
      readonly flow: GraphDiagnosticReport
    }
  | {
      readonly status:
        'not-requested' | 'reentrant' | 'superseded' | 'destroyed'
    }
export interface GraphEngineDiagnostics {
  readonly source: Readonly<{
    version: number
    nodeCount: number
    edgeCount: number
  }> | null
  readonly view: Readonly<{
    status: 'current' | 'stale'
    sourceVersion: number
    viewVersion: number | null
    nodeCount: number
    edgeCount: number
  }> | null
  readonly runtime: Readonly<{
    mounted: boolean
    destroyed: boolean
    rendering: boolean
    renderPending: boolean
    activeLayouts: number
    animation: boolean
    simulation: GraphSimulationStatus | null
    motionOwners: number
  }>
  readonly extensions: Readonly<{ installed: number; enabled: number }>
  readonly renderer: GraphRendererDiagnostics
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new TypeError('Invalid diagnostic count')
  return value
}
function member(value: unknown, values: readonly string[]): string {
  if (typeof value !== 'string' || !values.includes(value))
    throw new TypeError('Invalid diagnostic state')
  return value
}
function arrayCount(value: unknown): number {
  if (!Array.isArray(value)) throw new TypeError('Expected report array')
  return count(value.length)
}
function available(
  state: string,
  counts: Record<string, number>
): GraphDiagnosticReport {
  return Object.freeze({
    status: 'available',
    state,
    counts: Object.freeze(counts)
  })
}
function inspect(
  renderer: unknown,
  method: string,
  summarize: (value: Record<string, unknown>) => GraphDiagnosticReport
): GraphDiagnosticReport {
  let raw: unknown
  try {
    const getter = (renderer as Record<string, unknown> | undefined)?.[method]
    if (getter === undefined) return Object.freeze({ status: 'unsupported' })
    if (typeof getter !== 'function')
      return Object.freeze({ status: 'malformed' })
    raw = getter.call(renderer)
  } catch {
    return Object.freeze({ status: 'error' })
  }
  if (raw === null || raw === undefined)
    return Object.freeze({ status: 'unavailable' })
  try {
    if (typeof raw !== 'object' || Array.isArray(raw))
      throw new TypeError('Expected report')
    return summarize(raw as Record<string, unknown>)
  } catch {
    return Object.freeze({ status: 'malformed' })
  }
}

/** Copy only fixed scalar fields from previously produced reports; never render or walk items. */
export function readRendererDiagnostics(
  renderer: unknown,
  current: () => boolean
): GraphRendererDiagnostics {
  const labels = inspect(renderer, 'getLabelPlacements', (raw) =>
    available(
      raw.exhausted === null
        ? 'complete'
        : member(raw.exhausted, ['checks', 'time']),
      { labels: arrayCount(raw.placements), checks: count(raw.checks) }
    )
  )
  if (!current()) return Object.freeze({ status: 'superseded' })
  const crossings = inspect(renderer, 'getEdgeCrossings', (raw) =>
    available(
      member(raw.status, ['disabled', 'below-zoom', 'complete', 'partial']),
      {
        nodes: count(raw.processedNodes),
        edges: count(raw.processedEdges),
        checks: count(raw.checks),
        crossings: count(raw.detectedCrossings),
        bridges: arrayCount(raw.bridges)
      }
    )
  )
  if (!current()) return Object.freeze({ status: 'superseded' })
  const flow = inspect(renderer, 'getEdgeFlowReport', (raw) =>
    available(
      member(raw.status, [
        'inactive',
        'paused',
        'complete',
        'partial',
        'failed',
        'superseded'
      ]),
      {
        ownerRecords: count(raw.ownerRecords),
        edges: count(raw.renderEdges),
        segments: count(raw.segments),
        dots: arrayCount(raw.dots)
      }
    )
  )
  return Object.freeze({ status: 'inspected', labels, crossings, flow })
}

export interface GraphDiagnosticsOptions {
  readonly enabled?: boolean
  readonly timings?: boolean
  readonly maxEntries?: number
  /** Optional lifecycle-observation wall clock, never a CPU/paint measurement. */
  readonly now?: () => number
}
export interface GraphDiagnosticsEntry {
  readonly sequence: number
  readonly type: GraphEngineLifecycleEvent['type']
  readonly sourceVersion: number
  readonly durationMs: number | null
}
export interface GraphDiagnosticsSnapshot {
  readonly enabled: boolean
  readonly disposed: boolean
  readonly timings: boolean
  readonly observedEvents: number
  readonly evictedEvents: number
  readonly droppedTimings: number
  readonly clockErrors: number
  readonly pendingTimings: number
  readonly state: GraphEngineDiagnostics | null
  readonly entries: readonly GraphDiagnosticsEntry[]
}
export interface GraphDiagnostics {
  enable(): void
  disable(): void
  reset(): void
  snapshot(options?: GraphDiagnosticsReadOptions): GraphDiagnosticsSnapshot
  dispose(): void
}
export interface GraphDiagnosticsHost {
  getDiagnostics(options?: GraphDiagnosticsReadOptions): GraphEngineDiagnostics
  onAnyLifecycle(listener: GraphEngineLifecycleListener): Unsubscribe
}

/** Explicit controller; defaults install no listener, read no engine state and call no clock. */
export function createGraphDiagnostics(
  engine: GraphDiagnosticsHost,
  options: GraphDiagnosticsOptions = {}
): GraphDiagnostics {
  return new DiagnosticsRecorder(engine, options)
}

class DiagnosticsRecorder implements GraphDiagnostics {
  private host: GraphDiagnosticsHost | null
  private unsubscribe: Unsubscribe | null = null
  private clock: (() => number) | null
  private readonly timings: boolean
  private readonly limit: number
  private disposed = false
  private enabled = false
  private generation = 0
  private revision = 0
  private entries: GraphDiagnosticsEntry[] = []
  private readonly pending = new Map<string, number>()
  private observed = 0
  private evicted = 0
  private dropped = 0
  private clockErrors = 0
  private state: GraphEngineDiagnostics | null = null
  private reading = false

  constructor(host: GraphDiagnosticsHost, options: GraphDiagnosticsOptions) {
    const { enabled = false, timings = false, maxEntries = 32, now } = options
    if (
      typeof enabled !== 'boolean' ||
      typeof timings !== 'boolean' ||
      (now !== undefined && typeof now !== 'function')
    )
      throw new TypeError('Invalid diagnostics options')
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 256)
      throw new RangeError('Diagnostics maxEntries must be between 1 and 256')
    this.host = host
    this.limit = maxEntries
    this.timings = timings
    this.clock = timings ? (now ?? (() => globalThis.performance.now())) : null
    if (enabled) this.enable()
  }
  enable(): void {
    if (this.disposed || this.host === null)
      throw new Error('Diagnostics recorder is disposed')
    if (this.enabled) return
    if (this.host.getDiagnostics().runtime.destroyed)
      throw new Error('Cannot observe a destroyed engine')
    const generation = ++this.generation
    this.enabled = true
    try {
      const unsubscribe = this.host.onAnyLifecycle((event) => {
        if (this.enabled && this.generation === generation) this.observe(event)
      })
      if (!this.enabled || this.generation !== generation) unsubscribe()
      else this.unsubscribe = unsubscribe
    } catch (error) {
      if (this.generation === generation) {
        this.enabled = false
        this.pending.clear()
      }
      throw error
    }
  }
  disable(): void {
    this.enabled = false
    this.generation++
    this.pending.clear()
    const unsubscribe = this.unsubscribe
    this.unsubscribe = null
    unsubscribe?.()
  }
  reset(): void {
    this.revision++
    this.entries = []
    this.pending.clear()
    this.observed = this.evicted = this.dropped = this.clockErrors = 0
  }
  snapshot(options?: GraphDiagnosticsReadOptions): GraphDiagnosticsSnapshot {
    if (this.host !== null && !this.reading) {
      this.reading = true
      try {
        this.state = this.host.getDiagnostics(options)
      } finally {
        this.reading = false
      }
    }
    return Object.freeze({
      enabled: this.enabled,
      disposed: this.disposed,
      timings: this.timings,
      observedEvents: this.observed,
      evictedEvents: this.evicted,
      droppedTimings: this.dropped,
      clockErrors: this.clockErrors,
      pendingTimings: this.pending.size,
      state: this.state,
      entries: Object.freeze([...this.entries])
    })
  }
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    const errors: unknown[] = []
    try {
      this.snapshot()
    } catch (error) {
      errors.push(error)
    }
    this.host = null
    this.clock = null
    try {
      this.disable()
    } catch (error) {
      errors.push(error)
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1)
      throw new AggregateError(errors, 'Diagnostics cleanup failed')
  }
  private observe(event: GraphEngineLifecycleEvent): void {
    const generation = this.generation
    const revision = this.revision
    let durationMs: number | null = null
    const type = event.type
    let key: string | null = null
    let starting = false
    if (
      type === 'render:before' ||
      type === 'render:after' ||
      type === 'render:error'
    ) {
      key = 'render'
      starting = type === 'render:before'
    } else if (
      type.startsWith('layout:') ||
      type === 'simulation:started' ||
      type === 'simulation:terminal'
    ) {
      if ('runId' in event) {
        key = `${type.split(':')[0]}:${event.runId}`
        starting = type.endsWith(':started')
      }
    }
    if (this.clock !== null && key !== null) {
      let time: number | null = null
      try {
        const value = this.clock()
        if (Number.isFinite(value) && value >= 0) time = value
        else this.clockErrors++
      } catch {
        this.clockErrors++
      }
      // A caller clock can reenter disable/reset/dispose; never publish stale work.
      if (
        !this.enabled ||
        this.generation !== generation ||
        this.revision !== revision
      )
        return
      if (starting) {
        this.pending.delete(key)
        if (time !== null) {
          if (this.pending.size < this.limit) this.pending.set(key, time)
          else this.dropped++
        }
      } else {
        const start = this.pending.get(key)
        this.pending.delete(key)
        if (time !== null && start !== undefined && time >= start)
          durationMs = time - start
      }
    }
    this.observed++
    const sourceVersion =
      'snapshotVersion' in event
        ? event.snapshotVersion
        : 'sourceVersion' in event
          ? event.sourceVersion
          : event.attemptedSourceVersion
    this.entries.push(
      Object.freeze({
        sequence: this.observed,
        type,
        sourceVersion,
        durationMs
      })
    )
    if (this.entries.length > this.limit) {
      this.entries.shift()
      this.evicted++
    }
    if (type === 'engine:destroyed') this.dispose()
  }
}
