export interface Interval {
  start: number
  end: number
}
export interface LayoutInterval {
  id: number
  start: number
  end?: number
  inputNodes: number
  resultPositions?: number
  segmenterConstructs?: number
  segmentCalls?: number
  status: 'pending' | 'fulfilled' | 'rejected' | 'invalid'
}
export interface RenderInterval extends Interval {
  id: number
  width: number
  height: number
  nodes: number
  nativeMeasures: number
  segmenterConstructs?: number
  segmentCalls?: number
}
export interface TimerInterval {
  id: number
  layoutId: number
  scheduled: number
  callbackStart?: number
  callbackEnd?: number
}
export interface TraceReport {
  layouts: LayoutInterval[]
  renders: RenderInterval[]
  timers: TimerInterval[]
  lifecycle: { time: number; type: string; reason: string; version: number }[]
  layoutCalls: number
  renderCalls: number
  mountCalls: number
  nativeMeasures: number
  segmenterEnabled?: boolean
  segmenterConstructs?: number
  segmentCalls?: number
  segmenterProbe?: {
    constructors: number
    calls: number
    segments: number
    excludedFromWorkload: true
  }
  overflow: number
  restored: boolean
  cleanupErrors: string[]
}
export interface TraceTargets {
  layout: object
  renderer: object
  engine: object
  canvas: object
  timers: object
  intl?: object
  segmenter?: object
}
type Callable = (this: unknown, ...args: unknown[]) => unknown
const MAX_RECORDS = 256
const count = (value: unknown, key: string): number => {
  if (value === null || typeof value !== 'object') return 0
  const field = Reflect.get(value, key)
  return Array.isArray(field) ? field.length : 0
}
const message = (error: unknown) => {
  try {
    return error instanceof Error ? error.message : String(error)
  } catch {
    return 'Unserializable cleanup error'
  }
}

