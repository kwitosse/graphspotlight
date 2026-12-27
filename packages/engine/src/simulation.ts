import type { GraphId, InternalGraphId, Point } from '@graphspotlight/core'
import type {
  LayoutInput,
  LayoutNodePosition,
  SimulationContext,
  SimulationFrame,
  SimulationSession,
  SimulationSource
} from '@graphspotlight/layouts'
import { validateSimulationFrame } from '@graphspotlight/layouts/runtime'
import type { GraphAnimationScheduler } from './animation.js'

export type GraphSimulationStatus =
  | 'starting'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'stabilized'
  | 'cancelled'
  | 'error'
export interface GraphSimulationProgress {
  readonly sequence: number
  readonly tick: number
  readonly alpha: number
}
export interface GraphSimulationResult extends GraphSimulationProgress {
  readonly status: 'stopped' | 'stabilized' | 'cancelled' | 'error'
  readonly reason: string
  readonly committed: boolean
  readonly appliedVersion?: number
  readonly error?: unknown
}
export interface GraphSimulationOptions {
  readonly scheduler?: GraphAnimationScheduler
  readonly preview?: boolean
  readonly maxFramesPerSecond?: number
  readonly ticksPerFrame?: number
  readonly maxTicks?: number
  readonly fixedNodeIds?: readonly GraphId[]
  readonly controlledNodeIds?: readonly GraphId[]
}
export interface GraphSimulationHandle {
  readonly finished: Promise<GraphSimulationResult>
  getStatus(): GraphSimulationStatus
  getProgress(): GraphSimulationProgress | null
  pause(): void
  resume(): void
  /** One complete numerical step/publication. Only permitted while paused and idle. */
  step(): Promise<void>
  reheat(alpha?: number): void
  stop(options?: { readonly commit?: boolean }): void
  cancel(reason?: string): void
  dispose(): void
}
export interface SimulationCommitState {
  readonly committed: boolean
  readonly appliedVersion?: number
}
export interface SimulationHost {
  valid(): boolean
  /** The nodes that are pinned right now. They can change at any time. */
  isPinned(key: InternalGraphId): boolean
  readonly hasPins: boolean
  publish(frame: SimulationFrame, moving: boolean): void
  clear(): void
  releaseMotion(): void
  commit(frame: SimulationFrame): void
  commitState(): SimulationCommitState
  event(
    type: 'started' | 'progress' | 'terminal',
    value?: GraphSimulationResult | GraphSimulationProgress
  ): void
}
export interface SimulationController extends GraphSimulationHandle {
  start(): void
  canDrag(id: GraphId): boolean
  drag(id: GraphId, position: Point): void
  dragMany(updates: readonly LayoutNodePosition[]): boolean
  endDrag(): void
}

