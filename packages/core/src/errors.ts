import type { GraphId } from './types.js'

export type GraphErrorCode =
  | 'INVALID_GRAPH'
  | 'INVALID_NODE'
  | 'INVALID_EDGE'
  | 'DUPLICATE_NODE_ID'
  | 'DUPLICATE_EDGE_ID'
  | 'GENERATED_EDGE_ID_COLLISION'
  | 'MISSING_EDGE_SOURCE'
  | 'MISSING_EDGE_TARGET'
  | 'UNKNOWN_NODE_ID'
  | 'UNKNOWN_EDGE_ID'
  | 'INVALID_POSITION'

export interface GraphIssue {
  code: GraphErrorCode
  message: string
  itemType?: 'graph' | 'node' | 'edge'
  itemId?: GraphId
  field?: string
}

/**
 * Thrown when graph data or a change to it is invalid. `code` names the first
 * problem and `issues` lists all of them.
 */
export class GraphError extends Error {
  readonly code: GraphErrorCode
  readonly issues: readonly GraphIssue[]

  constructor(issues: readonly GraphIssue[]) {
    const firstIssue = issues[0] ?? {
      code: 'INVALID_GRAPH' as const,
      message: 'Graph input is invalid.'
    }

    super(
      issues.length > 1
        ? `${firstIssue.message} (${issues.length} validation issues)`
        : firstIssue.message
    )

    this.name = 'GraphError'
    this.code = firstIssue.code
    this.issues = Object.freeze([...issues])
  }
}

/** Internal: throws a single graph-level `INVALID_GRAPH` issue for `field`. */
export function invalidGraph(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}
