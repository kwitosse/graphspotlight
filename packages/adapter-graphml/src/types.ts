import type { RawGraph } from '@graphspotlight/core'
export type GraphMlScalar = string | number | boolean
export type GraphMlValues = Readonly<Record<string, GraphMlScalar>>
export type GraphMlType =
  'string' | 'boolean' | 'int' | 'long' | 'float' | 'double'
export type GraphMlDomain = 'graph' | 'node' | 'edge' | 'all'
export interface GraphMlKey {
  readonly id: string
  readonly domain: GraphMlDomain
  readonly type: GraphMlType
  readonly name?: string
  readonly defaultValue?: GraphMlScalar
}
export interface GraphMlDocument {
  readonly graph: RawGraph<GraphMlValues, GraphMlValues>
  readonly keys: readonly GraphMlKey[]
  readonly graphId?: string
  readonly edgeDefault: 'directed' | 'undirected'
  readonly graphData: GraphMlValues
}
export interface GraphMlOptions {
  readonly maxBytes?: number
  readonly maxElements?: number
  readonly maxDepth?: number
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxKeys?: number
  readonly maxDataEntries?: number
  readonly maxTextCharacters?: number
  readonly maxValueCharacters?: number
  /** Maximum ID and attribute-value characters, including namespace metadata. */
  readonly maxIdCharacters?: number
  readonly maxAttributes?: number
  readonly maxIssues?: number
}
export interface GraphMlIssue {
  readonly code:
    | 'XML_SYNTAX'
    | 'GRAPHML_STRUCTURE'
    | 'GRAPHML_UNSUPPORTED'
    | 'GRAPHML_VALUE'
    | 'GRAPHML_ID'
    | 'GRAPHML_REFERENCE'
    | 'GRAPHML_LIMIT'
    | 'GRAPHML_OPTIONS'
    | 'SCHEMA_HINT_IGNORED'
  readonly message: string
  /** Successful results carry `info` only: content that was skipped or changed. */
  readonly severity: 'error' | 'info'
  readonly line?: number
  readonly column?: number
  readonly itemId?: string
  readonly keyId?: string
}
export interface GraphMlReport {
  readonly normalizedNumericIds: number
  readonly dataEntries: number
  /**
   * Edges that were missing an ID or repeated one, by position in the file.
   * `originalId` holds a repeated ID. Always empty for exports.
   */
  readonly generatedEdgeIds: readonly {
    readonly ordinal: number
    readonly id: string
    readonly originalId?: string
  }[]
}
export interface GraphMlFailure {
  readonly ok: false
  readonly issues: readonly GraphMlIssue[]
  readonly issuesTruncated: boolean
}
export type GraphMlParseResult =
  | GraphMlFailure
  | {
      readonly ok: true
      readonly document: GraphMlDocument
      readonly issues: readonly GraphMlIssue[]
      readonly issuesTruncated: boolean
      readonly report: GraphMlReport
    }
export type GraphMlExportResult =
  | GraphMlFailure
  | {
      readonly ok: true
      readonly xml: string
      readonly issues: readonly GraphMlIssue[]
      readonly issuesTruncated: boolean
      readonly report: GraphMlReport
    }
