export const csvAdapterPackageName = '@graphspotlight/adapter-csv'
export const csvAdapterPackageArea = 'adapter'
export const csvAdapterPackageDependencies = ['@graphspotlight/core'] as const

export { parseCsvTable } from './parser.js'
export { parseCsvGraph } from './graph-import.js'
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
  CsvGraphInput
} from './types.js'