/** Owns one session, clock, inflight request and unpublished frame. No engine/Worker internals. */
export function createSimulationController<N, E>(
  source: SimulationSource<N, E>,
  input: LayoutInput<N, E>,
  context: SimulationContext,
  options: GraphSimulationOptions,
  host: SimulationHost
): SimulationController {
  const fps = integer(options.maxFramesPerSecond ?? 30, 1, 60, 'Simulation FPS')
  const ticks = integer(
    options.ticksPerFrame ?? 1,
    1,
    256,
    'Simulation ticks per frame'
  )
  const maxTicks = integer(
    options.maxTicks ?? 10000,
    1,
    1000000,
    'Simulation tick budget'
  )
  const clock = options.scheduler ?? defaultClock
  if (
    [clock.now, clock.requestFrame, clock.cancelFrame].some(
      (method) => typeof method !== 'function'
    )
  )
    throw new TypeError('Invalid simulation scheduler.')
  const expected = new Map(input.nodes.map((node) => [node.key, node.id]))
  const canonical = new Map(
    input.nodes.map((node) => [node.key, node.position ?? { x: 0, y: 0 }])
  )
  const ids = new Map(
    input.nodes.map((node) => [node.key, { id: node.id, key: node.key }])
  )
  const locked = new Map(context.fixedNodes.map((node) => [node.key, node]))
  let status: GraphSimulationStatus = 'starting',
    started = false,
    terminal = false,
    finishing = false
  let session: SimulationSession | null = null,
    ready: Promise<void> | null = null
  let scheduled: { handle: unknown } | null = null
  let inflight = false,
    manualStep = false,
    sequence = 0,
    numericalTick = 0,
    lastTime = -Infinity,
    lastClock = -Infinity
  let pending: { frame: SimulationFrame; dragRevision: number } | null = null
  let published: SimulationFrame | null = null
  let lastProgress: GraphSimulationProgress | null = null
  let reheat: number | undefined
  let dragKeys = new Set<InternalGraphId>(),
    dragRevision = 0
  const overrides = new Map<InternalGraphId, LayoutNodePosition>()
  /** Where pinned nodes stay. A drag gives them a new place. */
  const held = new Map<InternalGraphId, LayoutNodePosition>()
  const holdPinned = (): void => {
    for (const key of held.keys()) if (!host.isPinned(key)) held.delete(key)
    if (!host.hasPins) return
    const places = new Map(
      published?.positions.map((node) => [node.key, node.position]) ?? canonical
    )
    for (const [key, id] of expected) {
      if (!host.isPinned(key)) continue
      const moved = overrides.get(key)
      if (moved) held.set(key, moved)
      else if (!held.has(key))
        held.set(key, Object.freeze({ id, key, position: places.get(key)! }))
    }
  }
  const abort = new AbortController()
  let resolve!: (result: GraphSimulationResult) => void
  const finished = new Promise<GraphSimulationResult>((done) => {
    resolve = done
  })
  const progress = (): GraphSimulationProgress | null => lastProgress
  const cancelClock = (): void => {
    const frame = scheduled
    scheduled = null
    if (frame) clock.cancelFrame(frame.handle)
  }
  const release = (): unknown[] => {
    const errors: unknown[] = []
    for (const cleanup of [
      cancelClock,
      () => abort.abort(),
      () => {
        const owned = session
        session = null
        owned?.dispose()
      },
      host.releaseMotion,
      host.clear
    ]) {
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    }
    pending = null
    return errors
  }
  const finalEvent = (
    kind: GraphSimulationResult['status'],
    reason: string,
    error?: unknown
  ): void => {
    if (terminal) return
    terminal = true
    status = kind
    const result: GraphSimulationResult = Object.freeze({
      sequence: published?.sequence ?? 0,
      tick: published?.tick ?? 0,
      alpha: published?.alpha ?? 1,
      status: kind,
      reason,
      ...host.commitState(),
      ...(error === undefined ? {} : { error })
    })
    // Settle even if an integration supplies a failing event observer.
    try {
      host.event('terminal', result)
    } finally {
      resolve(result)
      // A retained terminal handle should keep metrics, not the engine, source
      // graph, app data, transport or preview arrays alive.
      host = {
        valid: () => false,
        isPinned: () => false,
        hasPins: false,
        publish() {},
        clear() {},
        releaseMotion() {},
        commit() {},
        commitState: () => ({
          committed: result.committed,
          appliedVersion: result.appliedVersion
        }),
        event() {}
      }
      source = {
        name: 'finished',
        createSession() {
          throw new Error('Simulation is terminal.')
        }
      }
      input = { version: 0, nodes: [], edges: [], bounds: null }
      context = { fixedNodes: [] }
      expected.clear()
      canonical.clear()
      ids.clear()
      locked.clear()
      overrides.clear()
      held.clear()
      published = null
    }
  }
  const finish = (
    kind: GraphSimulationResult['status'],
    reason: string,
    commit: boolean,
    error?: unknown
  ): void => {
    if (terminal) return
    // A source observer may cancel/destroy reentrantly during our synchronous commit.
    if (finishing) {
      finalEvent(kind, reason, error)
      return
    }
    finishing = true
    const errors = release()
    try {
      if (
        error === undefined &&
        errors.length === 0 &&
        commit &&
        published &&
        published.positions.length > 0 &&
        host.valid()
      )
        host.commit(published)
    } catch (failure) {
      error = failure
    }
    if (terminal) return
    error ??= errors[0]
    finalEvent(
      error === undefined ? kind : 'error',
      error === undefined ? reason : 'failure',
      error
    )
  }
  const fail = (error: unknown): void =>
    finish('error', 'failure', false, error)
  const assertValid = (): boolean => {
    if (terminal || finishing) return false
    if (!host.valid()) {
      finish('cancelled', 'stale-input', false)
      return false
    }
    return true
  }
  const freezeFrame = (frame: SimulationFrame): SimulationFrame =>
    Object.freeze({
      ...frame,
      bounds: null,
      positions: Object.freeze(
        frame.positions.map((node) =>
          Object.freeze({
            ...node,
            position: Object.freeze({ ...node.position })
          })
        )
      )
    })
  const merged = (frame: SimulationFrame): SimulationFrame =>
    Object.freeze({
      ...frame,
      positions: Object.freeze(
        frame.positions.map(
          (node) => overrides.get(node.key) ?? held.get(node.key) ?? node
        )
      )
    })
  const publish = (entry: NonNullable<typeof pending>): void => {
    if (!assertValid()) return
    holdPinned()
    if (entry.dragRevision === dragRevision)
      for (const key of [...overrides.keys()])
        if (!dragKeys.has(key)) overrides.delete(key)
    const frame = merged(entry.frame)
    const previous = new Map(
      published?.positions.map((node) => [node.key, node.position]) ?? canonical
    )
    const moving = frame.positions.some((node) => {
      const from = previous.get(node.key)!
      return from.x !== node.position.x || from.y !== node.position.y
    })
    host.publish(frame, moving && status === 'running')
    if (!assertValid()) return
    // A render:before observer may stop before paint: it must not commit a
    // speculative target. Progress observers run only after complete publication.
    published = frame
    lastProgress = Object.freeze({
      sequence: frame.sequence,
      tick: frame.tick,
      alpha: frame.alpha
    })
    host.event('progress', progress()!)
    if (!assertValid()) return
    if (frame.settled && dragKeys.size === 0 && reheat === undefined)
      finish('stabilized', 'settled', true)
    else if (frame.tick >= maxTicks) finish('stopped', 'tick-budget', true)
  }
  const accept = (
    frame: SimulationFrame,
    requestedSequence: number,
    requestedTicks: number,
    revision: number
  ): void => {
    if (!assertValid()) return
    validateSimulationFrame(
      frame,
      expected,
      requestedSequence,
      numericalTick,
      numericalTick + requestedTicks
    )
    if (requestedSequence > 0 && frame.tick !== numericalTick + requestedTicks)
      throw new Error('Simulation reply did not complete the requested ticks.')
    const frameByKey = new Map(frame.positions.map((node) => [node.key, node]))
    for (const [key, pin] of locked) {
      const node = frameByKey.get(key)!
      if (
        node.position.x !== pin.position.x ||
        node.position.y !== pin.position.y
      )
        throw new Error('Simulation moved a fixed node.')
    }
    numericalTick = frame.tick
    pending = { frame: freezeFrame(frame), dragRevision: revision }
  }
  const requestStep = async (): Promise<void> => {
    if (!assertValid() || !session || inflight || numericalTick >= maxTicks)
      return
    inflight = true
    const requestedSequence = ++sequence,
      requestedTicks = Math.min(ticks, maxTicks - numericalTick),
      revision = dragRevision
    const alpha = reheat
    reheat = undefined
    holdPinned()
    const pins = [...locked.values()]
    for (const [key, node] of held)
      if (!locked.has(key) && !dragKeys.has(key)) pins.push(node)
    for (const key of dragKeys)
      if (overrides.has(key)) pins.push(overrides.get(key)!)
    try {
      const frame = await session.step(
        Object.freeze({
          sequence: requestedSequence,
          ticks: requestedTicks,
          pins: Object.freeze(pins),
          positionUpdates: Object.freeze([...overrides.values()]),
          ...(alpha === undefined ? {} : { alpha })
        })
      )
      accept(frame, requestedSequence, requestedTicks, revision)
    } catch (error) {
      if (!terminal) fail(error)
    } finally {
      inflight = false
    }
  }
  const requestFrame = (): void => {
    if (!assertValid() || status !== 'running' || scheduled !== null) return
    let requesting = true,
      synchronous = false
    const handle = clock.requestFrame((time) => {
      if (requesting) {
        synchronous = true
        return
      }
      scheduled = null
      if (!assertValid() || status !== 'running') return
      try {
        if (!Number.isFinite(time) || time < lastClock)
          throw new Error('Simulation clock must be finite and monotonic.')
        lastClock = time
        if (time - lastTime >= 1000 / fps) {
          if (pending) {
            const entry = pending
            pending = null
            lastTime = time
            publish(entry)
          }
          // A publication observer can synchronously pause the session.
          if (status === 'running' && !inflight && !pending) void requestStep()
        }
        requestFrame()
      } catch (error) {
        fail(error)
      }
    })
    requesting = false
    scheduled = { handle }
    if (synchronous)
      throw new Error('Simulation frame callbacks must be asynchronous.')
  }
  const handle: SimulationController = Object.freeze({
    finished,
    getStatus: () => status,
    getProgress: progress,
    start() {
      if (started || terminal) return
      started = true
      try {
        host.event('started')
        if (!assertValid()) return
        const now = clock.now()
        if (!Number.isFinite(now))
          throw new Error('Simulation clock must be finite.')
        lastClock = now
        // Finish started-event fanout, including reentrant starts/destroy, before
        // allocating a solver or Worker. runLayout uses the same lifecycle rule.
        ready = Promise.resolve()
          .then(async () => {
            if (!assertValid()) return
            const owned = await source.createSession(input, {
              ...context,
              signal: abort.signal
            })
            if (!owned || typeof owned.dispose !== 'function')
              throw new Error('Invalid simulation session.')
            if (terminal) {
              owned.dispose()
              return
            }
            session = owned
            if (typeof owned.step !== 'function')
              throw new Error('Invalid simulation session step method.')
            void owned.failure?.catch((error) => {
              if (!terminal) fail(error)
            })
            accept(owned.initialFrame, 0, 0, 0)
            if (!assertValid()) return
            if (status !== 'paused') {
              status = 'running'
              requestFrame()
            }
          })
          .catch((error) => {
            if (!terminal) fail(error)
          })
      } catch (error) {
        fail(error)
      }
    },
    pause() {
      if (terminal || finishing || status === 'paused') return
      status = 'paused'
      try {
        cancelClock()
        host.releaseMotion()
      } catch (error) {
        fail(error)
      }
    },
    resume() {
      if (terminal || finishing || status !== 'paused') return
      status = session ? 'running' : 'starting'
      try {
        if (session) requestFrame()
      } catch (error) {
        fail(error)
      }
    },
    async step() {
      if (
        terminal ||
        finishing ||
        status !== 'paused' ||
        inflight ||
        manualStep
      )
        throw new Error('Simulation step requires a paused, idle session.')
      manualStep = true
      try {
        await ready
        if (!assertValid() || status !== 'paused') return
        if (pending?.frame.sequence === 0) pending = null
        if (!pending) await requestStep()
        if (pending && !terminal) {
          const entry = pending
          pending = null
          publish(entry)
        }
      } catch (error) {
        fail(error)
      } finally {
        manualStep = false
      }
    },
    reheat(alpha = 1) {
      if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1)
        throw new RangeError(
          'Reheat alpha must be greater than zero and at most one.'
        )
      if (!terminal && !finishing) reheat = Math.max(reheat ?? 0, alpha)
    },
    stop(stopOptions: { readonly commit?: boolean } = {}) {
      finish('stopped', 'explicit-stop', stopOptions.commit !== false)
    },
    cancel(reason = 'explicit-cancel') {
      finish('cancelled', reason, false)
    },
    dispose() {
      finish('cancelled', 'disposed', false)
    },
    canDrag(id: GraphId) {
      const node = validId(id) ? ids.get(String(id)) : undefined
      return (
        !terminal && !finishing && node !== undefined && !locked.has(node.key)
      )
    },
    drag(id: GraphId, position: Point) {
      if (!handle.canDrag(id)) return
      handle.dragMany([{ id, key: ids.get(String(id))!.key, position }])
    },
    dragMany(updates: readonly LayoutNodePosition[]) {
      if (updates.length > 2048)
        throw new RangeError('Simulation drag member budget exceeded.')
      const next = new Map<InternalGraphId, LayoutNodePosition>()
      for (const update of updates) {
        if (!handle.canDrag(update.id))
          throw new Error('Simulation drag member is no longer available.')
        const node = ids.get(String(update.id))!
        if (
          next.has(node.key) ||
          update.key !== node.key ||
          !Number.isFinite(update.position.x) ||
          !Number.isFinite(update.position.y) ||
          Math.abs(update.position.x) > 1e9 ||
          Math.abs(update.position.y) > 1e9
        )
          throw new RangeError('Invalid simulation drag position.')
        next.set(
          node.key,
          Object.freeze({
            id: node.id,
            key: node.key,
            position: Object.freeze({ ...update.position })
          })
        )
      }
      if (terminal || finishing) return false
      dragKeys = new Set(next.keys())
      dragRevision++
      for (const [key, update] of next) overrides.set(key, update)
      reheat = 1
      const base = published ??
        pending?.frame ?? {
          sequence: 0,
          tick: 0,
          alpha: 1,
          settled: false,
          bounds: null,
          positions: input.nodes.map((node) => ({
            id: node.id,
            key: node.key,
            position: canonical.get(node.key)!
          }))
        }
      const preview = merged(base)
      if (published) published = preview
      try {
        host.publish(preview, false)
        return true
      } catch (error) {
        fail(error)
        return false
      }
    },
    endDrag() {
      if (dragKeys.size !== 0) {
        dragKeys = new Set()
        dragRevision++
        reheat = 1
      }
    }
  })
  return handle
}
function validId(id: unknown): id is GraphId {
  return (
    typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))
  )
}
function integer(
  value: number,
  minimum: number,
  maximum: number,
  name: string
): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new RangeError(`${name} must be between ${minimum} and ${maximum}.`)
  return value
}
const defaultClock: GraphAnimationScheduler = {
  now: () =>
    typeof performance === 'undefined' ? Date.now() : performance.now(),
  // rAF's frame timestamp can precede the performance.now() sampled at start.
  requestFrame: (callback) =>
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(() => callback(defaultClock.now()))
      : setTimeout(() => callback(defaultClock.now()), 16),
  cancelFrame: (handle) => {
    if (typeof cancelAnimationFrame === 'function')
      cancelAnimationFrame(handle as number)
    else clearTimeout(handle as ReturnType<typeof setTimeout>)
  }
}
