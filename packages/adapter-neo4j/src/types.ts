import type { RawGraph, RawGraphInput } from '@graphspotlight/core'

/** Property values after conversion. They survive `JSON.stringify` unchanged. */
export type Neo4jValue =
  | string
  | number
  | boolean
  | null
  | Neo4jValue[]
  | { [key: string]: Neo4jValue }

export interface Neo4jNodeData {
  /** All labels of the node, in the order the database returned them. */
  labels: string[]
  properties: Record<string, Neo4jValue>
  /** True for a node that a relationship names but the result does not contain. */
  placeholder?: true
}

export interface Neo4jRelationshipData {
  type: string
  properties: Record<string, Neo4jValue>
}

export type Neo4jGraph = RawGraph<Neo4jNodeData, Neo4jRelationshipData>

/** `data` from a response of the Neo4j Query API. */
export interface Neo4jQueryApiData {
  readonly fields: readonly string[]
  readonly values: readonly (readonly unknown[])[]
}

/**
 * What `neo4jToGraph` reads: driver records or plain rows, the object that
 * `driver.executeQuery` resolves to, or the JSON body of the Query API.
 */
export type Neo4jResult =
  | readonly object[]
  | { readonly records: readonly object[] }
  | { readonly data: Neo4jQueryApiData; readonly errors?: readonly unknown[] }

export interface Neo4jNodeInfo extends Neo4jNodeData {
  readonly id: string
}

export interface Neo4jRelationshipInfo extends Neo4jRelationshipData {
  readonly id: string
  readonly source: string
  readonly target: string
}

export interface Neo4jGraphOptions {
  /**
   * What to do with a relationship whose start or end node is in neither the
   * result nor `addTo`. `placeholder` adds a stand-in node with
   * `data.placeholder: true`. `skip` leaves the relationship out. `keep` keeps
   * it without the node, for `createNeighborLoader` or `reconcileGraph` with a
   * store that already has the node.
   *
   * @defaultValue 'placeholder'
   */
  missingNodes?: 'placeholder' | 'skip' | 'keep'
  /**
   * A graph from an earlier call. The new result is merged into a copy of it.
   * Known nodes and edges get the new data and keep their positions, and a real
   * node replaces its placeholder.
   */
  addTo?: RawGraphInput<Neo4jNodeData, Neo4jRelationshipData>
  /**
   * Text on a node. By default the property `name` or `title`, then the first
   * label of the node. Placeholders are not passed in.
   */
  nodeLabel?: (node: Neo4jNodeInfo) => string | undefined
  /** Text on an edge. By default the relationship type. */
  relationshipLabel?: (
    relationship: Neo4jRelationshipInfo
  ) => string | undefined
}

export type Neo4jIssue =
  | {
      readonly code: 'MISSING_NODE'
      readonly message: string
      readonly nodeId: string
      /** The relationships in this result that need the node. */
      readonly relationshipIds: readonly string[]
    }
  | {
      /** The relationship does not say which nodes it connects. It is left out. */
      readonly code: 'INCOMPLETE_RELATIONSHIP'
      readonly message: string
      readonly relationshipId: string
    }
  | {
      /** There are rows, but none of them holds a node or a relationship. */
      readonly code: 'NO_GRAPH_VALUES'
      readonly message: string
    }

export interface Neo4jGraphResult {
  /** Ready for the `graph` prop, `engine.loadGraph` or `reconcileGraph`. */
  readonly graph: Neo4jGraph
  /** What was not complete. Empty when every relationship has both nodes. */
  readonly issues: readonly Neo4jIssue[]
}
