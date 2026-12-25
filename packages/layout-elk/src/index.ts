export {
  DEFAULT_ELK_LAYOUT_DIRECTION,
  DEFAULT_ELK_LAYOUT_EDGE_ROUTING,
  DEFAULT_ELK_LAYOUT_EDGE_SPACING,
  DEFAULT_ELK_LAYOUT_MODEL_ORDER,
  DEFAULT_ELK_LAYOUT_NODE_SPACING,
  DEFAULT_ELK_LAYOUT_RANK_SPACING,
  ElkLayout,
  createElkLayout
} from './elk-layout.js'
export type {
  ElkJsonEdge,
  ElkJsonEdgeSection,
  ElkJsonNode,
  ElkJsonPoint,
  ElkLayoutDirection,
  ElkLayoutEdgeRouting,
  ElkLayoutEngine,
  ElkLayoutModelOrder,
  ElkLayoutOptions,
  ElkNodeBox,
  ResolvedElkLayoutOptions
} from './elk-layout.js'
export type {
  ElkCommonLayoutOptions,
  ElkLayoutOptionValue,
  ElkLayoutOptionValues,
  ElkPortPlace,
  ElkPortPlaces,
  ElkPortResolver
} from './options.js'
export {
  ElkLayoutUnsupportedError,
  elkLayoutSupport,
  preflightElkLayout
} from './support.js'
export type {
  ElkLayoutIssue,
  ElkLayoutIssueCode,
  ElkLayoutPreflight,
  ElkLayoutRequirements
} from './support.js'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const layoutElkPackageName = '@graphspotlight/layout-elk'
export { createElkWorkerEngine, serveElkLayoutRequests } from './worker.js'
export type {
  ElkWorkerEngine,
  ElkWorkerPort,
  ElkWorkerScope
} from './worker.js'
