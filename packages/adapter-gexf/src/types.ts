import type { RawGraph } from '@graphspotlight/core'
export type GexfScalar = string | number | boolean
export type GexfValues = Readonly<Record<string, GexfScalar>>
export type GexfType =
  'string' | 'boolean' | 'integer' | 'long' | 'float' | 'double'
export interface GexfAttribute {
  readonly id: string
  readonly domain: 'node' | 'edge'
  readonly title: string
  readonly type: GexfType
  readonly defaultValue?: GexfScalar
}
export interface GexfEdgeMetadata {
  readonly kind?: string
  readonly weight?: number
}
export interface GexfDocument {
  readonly graph: RawGraph<GexfValues, GexfValues>
  readonly attributes: readonly GexfAttribute[]
  readonly edgeDefault: 'directed' | 'undirected'
  readonly edgeMetadata: Readonly<Record<string, GexfEdgeMetadata>>
  readonly meta?: Readonly<{
    creator?: string
    keywords?: string
    description?: string
    lastmodifieddate?: string
  }>
}
export interface GexfOptions {
  readonly maxBytes?: number
  readonly maxElements?: number
  readonly maxDepth?: number
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxKeys?: number
  readonly maxDataEntries?: number
  readonly maxTextCharacters?: number
  readonly maxValueCharacters?: number
  readonly maxIdCharacters?: number
  readonly maxAttributes?: number
  readonly maxIssues?: number
}
export interface GexfIssue {
  readonly code:
    | 'XML_SYNTAX'
    | 'GEXF_STRUCTURE'
    | 'GEXF_UNSUPPORTED'
    | 'GEXF_VALUE'
    | 'GEXF_ID'
    | 'GEXF_REFERENCE'
    | 'GEXF_LIMIT'
    | 'GEXF_OPTIONS'
    | 'SCHEMA_HINT_IGNORED'
  readonly message: string
  /** Successful results carry `info` only: content that was skipped or changed. */
  readonly severity: 'error' | 'info'
  readonly itemId?: string
  readonly keyId?: string
}
export interface GexfReport {
  readonly normalizedNumericIds: number
  readonly normalizedTokens: number
  readonly dataEntries: number
  readonly generatedEdgeIds: readonly {
    readonly ordinal: number
    readonly id: string
  }[]
}
export interface GexfFailure {
  readonly ok: false
  readonly issues: readonly GexfIssue[]
  readonly issuesTruncated: boolean
}
export type GexfParseResult =
  | GexfFailure
  | {
      readonly ok: true
      readonly document: GexfDocument
      readonly issues: readonly GexfIssue[]
      readonly issuesTruncated: boolean
      readonly report: GexfReport
    }
export type GexfExportResult =
  | GexfFailure
  | {
      readonly ok: true
      readonly xml: string
      readonly issues: readonly GexfIssue[]
      readonly issuesTruncated: boolean
      readonly report: GexfReport
    }
