import type { GraphId, InternalGraphId } from './types.js'

export const GENERATED_EDGE_ID_PREFIX = '__edge:'

export function isValidGraphId(value: unknown): value is GraphId {
  return (
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
}

export function normalizeGraphId(id: GraphId): InternalGraphId {
  return String(id)
}

/**
 * Whether one key comes before another when shorter keys go first, so that
 * `e10` follows `e9`. Ids that count up are in this order.
 */
export function isKeyBefore(a: InternalGraphId, b: InternalGraphId): boolean {
  return a.length === b.length ? a < b : a.length < b.length
}

export function createGeneratedEdgeId(
  sourceKey: InternalGraphId,
  targetKey: InternalGraphId,
  sequence: number
): GraphId {
  return `${GENERATED_EDGE_ID_PREFIX}${sourceKey}->${targetKey}:${sequence}`
}

/**
 * The first sequence that cannot collide with an existing edge ID. A reloaded
 * graph supplies the generated IDs of an earlier store as explicit IDs.
 */
export function sequenceAfterEdgeId(sequence: number, id: GraphId): number {
  if (typeof id !== 'string' || !id.startsWith(GENERATED_EDGE_ID_PREFIX))
    return sequence
  const used = Number(/:(\d+)$/.exec(id)?.[1])
  return used >= sequence && Number.isSafeInteger(used + 1)
    ? used + 1
    : sequence
}

export function createDirectedPairKey(
  sourceKey: InternalGraphId,
  targetKey: InternalGraphId
): string {
  // Encode both endpoint boundaries, including any separators within an ID.
  return JSON.stringify([sourceKey, targetKey])
}

export function createUndirectedPairKey(
  sourceKey: InternalGraphId,
  targetKey: InternalGraphId
): string {
  return sourceKey <= targetKey
    ? createDirectedPairKey(sourceKey, targetKey)
    : createDirectedPairKey(targetKey, sourceKey)
}
