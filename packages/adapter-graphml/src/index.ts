/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const graphmlAdapterPackageName = '@graphspotlight/adapter-graphml'
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const graphmlAdapterPackageDependencies = [
  '@graphspotlight/core',
  '@federicocarboni/saxe'
] as const
export { parseGraphMl } from './parse.js'
export { serializeGraphMl } from './serialize.js'
export type {
  GraphMlScalar,
  GraphMlValues,
  GraphMlType,
  GraphMlDomain,
  GraphMlKey,
  GraphMlDocument,
  GraphMlOptions,
  GraphMlIssue,
  GraphMlReport,
  GraphMlFailure,
  GraphMlParseResult,
  GraphMlExportResult
} from './types.js'
