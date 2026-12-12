import {
  reconcileGraph,
  type GraphBatchMutationResult,
  type GraphBatchOperation,
  type GraphId,
  type GraphStore,
  type RawEdge,
  type RawGraph
} from '@graphspotlight/core'

export interface StationData {
  readonly region?: string
  readonly generation?: number
  readonly load?: number
}

export interface LinkData {
  readonly line?: string
  readonly generation?: number
  readonly throughput?: number
}

type Operation = GraphBatchOperation<StationData, LinkData>
type StructureOperation =
  | Extract<
      Operation,
      {
        type:
          'add-node' | 'remove-node' | 'remove-edge' | 'update-edge-endpoints'
      }
    >
  | {
      readonly type: 'add-edge'
      readonly edge: RawEdge<LinkData> & { id: GraphId }
    }

export type LiveEvent = { readonly sequence: number } & (
  | {
      readonly type: 'station-load'
      readonly id: GraphId
      readonly value: number
    }
  | {
      readonly type: 'link-throughput'
      readonly id: GraphId
      readonly value: number
    }
  | { readonly type: 'structure'; readonly operation: StructureOperation }
)

export interface LiveSnapshot {
  readonly cursor: number
  readonly graph: Omit<RawGraph<StationData, LinkData>, 'edges'> & {
    edges: (RawEdge<LinkData> & { id: GraphId })[]
  }
}

interface BufferOptions {
  readonly capacity: number
  readonly eventsPerStep: number
  readonly maxSnapshotAttempts: number
  readonly snapshotTimeoutMs: number
  readonly retryDelayMs: number
  readonly now: () => number
}

type RecoveryReason =
  'initial' | 'overflow' | 'gap' | 'invalid-event' | 'batch-failed' | 'reset'
type SnapshotFailure =
  | 'timeout'
  | 'request-failed'
  | 'stale-snapshot'
  | 'invalid-snapshot'
  | 'reconcile-failed'
  | 'commit-uncertain'

interface Recovery {
  readonly startedAt: number
  reason: RecoveryReason
  attempts: number
  failure: SnapshotFailure | null
}

export interface SnapshotRequest {
  readonly attempt: number
  readonly minimumCursor: number
  readonly deadline: number
}

export type LiveStep =
  | { readonly type: 'idle' }
  | { readonly type: 'request-snapshot'; readonly request: SnapshotRequest }
  | {
      readonly type: 'batch'
      readonly fromSequence: number
      readonly throughSequence: number
      readonly sourceEvents: number
      readonly coalescedEvents: number
      readonly result: GraphBatchMutationResult
    }

