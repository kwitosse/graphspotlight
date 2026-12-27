/** Inject an animation clock without replacing the engine render scheduler. */
export interface GraphAnimationScheduler {
  /** Return finite timestamps; frame callbacks must run asynchronously. */
  now(): number
  requestFrame(callback: (time: number) => void): unknown
  cancelFrame(handle: unknown): void
}
export interface GraphAnimationOptions {
  readonly durationMs?: number
  readonly reducedMotion?: boolean
  readonly easing?: 'linear' | 'ease-in-out' | 'ease-out'
  readonly scheduler?: GraphAnimationScheduler
}
export interface GraphAnimationResult {
  readonly status: 'completed' | 'cancelled'
}
export interface GraphAnimationHandle {
  readonly finished: Promise<GraphAnimationResult>
  cancel(): void
}
export interface GraphAnimationController extends GraphAnimationHandle {
  start(): void
}

/** How far a movement has come after this share of its time. */
export const ease = (
  easing: NonNullable<GraphAnimationOptions['easing']>,
  time: number
): number =>
  easing === 'linear'
    ? time
    : easing === 'ease-out'
      ? time * (2 - time)
      : time * time * (3 - 2 * time)

export function createAnimationController(
  options: GraphAnimationOptions,
  callbacks: {
    frame(progress: number, final: boolean): void
    complete(seal: () => void): void | false
    cancel(): void
  }
): GraphAnimationController {
  const duration = options.durationMs ?? 300
  if (!Number.isFinite(duration) || duration < 0)
    throw new Error('Animation duration must be finite and nonnegative.')
  if (
    options.easing !== undefined &&
    options.easing !== 'linear' &&
    options.easing !== 'ease-in-out' &&
    options.easing !== 'ease-out'
  )
    throw new Error('Unknown animation easing.')
  const source = options.scheduler ?? defaultAnimationScheduler
  if (
    [source.now, source.requestFrame, source.cancelFrame].some(
      (method) => typeof method !== 'function'
    )
  )
    throw new TypeError(
      'Animation scheduler must provide now, requestFrame and cancelFrame methods.'
    )
  const scheduler = {
    now: source.now.bind(source),
    requestFrame: source.requestFrame.bind(source),
    cancelFrame: source.cancelFrame.bind(source)
  }
  const easing = options.easing ?? 'ease-in-out'
  const reduced = options.reducedMotion ?? prefersReducedMotion()
  let resolve!: (result: GraphAnimationResult) => void
  let reject!: (error: unknown) => void
  const finished = new Promise<GraphAnimationResult>((done, fail) => {
    resolve = done
    reject = fail
  })
  let active = false,
    terminal = false,
    settled = false,
    cleanupPerformed = false,
    start = 0
  let scheduled: { handle: unknown } | null = null
  const clear = (): void => {
    const frame = scheduled
    scheduled = null
    if (frame !== null) scheduler.cancelFrame(frame.handle)
  }
  const cleanup = (): unknown[] => {
    if (cleanupPerformed) return []
    cleanupPerformed = true
    const errors: unknown[] = []
    try {
      clear()
    } catch (error) {
      errors.push(error)
    }
    try {
      callbacks.cancel()
    } catch (error) {
      errors.push(error)
    }
    return errors
  }
  const fail = (error: unknown): void => {
    if (settled) return
    terminal = true
    cleanup()
    settled = true
    reject(error)
  }
  const cancel = (): void => {
    if (terminal) return
    terminal = true
    const errors = cleanup()
    settled = true
    if (errors.length) reject(errors[0])
    else resolve(Object.freeze({ status: 'cancelled' }))
  }
  const request = (): void => {
    let requesting = true,
      synchronous = false
    const handle = scheduler.requestFrame((time) => {
      if (requesting) {
        synchronous = true
        return
      }
      advance(time)
    })
    requesting = false
    scheduled = { handle }
    if (synchronous)
      throw new Error(
        'Animation scheduler frame callbacks must be asynchronous.'
      )
  }
  const advance = (time: number): void => {
    if (terminal) return
    scheduled = null
    try {
      if (!Number.isFinite(time))
        throw new Error('Animation timestamps must be finite.')
      const raw =
        duration === 0 || reduced
          ? 1
          : Math.max(0, Math.min(1, (time - start) / duration))
      callbacks.frame(ease(easing, raw), raw === 1)
      if (terminal) return
      if (raw === 1) {
        const applied = callbacks.complete(() => {
          terminal = true
        })
        if (settled) return
        if (applied === false) {
          cancel()
          return
        }
        terminal = true
        settled = true
        resolve(Object.freeze({ status: 'completed' }))
      } else request()
    } catch (error) {
      fail(error)
    }
  }
  return Object.freeze({
    finished,
    start() {
      if (active || terminal) return
      active = true
      try {
        start = scheduler.now()
        if (!Number.isFinite(start))
          throw new Error('Animation timestamps must be finite.')
        if (duration === 0 || reduced) advance(start)
        else {
          callbacks.frame(0, false)
          if (!terminal) request()
        }
      } catch (error) {
        fail(error)
      }
    },
    cancel
  })
}

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches

export const defaultAnimationScheduler: GraphAnimationScheduler = {
  now: () =>
    typeof performance === 'undefined' ? Date.now() : performance.now(),
  requestFrame(callback) {
    return typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(callback)
      : setTimeout(() => callback(defaultAnimationScheduler.now()), 16)
  },
  cancelFrame(handle) {
    if (typeof cancelAnimationFrame === 'function')
      cancelAnimationFrame(handle as number)
    else clearTimeout(handle as ReturnType<typeof setTimeout>)
  }
}
