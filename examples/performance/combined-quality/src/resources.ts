export const QUALITY_RESOURCES = [
  'sessions',
  'observers',
  'frames',
  'workers',
  'requests',
  'assets',
  'presenters'
] as const
export type QualityResource = (typeof QUALITY_RESOURCES)[number]
export type QualityResourceCounts = Readonly<Record<QualityResource, number>>

/** Scalar-only instrumentation; never retains a graph, DOM node or resource callback. */
export function createQualityLedger() {
  const counts = Object.fromEntries(
    QUALITY_RESOURCES.map((kind) => [kind, 0])
  ) as Record<QualityResource, number>
  const peaks = { ...counts }
  return {
    acquire(kind: QualityResource): () => void {
      counts[kind]++
      peaks[kind] = Math.max(peaks[kind], counts[kind])
      let active = true
      return () => {
        if (active) {
          active = false
          counts[kind]--
        }
      }
    },
    snapshot(): QualityResourceCounts {
      return Object.freeze({ ...counts })
    },
    peak(): QualityResourceCounts {
      return Object.freeze({ ...peaks })
    },
    assertEmpty() {
      if (Object.values(counts).some((value) => value !== 0))
        throw new Error(`Retained owned resources: ${JSON.stringify(counts)}`)
    }
  }
}
export type QualityLedger = ReturnType<typeof createQualityLedger>

export interface QualityClock {
  now(): number
  requestFrame(callback: (time: number) => void): unknown
  cancelFrame(handle: unknown): void
}
/** Tracks only opaque handles/release counters; active engine callbacks stay with native RAF. */
export function createQualityFrameClock(
  ledger: QualityLedger,
  native: QualityClock = {
    now: () => performance.now(),
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (handle) => cancelAnimationFrame(handle as number)
  }
) {
  interface Token {
    handle: unknown
    release: () => void
    active: boolean
  }
  const active = new Set<Token>()
  let disposed = false
  const forget = (token: Token) => {
    if (!token.active) return
    token.active = false
    active.delete(token)
    token.release()
  }
  const cancelFrame = (handle: unknown) => {
    const token = handle as Token
    if (!active.has(token)) return
    try {
      native.cancelFrame(token.handle)
    } finally {
      forget(token)
    }
  }
  return {
    now: () => native.now(),
    requestFrame(callback: (time: number) => void): unknown {
      if (disposed) throw new Error('Quality frame clock is disposed.')
      const token: Token = {
        handle: undefined,
        release: ledger.acquire('frames'),
        active: true
      }
      active.add(token)
      let requesting = true,
        synchronous = false
      try {
        token.handle = native.requestFrame((time) => {
          if (requesting) {
            synchronous = true
            return
          }
          if (!token.active) return
          forget(token)
          callback(time)
        })
        requesting = false
        if (synchronous) {
          cancelFrame(token)
          throw new Error('Quality frames must be asynchronous.')
        }
      } catch (error) {
        forget(token)
        throw error
      }
      return token
    },
    cancelFrame,
    get pending() {
      return active.size
    },
    dispose() {
      if (disposed) return
      disposed = true
      const errors: unknown[] = []
      for (const token of [...active])
        try {
          cancelFrame(token)
        } catch (error) {
          errors.push(error)
        }
      if (errors.length)
        throw new AggregateError(errors, 'Quality frame cleanup failed.')
    }
  }
}