function isCursor(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

function isId(value: GraphId): boolean {
  return typeof value === 'string' || Number.isFinite(value)
}

/**
 * One ordered stream and one store. Drive step() on a host schedule and
 * return each snapshot with its original request object.
 */
export class LiveUpdateBuffer {
  private readonly pending = new Map<number, LiveEvent>()
  private readonly options: BufferOptions
  private applied: number | null = null
  private seen = 0
  private snapshotFloor = 0
  private needsSnapshot = true
  private blocked = false
  private committing = false
  private request: SnapshotRequest | null = null
  private retryAt = 0
  private recovery: Recovery | null
  private lastRecovery:
    (Readonly<Recovery> & { readonly durationMs: number }) | null = null
  private batchFailure: 'rejected' | 'commit-uncertain' | null = null
  private peak = 0
  private coalesced = 0
  private superseded = 0
  private discarded = 0
  private duplicates = 0
  private overflows = 0
  private gaps = 0

  constructor(
    private readonly store: GraphStore<StationData, LinkData>,
    options: BufferOptions
  ) {
    const {
      capacity,
      eventsPerStep,
      maxSnapshotAttempts,
      snapshotTimeoutMs,
      retryDelayMs
    } = options
    if (
      ![capacity, eventsPerStep, maxSnapshotAttempts].every(
        (count) => Number.isSafeInteger(count) && count > 0
      ) ||
      eventsPerStep > capacity ||
      !Number.isFinite(snapshotTimeoutMs) ||
      snapshotTimeoutMs <= 0 ||
      !Number.isFinite(retryDelayMs) ||
      retryDelayMs <= 0
    ) {
      throw new RangeError('Invalid live-update buffer limits.')
    }
    this.options = { ...options }
    this.recovery = {
      reason: 'initial',
      attempts: 0,
      startedAt: options.now(),
      failure: null
    }
  }

  status() {
    const phase = this.blocked
      ? 'blocked'
      : this.needsSnapshot
        ? 'recovering'
        : this.pending.size > 0
          ? 'draining'
          : 'current'
    return {
      phase,
      appliedThrough: this.applied,
      observedThrough: this.seen,
      sdkVersion: this.store.getVersion(),
      backlog: this.pending.size,
      maxBacklog: this.peak,
      capacity: this.options.capacity,
      coalescedEvents: this.coalesced,
      coveredBySnapshotEvents: this.superseded,
      discardedEvents: this.discarded,
      duplicateOrOldEvents: this.duplicates,
      overflows: this.overflows,
      gaps: this.gaps,
      minimumSnapshotCursor: this.needsSnapshot ? this.snapshotFloor : null,
      snapshotInFlight: this.request !== null,
      recovery: this.recovery && { ...this.recovery },
      lastRecovery: this.lastRecovery && { ...this.lastRecovery },
      batchFailure: this.batchFailure
    } as const
  }

  receive(event: LiveEvent): void {
    this.assertOutsideCommit()
    const sequence = event.sequence
    if (!isCursor(sequence) || sequence === 0) {
      this.beginRecovery('invalid-event', this.seen)
      this.discarded++
      this.stopRecovery()
      return
    }
    if (sequence <= this.seen) {
      this.duplicates++
      return
    }
    const expected = this.seen + 1
    this.seen = sequence
    if (this.blocked) {
      this.snapshotFloor = sequence
      this.discarded++
      return
    }
    if (
      event.type === 'structure'
        ? event.operation.type === 'add-edge' && !isId(event.operation.edge.id)
        : !Number.isFinite(event.value) || !isId(event.id)
    ) {
      this.beginRecovery('invalid-event', sequence)
      this.discarded++
      return
    }
    if (sequence !== expected) {
      this.gaps++
      this.beginRecovery('gap', sequence - 1)
    } else if (this.pending.size === this.options.capacity) {
      this.overflows++
      this.beginRecovery('overflow', sequence - 1)
    }
    this.pending.set(sequence, event)
    this.peak = Math.max(this.peak, this.pending.size)
  }

  step(): LiveStep {
    this.assertOutsideCommit()
    if (this.blocked) return { type: 'idle' }
    if (!this.needsSnapshot) return this.drain()

    const now = this.options.now()
    if (this.request && now >= this.request.deadline)
      this.snapshotFailed('timeout')
    if (this.blocked || this.request || now < this.retryAt)
      return { type: 'idle' }

    const recovery = this.recovery!
    if (recovery.attempts === this.options.maxSnapshotAttempts) {
      this.stopRecovery()
      return { type: 'idle' }
    }
    this.request = Object.freeze({
      attempt: ++recovery.attempts,
      minimumCursor: this.snapshotFloor,
      deadline: now + this.options.snapshotTimeoutMs
    })
    return { type: 'request-snapshot', request: this.request }
  }

  acceptSnapshot(request: SnapshotRequest, snapshot: LiveSnapshot): boolean {
    this.assertOutsideCommit()
    if (!this.activeRequest(request)) return false
    if (!isCursor(snapshot.cursor) || !Array.isArray(snapshot.graph?.edges))
      return this.snapshotFailed('invalid-snapshot')
    if (snapshot.cursor < this.snapshotFloor)
      return this.snapshotFailed('stale-snapshot')

    const before = this.store.getVersion()
    this.committing = true
    try {
      reconcileGraph(this.store, snapshot.graph, {
        mode: 'replace',
        positions: 'preserve'
      })
    } catch {
      return this.snapshotFailed(
        this.store.getVersion() === before
          ? 'reconcile-failed'
          : 'commit-uncertain'
      )
    } finally {
      this.committing = false
    }

    // Only entries after the snapshot cursor may be replayed. This tail is
    // contiguous because each gap or overflow discards the earlier queue.
    for (const sequence of this.pending.keys()) {
      if (sequence > snapshot.cursor) break
      this.pending.delete(sequence)
      this.superseded++
    }
    this.applied = snapshot.cursor
    this.seen = Math.max(this.seen, snapshot.cursor)
    this.request = null
    this.needsSnapshot = false
    this.batchFailure = null
    this.finishRecoveryIfCurrent()
    return true
  }

  rejectSnapshot(request: SnapshotRequest): void {
    this.assertOutsideCommit()
    if (this.activeRequest(request)) this.snapshotFailed('request-failed')
  }

  /** Restart recovery on the same source stream and invalidate its active request. */
  reset(): void {
    this.assertOutsideCommit()
    this.request = null
    this.recovery = null
    this.blocked = false
    this.retryAt = 0
    this.beginRecovery('reset', this.seen)
  }

  private assertOutsideCommit(): void {
    if (this.committing)
      throw new Error(
        'Drive the live buffer outside synchronous graph observers.'
      )
  }

  private drain(): LiveStep {
    if (this.pending.size === 0) return { type: 'idle' }
    const fromSequence = this.applied! + 1
    const sourceEvents = Math.min(this.options.eventsPerStep, this.pending.size)
    const throughSequence = fromSequence + (sourceEvents - 1)
    const before = this.store.getVersion()
    this.committing = true
    try {
      const operations = this.compileBatch(sourceEvents)
      const result = this.store.applyBatch(operations, {
        id: `live:${fromSequence}-${throughSequence}`
      })
      for (let sequence = fromSequence; sequence <= throughSequence; sequence++)
        this.pending.delete(sequence)
      this.applied = throughSequence
      const coalescedEvents = sourceEvents - operations.length
      this.coalesced += coalescedEvents
      this.finishRecoveryIfCurrent()
      return {
        type: 'batch',
        fromSequence,
        throughSequence,
        sourceEvents,
        coalescedEvents,
        result
      }
    } catch {
      // Older SDKs may throw from an observer after committing. A changed
      // SDK version cannot prove which source cursor the host safely observed.
      this.batchFailure =
        this.store.getVersion() === before ? 'rejected' : 'commit-uncertain'
      this.beginRecovery('batch-failed', this.seen)
      return { type: 'idle' }
    } finally {
      this.committing = false
    }
  }

  private compileBatch(sourceEvents: number): Operation[] {
    const operations: Operation[] = []
    const stationData = new Map<string, StationData | undefined>()
    const linkData = new Map<string, LinkData | undefined>()
    const samples = new Map<string, Exclude<LiveEvent, { type: 'structure' }>>()

    const flushSamples = () => {
      for (const event of samples.values()) {
        const key = String(event.id)
        // update-*-data replaces the entire payload. Read the draft payload
        // if an earlier operation in this batch already wrote the element.
        if (event.type === 'station-load') {
          const previous = stationData.has(key)
            ? stationData.get(key)
            : this.store.getNode(event.id)?.data
          const data = { ...previous, load: event.value }
          operations.push({ type: 'update-node-data', id: event.id, data })
          stationData.set(key, data)
        } else {
          const previous = linkData.has(key)
            ? linkData.get(key)
            : this.store.getEdge(event.id)?.data
          const data = { ...previous, throughput: event.value }
          operations.push({ type: 'update-edge-data', id: event.id, data })
          linkData.set(key, data)
        }
      }
      samples.clear()
    }

    let remaining = sourceEvents
    for (const event of this.pending.values()) {
      if (event.type === 'structure') {
        flushSamples()
        const operation = event.operation
        operations.push(operation)
        if (operation.type === 'add-node')
          stationData.set(String(operation.node.id), operation.node.data)
        if (operation.type === 'add-edge')
          linkData.set(String(operation.edge.id), operation.edge.data)
        // GraphStore validates existence in order, including links removed by
        // node removal. Only a later add can supply a new payload for that ID.
      } else {
        // GraphStore normalizes numeric and string forms within each ID space.
        samples.set(`${event.type}:${String(event.id)}`, event)
      }
      if (--remaining === 0) break
    }
    flushSamples()
    return operations
  }

  private beginRecovery(reason: RecoveryReason, minimumCursor: number): void {
    this.discarded += this.pending.size
    this.pending.clear()
    this.needsSnapshot = true
    this.snapshotFloor = Math.max(this.snapshotFloor, minimumCursor)
    this.recovery ??= {
      reason,
      attempts: 0,
      startedAt: this.options.now(),
      failure: null
    }
    this.recovery.reason = reason
  }

  private activeRequest(request: SnapshotRequest): boolean {
    if (request !== this.request) return false
    if (this.options.now() >= request.deadline)
      return this.snapshotFailed('timeout')
    return true
  }

  private snapshotFailed(failure: SnapshotFailure): false {
    const recovery = this.recovery!
    recovery.failure = failure
    this.request = null
    this.retryAt = this.options.now() + this.options.retryDelayMs
    if (recovery.attempts === this.options.maxSnapshotAttempts)
      this.stopRecovery()
    return false
  }

  private stopRecovery(): void {
    this.snapshotFloor = Math.max(this.snapshotFloor, this.seen)
    this.discarded += this.pending.size
    this.pending.clear()
    this.request = null
    this.blocked = true
  }

  private finishRecoveryIfCurrent(): void {
    if (this.pending.size > 0 || !this.recovery) return
    this.lastRecovery = {
      ...this.recovery,
      durationMs: this.options.now() - this.recovery.startedAt
    }
    this.recovery = null
  }
}
