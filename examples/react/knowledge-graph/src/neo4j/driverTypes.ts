// The parts of the official Neo4j driver's objects that this example reads.
// Rows from `neo4j-driver` 5 or newer fit without a conversion.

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
