import type { GraphErrorCode, GraphId, RawGraph } from '@graphspotlight/core'

export type CsvValues = Readonly<Record<string, string>>

export interface CsvRow {
  /** One-based physical line on which the record begins. */
  readonly line: number
  readonly values: CsvValues
}

export interface CsvTable {
  readonly columns: readonly string[]
  readonly headerLine: number
  readonly rows: readonly CsvRow[]
}

export interface CsvParseOptions {
  readonly delimiter?: string
  /** Maximum UTF-16 code units per input table; defaults to 10000000. */
  readonly maxCharacters?: number
  /** Data records per table, excluding header/empty lines; defaults to 100000. */
  readonly maxRows?: number
  readonly maxColumns?: number
  readonly maxIssues?: number
}

export type CsvIssueCode =
  | GraphErrorCode
  | 'CSV_OPTIONS'
  | 'CSV_SYNTAX'
  | 'CSV_HEADER'
  | 'CSV_ROW_LENGTH'
  | 'CSV_MAPPING'
  | 'CSV_LIMIT'

export interface CsvIssue {
  readonly code: CsvIssueCode
  readonly message: string
  readonly table?: 'nodes' | 'edges'
  readonly line?: number
  readonly column?: string
  /** One-based field ordinal, not a character offset. */
  readonly columnIndex?: number
  readonly field?: string
  readonly itemType?: 'graph' | 'node' | 'edge'
  readonly itemId?: GraphId
}

export interface CsvFailure {
  readonly ok: false
  readonly issues: readonly CsvIssue[]
  readonly issuesTruncated: boolean
}

export type CsvTableResult =
  { readonly ok: true; readonly table: CsvTable } | CsvFailure
export type CsvGraphResult =
  | { readonly ok: true; readonly graph: RawGraph<CsvValues, CsvValues> }
  | CsvFailure

export interface CsvNodeColumns {
  readonly id: string
  readonly label?: string
}

export interface CsvEdgeColumns {
  readonly source: string
  readonly target: string
  readonly id?: string
  readonly label?: string
  /**
   * Optional per-row direction column. Accepted cells, trimmed and
   * case-insensitive: `true`, `yes`, `1`, `directed` or `false`, `no`, `0`,
   * `undirected`. Blank cells keep core's default (directed); any other value
   * fails with `INVALID_EDGE` and `field: 'directed'`.
   */
  readonly directed?: string
}

export interface CsvGraphInput {
  readonly nodes: { readonly text: string; readonly columns: CsvNodeColumns }
  readonly edges?: { readonly text: string; readonly columns: CsvEdgeColumns }
}

export interface CsvGraphExportOptions {
  /** A single character supported by the CSV parser. Defaults to comma. */
  readonly delimiter?: string
  /** Prefix potential spreadsheet formulas with an apostrophe. Changes cell text. */
  readonly spreadsheetSafe?: boolean
  /**
   * Fields of the node `data` to add as columns: a list, or `'all'`. Lists and
   * objects become JSON. Without it, no data is written.
   */
  readonly nodeFields?: 'all' | readonly string[]
  /** The same for the edge `data`. */
  readonly edgeFields?: 'all' | readonly string[]
}

/** Names of the data fields that hold a value and are not in a table. */
export interface CsvOmittedFields {
  readonly nodes: readonly string[]
  readonly edges: readonly string[]
}

/** Successful exports always include both tables and their import mappings. */
export type CsvGraphExportResult =
  | {
      readonly ok: true
      readonly nodes: CsvGraphInput['nodes']
      readonly edges: NonNullable<CsvGraphInput['edges']>
      /**
       * Data that the tables do not contain. `data` stands for data that is not
       * an object with fields.
       */
      readonly omittedFields: CsvOmittedFields
    }
  | CsvFailure
