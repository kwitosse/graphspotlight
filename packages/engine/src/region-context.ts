import type {
  GraphRegionCaptureData,
  GraphRegionContext,
  GraphRegionProposal
} from '@graphspotlight/renderer'

interface Host {
  valid(): boolean
  release(context: GraphRegionContext): void
}
/** One geometry capture becomes one lightweight pending guard; never an engine clone. */
export function createRegionContext(
  initial: GraphRegionCaptureData,
  initialHost: Host
): GraphRegionContext {
  let data: GraphRegionCaptureData | null = initial,
    host: Host | null = initialHost,
    active = true,
    reason = 'ended'
  const listeners = new Set<(reason: string) => void>()
  const end = (nextReason = 'ended') => {
    if (!active) return
    active = false
    reason = nextReason
    data = null
    const owned = host
    host = null
    const callbacks = [...listeners]
    listeners.clear()
    const errors: unknown[] = []
    try {
      owned?.release(context)
    } catch (error) {
      errors.push(error)
    }
    for (const callback of callbacks)
      try {
        callback(reason)
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Region cleanup failed.')
  }
  const current = () => {
    if (active && host?.valid() !== true) end('owner-changed')
    return active
  }
  const context: GraphRegionContext = Object.freeze({
    getData: () => data,
    isCurrent: current,
    end,
    onInvalidated(listener: (reason: string) => void) {
      if (typeof listener !== 'function')
        throw new TypeError('Invalid region listener.')
      if (!active) {
        listener(reason)
        return () => {}
      }
      if (listeners.size >= 32)
        throw new RangeError('Region listener budget exceeded.')
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    prepareProposal(proposalId: number): GraphRegionProposal | null {
      if (!Number.isSafeInteger(proposalId) || proposalId < 1)
        throw new TypeError('Invalid region proposal ID.')
      if (!current()) return null
      data = null
      return Object.freeze({ kind: 'region', proposalId, isCurrent: current })
    }
  })
  return context
}
