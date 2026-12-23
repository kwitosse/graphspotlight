// The parts of the official Neo4j driver's objects that this example reads.
// Rows from `neo4j-driver` 5 or newer fit without a conversion.

/** Neo4j integers have 64 bits, so the driver wraps them in an object. */
export interface DriverInteger {
  inSafeRange(): boolean
  toNumber(): number
}

export interface DriverNode {
  elementId: string
  labels: string[]
  properties: Record<string, unknown>
}

export interface DriverRelationship {
  elementId: string
  type: string
  startNodeElementId: string
  endNodeElementId: string
  properties: Record<string, unknown>
}

export function isDriverInteger(value: unknown): value is DriverInteger {
  return (
    typeof value === 'object' &&
    value !== null &&
    'inSafeRange' in value &&
    'toNumber' in value
  )
}
