/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const gexfAdapterPackageName = '@graphspotlight/adapter-gexf'
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const gexfAdapterPackageDependencies = [
  '@graphspotlight/core',
  '@federicocarboni/saxe'
] as const
export { parseGexf } from './parse.js'
export { serializeGexf } from './serialize.js'
export type {
  GexfScalar,
  GexfValues,
  GexfType,
  GexfAttribute,
  GexfEdgeMetadata,
  GexfDocument,
  GexfOptions,
  GexfIssue,
  GexfReport,
  GexfFailure,
  GexfParseResult,
  GexfExportResult
} from './types.js'