/** Diagnostic-only reversible wrappers. No graph, context, Promise or DOM object enters the report. */
export function installIncrementalTrace(
  targets: TraceTargets,
  now: () => number = () => performance.now()
) {
  const layouts: LayoutInterval[] = [],
    renders: RenderInterval[] = [],
    timers: TimerInterval[] = []
  const lifecycle: TraceReport['lifecycle'] = []
  const restorers: (() => boolean)[] = [],
    subscriptions: (() => void)[] = []
  const renderIds = new WeakMap<object, number>(),
    subscribed = new WeakSet<object>()
  const active = new Set<number>()
  let layoutCalls = 0,
    renderCalls = 0,
    mountCalls = 0,
    nativeMeasures = 0,
    segmenterConstructs = 0,
    segmentCalls = 0,
    overflow = 0,
    stopped = false
  let rendererSequence = 0,
    timerSequence = 0,
    finalReport: TraceReport | undefined
  let segmenterProbe: TraceReport['segmenterProbe']
  const segmenterEnabled = Boolean(targets.intl && targets.segmenter)
  function probeSegmenter() {
    if (!segmenterEnabled)
      throw new Error('Segmenter probe requires both wrappers')
    if (segmenterProbe) return segmenterProbe
    if (layoutCalls || renderCalls || stopped)
      throw new Error('Segmenter probe must precede workload')
    const constructorsBefore = segmenterConstructs,
      callsBefore = segmentCalls
    try {
      const constructor = Reflect.get(targets.intl!, 'Segmenter')
      const instance = Reflect.construct(constructor, [
        undefined,
        { granularity: 'grapheme' }
      ]) as object
      const parts = Reflect.apply(Reflect.get(instance, 'segment'), instance, [
        'a👨‍👩‍👧‍👦'
      ]) as Iterable<unknown>
      segmenterProbe = {
        constructors: segmenterConstructs - constructorsBefore,
        calls: segmentCalls - callsBefore,
        segments: Array.from(parts).length,
        excludedFromWorkload: true
      }
      return segmenterProbe
    } finally {
      segmenterConstructs = constructorsBefore
      segmentCalls = callsBefore
    }
  }
  function push<T>(records: T[], value: T) {
    if (stopped) return
    if (records.length < MAX_RECORDS) records.push(value)
    else overflow++
  }
  function patch(
    target: object,
    key: string,
    wrap: (original: Callable) => Callable
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key)
    const original = Reflect.get(target, key)
    if (typeof original !== 'function')
      throw new Error(`Missing diagnostic method: ${key}`)
    Object.defineProperty(target, key, {
      ...descriptor,
      configurable: descriptor?.configurable ?? true,
      writable: descriptor?.writable ?? true,
      value: wrap(original as Callable)
    })
    restorers.push(() => {
      if (descriptor) Object.defineProperty(target, key, descriptor)
      else Reflect.deleteProperty(target, key)
      return Reflect.get(target, key) === original
    })
  }
  function stop(): TraceReport {
    if (finalReport) return finalReport
    stopped = true
    const cleanupErrors: string[] = []
    const noteError = (error: unknown) => {
      if (cleanupErrors.length < MAX_RECORDS) cleanupErrors.push(message(error))
      else overflow++
    }
    let restored = true
    for (const off of subscriptions.splice(0)) {
      try {
        off()
      } catch (error) {
        noteError(error)
        restored = false
      }
    }
    for (const restore of restorers.splice(0).reverse()) {
      try {
        restored = restore() && restored
      } catch (error) {
        noteError(error)
        restored = false
      }
    }
    finalReport = {
      layouts: layouts.map((row) => ({ ...row })),
      renders: [...renders],
      timers: timers.map((row) => ({ ...row })),
      lifecycle: [...lifecycle],
      layoutCalls,
      renderCalls,
      mountCalls,
      nativeMeasures,
      segmenterEnabled,
      segmenterConstructs,
      segmentCalls,
      ...(segmenterProbe ? { segmenterProbe } : {}),
      overflow,
      restored,
      cleanupErrors
    }
    return finalReport
  }
  try {
    if (segmenterEnabled) {
      patch(
        targets.intl!,
        'Segmenter',
        (original) =>
          new Proxy(original, {
            construct(target, args, newTarget) {
              segmenterConstructs++
              return Reflect.construct(target, args, newTarget)
            }
          })
      )
      patch(
        targets.segmenter!,
        'segment',
        (original) =>
          function (...args) {
            segmentCalls++
            return Reflect.apply(original, this, args)
          }
      )
    }
    patch(
      targets.layout,
      'run',
      (original) =>
        function (...args) {
          const interval: LayoutInterval = {
            id: ++layoutCalls,
            start: now(),
            inputNodes: count(args[0], 'nodes'),
            status: 'pending'
          }
          push(layouts, interval)
          const constructorsBefore = segmenterConstructs,
            callsBefore = segmentCalls
          active.add(interval.id)
          const settle = (
            result: unknown,
            status: LayoutInterval['status']
          ) => {
            active.delete(interval.id)
            if (stopped) return
            interval.end = now()
            interval.status = status
            interval.segmenterConstructs =
              segmenterConstructs - constructorsBefore
            interval.segmentCalls = segmentCalls - callsBefore
            if (status === 'fulfilled')
              interval.resultPositions = count(result, 'positions')
          }
          try {
            const promise = Reflect.apply(original, this, args)
            const then =
              promise &&
              (typeof promise === 'object' || typeof promise === 'function')
                ? Reflect.get(promise, 'then')
                : undefined
            if (typeof then === 'function')
              Reflect.apply(then, promise, [
                (result: unknown) => settle(result, 'fulfilled'),
                () => settle(undefined, 'rejected')
              ])
            else settle(undefined, 'invalid')
            return promise // Preserve the public API's actual Promise identity.
          } catch (error) {
            settle(undefined, 'rejected')
            throw error
          }
        }
    )
    patch(
      targets.canvas,
      'measureText',
      (original) =>
        function (...args) {
          nativeMeasures++
          return Reflect.apply(original, this, args)
        }
    )
    patch(
      targets.renderer,
      'render',
      (original) =>
        function (...args) {
          renderCalls++
          const receiver = this as object
          let id = renderIds.get(receiver)
          if (id === undefined) {
            id = ++rendererSequence
            renderIds.set(receiver, id)
          }
          const start = now(),
            before = nativeMeasures,
            constructorsBefore = segmenterConstructs,
            callsBefore = segmentCalls
          try {
            return Reflect.apply(original, this, args)
          } finally {
            const snapshot = args[0] as
              { viewport?: { width?: number; height?: number } } | undefined
            push(renders, {
              id,
              start,
              end: now(),
              nativeMeasures: nativeMeasures - before,
              segmenterConstructs: segmenterConstructs - constructorsBefore,
              segmentCalls: segmentCalls - callsBefore,
              nodes: count(args[0], 'nodes'),
              width: snapshot?.viewport?.width ?? 0,
              height: snapshot?.viewport?.height ?? 0
            })
          }
        }
    )
    patch(
      targets.engine,
      'mount',
      (original) =>
        function (...args) {
          mountCalls++
          const receiver = this as object
          if (!subscribed.has(receiver)) {
            subscribed.add(receiver)
            const subscribe = Reflect.get(receiver, 'onLifecycle')
            if (typeof subscribe !== 'function')
              throw new Error('Missing public render lifecycle')
            if (subscriptions.length + 3 > MAX_RECORDS)
              throw new Error('Diagnostic listener limit exceeded')
            for (const type of [
              'render:scheduled',
              'render:before',
              'render:after'
            ]) {
              const off = Reflect.apply(subscribe, receiver, [
                type,
                (event: {
                  reason?: string
                  reasons?: readonly string[]
                  snapshotVersion?: number
                }) => {
                  push(lifecycle, {
                    time: now(),
                    type,
                    reason: event.reason ?? event.reasons?.join(',') ?? '',
                    version: event.snapshotVersion ?? -1
                  })
                }
              ])
              if (typeof off !== 'function')
                throw new Error('Lifecycle did not return cleanup')
              subscriptions.push(off as () => void)
            }
          }
          return Reflect.apply(original, this, args)
        }
    )
    patch(
      targets.timers,
      'setTimeout',
      (original) =>
        function (...args) {
          if (
            typeof args[0] !== 'function' ||
            args[1] !== 0 ||
            active.size !== 1
          )
            return Reflect.apply(original, this, args)
          const timer: TimerInterval = {
            id: ++timerSequence,
            layoutId: active.values().next().value!,
            scheduled: now()
          }
          push(timers, timer)
          const callback = args[0]
          return Reflect.apply(original, this, [
            function (this: unknown, ...values: unknown[]) {
              if (!stopped) timer.callbackStart = now()
              try {
                return Reflect.apply(callback, this, values)
              } finally {
                if (!stopped) timer.callbackEnd = now()
              }
            },
            ...args.slice(1)
          ])
        }
    )
  } catch (error) {
    stop()
    throw error
  }
  return { stop, probeSegmenter }
}

