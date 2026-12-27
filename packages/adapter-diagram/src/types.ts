import type { GraphAttributes, RawGraph } from '@graphspotlight/core'

/**
 * Text values of one node or edge: the attributes of a DOT file without its
 * drawing instructions, and `shape`, `link`, `tooltip` and `class` when set.
 */
export type DiagramValues = Readonly<Record<string, string>>

/** A subgraph. Fits the `groups` of the bindings and `engine.setViewGroups`. */
export interface DiagramGroup {
  readonly id: string
  readonly label: string
  readonly parentId?: string
  readonly nodeIds: readonly string[]
  readonly attributes?: Readonly<GraphAttributes>
}

export type DiagramDirection = 'TB' | 'BT' | 'LR' | 'RL'

export interface DiagramDocument {
  readonly graph: RawGraph<DiagramValues, DiagramValues>
  /** Parents come before their children. A node is in at most one group. */
  readonly groups: readonly DiagramGroup[]
  /** Reading direction, when the text names one. */
  readonly direction?: DiagramDirection
  /**
   * The directions of Mermaid subgraphs that name their own, by group ID. Fits
   * the `groupDirections` of `createHierarchicalLayout`.
   */
  readonly groupDirections?: Readonly<Record<string, DiagramDirection>>
  readonly title?: string
  /** One-based lines that mention a node or create an edge, by ID. */
  readonly lines: {
    readonly nodes: ReadonlyMap<string, readonly number[]>
    readonly edges: ReadonlyMap<string, number>
  }
}

export interface DiagramOptions {
  /** Maximum UTF-16 code units. Defaults to 10000000. */
  readonly maxCharacters?: number
  /** Defaults to 100000. */
  readonly maxNodes?: number
  /** Defaults to 200000. */
  readonly maxEdges?: number
  /** Defaults to 100. */
  readonly maxIssues?: number
}

export interface MermaidOptions extends DiagramOptions {
  /**
   * Leave out statements that cannot be read and list them in `issues`,
   * instead of failing. Useful while someone is typing. Defaults to false.
   */
  readonly skipInvalidStatements?: boolean
}

export type DiagramIssueCode =
  | 'DIAGRAM_OPTIONS'
  | 'DIAGRAM_LIMIT'
  /** The text breaks the rules of its language. */
  | 'DIAGRAM_SYNTAX'
  /** A Mermaid diagram type other than a flowchart. */
  | 'DIAGRAM_TYPE'
  /** Valid, but without a counterpart in a graph. */
  | 'DIAGRAM_UNSUPPORTED'
  /** Read in a way that differs from the original drawing. */
  | 'DIAGRAM_CHANGED'

export interface DiagramIssue {
  readonly code: DiagramIssueCode
  readonly message: string
  /** Successful results carry `info` only: content that was skipped or changed. */
  readonly severity: 'error' | 'info'
  /** One-based line. The first one when the issue occurs several times. */
  readonly line?: number
  /** One-based column in UTF-16 code units. */
  readonly column?: number
  /** How often the same issue occurs, when more than once. */
  readonly count?: number
}

export interface DiagramFailure {
  readonly ok: false
  readonly issues: readonly DiagramIssue[]
  readonly issuesTruncated: boolean
}

export type DiagramResult =
  | {
      readonly ok: true
      readonly document: DiagramDocument
      readonly issues: readonly DiagramIssue[]
      readonly issuesTruncated: boolean
    }
  | DiagramFailure
