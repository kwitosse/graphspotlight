export const graphmlAdapterPackageName = '@graphora/adapter-graphml'
export const graphmlAdapterPackageDependencies = [
  '@graphora/core',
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
