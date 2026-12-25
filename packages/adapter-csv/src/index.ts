/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const csvAdapterPackageName = '@graphspotlight/adapter-csv'
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const csvAdapterPackageArea = 'adapter'
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const csvAdapterPackageDependencies = ['@graphspotlight/core'] as const

export { parseCsvTable } from './parser.js'
export { parseCsvGraph } from './graph-import.js'
export { serializeCsvGraph } from './graph-export.js'
export type {
  CsvValues,
  CsvRow,
  CsvTable,
  CsvParseOptions,
  CsvIssueCode,
  CsvIssue,
  CsvFailure,
  CsvTableResult,
  CsvGraphResult,
  CsvNodeColumns,
  CsvEdgeColumns,
  CsvGraphInput,
  CsvGraphExportOptions,
  CsvGraphExportResult,
  CsvOmittedFields
} from './types.js'
