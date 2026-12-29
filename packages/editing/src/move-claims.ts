import type { NodePositionUpdate } from '@graphspotlight/core'

type Claim = (from: readonly NodePositionUpdate[]) => boolean

const claims = new WeakMap<object, Set<Claim>>()

/** Registers who records some moves of an engine on their own. */
export function claimMoves(engine: object, claim: Claim): () => void {
  const all = claims.get(engine) ?? new Set()
  claims.set(engine, all.add(claim))
  return () => void all.delete(claim)
}

export const isMoveClaimed = (
  engine: object,
  from: readonly NodePositionUpdate[]
): boolean => [...(claims.get(engine) ?? [])].some((claim) => claim(from))