/** Disjoint interval union; nested painting and waits never count twice. */
export function union(
  intervals: readonly Interval[],
  window?: Interval
): Interval[] {
  const clipped = intervals
    .map(({ start, end }) => ({
      start: Math.max(start, window?.start ?? start),
      end: Math.min(end, window?.end ?? end)
    }))
    .filter(
      (row) =>
        Number.isFinite(row.start) &&
        Number.isFinite(row.end) &&
        row.end > row.start
    )
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const result: Interval[] = []
  for (const row of clipped) {
    const last = result.at(-1)
    if (last && row.start <= last.end) last.end = Math.max(last.end, row.end)
    else result.push({ ...row })
  }
  return result
}
const duration = (rows: readonly Interval[]) =>
  rows.reduce((total, row) => total + row.end - row.start, 0)
export function analyzeTrace(trace: TraceReport) {
  const layout = trace.layouts[0]
  const complete =
    trace.layoutCalls === 1 &&
    trace.layouts.length === 1 &&
    layout.status === 'fulfilled' &&
    layout.end !== undefined
  const controls = {
    singleExpectedLayout:
      complete && layout.inputNodes === 1025 && layout.resultPositions === 25,
    canvasAndNativeHit: trace.renderCalls > 0 && trace.nativeMeasures > 0,
    lifecycleHit:
      trace.mountCalls > 0 &&
      ['render:scheduled', 'render:before', 'render:after'].every((type) =>
        trace.lifecycle.some((row) => row.type === type)
      ),
    restored: trace.restored && trace.cleanupErrors.length === 0,
    bounded: trace.overflow === 0,
    segmenterControl:
      !trace.segmenterEnabled ||
      (trace.segmenterProbe?.constructors === 1 &&
        trace.segmenterProbe.calls === 1 &&
        trace.segmenterProbe.segments === 2)
  }
  const timers = trace.timers.filter((row) => row.layoutId === layout?.id)
  const sixYields =
    Object.values(controls).every(Boolean) &&
    timers.length === 6 &&
    timers.every(
      (row) =>
        row.callbackStart !== undefined &&
        row.callbackEnd !== undefined &&
        row.callbackStart >= row.scheduled &&
        row.callbackEnd >= row.callbackStart &&
        row.scheduled >= layout.start &&
        row.callbackEnd <= layout.end!
    )
  if (!complete) return { controls, sixYields, intervals: null }
  const window = { start: layout.start, end: layout.end! },
    renders = union(trace.renders, window)
  const waits = sixYields
    ? union(
        timers.map((row) => ({
          start: row.scheduled,
          end: row.callbackStart!
        })),
        window
      )
    : []
  const intersections = union(
    renders.flatMap((render) =>
      waits.map((wait) => ({
        start: Math.max(render.start, wait.start),
        end: Math.min(render.end, wait.end)
      }))
    )
  )
  const covered = union([...renders, ...waits]),
    wallMs = window.end - window.start
  return {
    controls,
    sixYields,
    intervals: {
      window,
      wallMs,
      renderMs: duration(renders),
      yieldWaitMs: sixYields ? duration(waits) : null,
      renderWithinYieldWaitMs: sixYields ? duration(intersections) : null,
      residualMs: sixYields ? Math.max(0, wallMs - duration(covered)) : null,
      renderIntervals: renders,
      yieldWaitIntervals: waits,
      interpretation:
        'Residual includes layout setup/ticks/finalization, other microtasks and instrumentation; it is not isolated CPU time or an acceptance result.'
    }
  }
}
