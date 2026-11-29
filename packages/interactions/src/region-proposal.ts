import type {
  GraphRegionContext,
  GraphRegionProposal
} from '@graphspotlight/renderer'

/** The public handle keeps no controller/host closure after its scope ends. */
export function guardRegionPolicy(
  context: GraphRegionContext,
  base: GraphRegionProposal,
  validate: () => boolean
): GraphRegionProposal {
  let owner: {
    context: GraphRegionContext
    base: GraphRegionProposal
    validate: () => boolean
  } | null = { context, base, validate }
  const current = () => {
    const active = owner
    if (!active) return false
    try {
      if (
        active.base.isCurrent() &&
        active.validate() === true &&
        owner === active &&
        active.base.isCurrent()
      )
        return true
    } catch (error) {
      try {
        active.context.end('policy-error')
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          'Region policy and cleanup failed.'
        )
      }
      throw error
    }
    active.context.end('policy-changed')
    return false
  }
  context.onInvalidated(() => {
    owner = null
  })
  return Object.freeze({
    kind: 'region',
    proposalId: base.proposalId,
    isCurrent: current
  })
}
