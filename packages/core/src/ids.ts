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

export function createGeneratedEdgeId(
  sourceKey: InternalGraphId,
  targetKey: InternalGraphId,
  sequence: number
): GraphId {
  return `${GENERATED_EDGE_ID_PREFIX}${sourceKey}->${targetKey}:${sequence}`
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
