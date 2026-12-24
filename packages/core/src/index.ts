/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const corePackageName = '@graphspotlight/core'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export interface PackageInfo {
  readonly name: string
  readonly area:
    | 'core'
    | 'engine'
    | 'renderer'
    | 'layouts'
    | 'interactions'
    | 'react'
    | 'vue'
}

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const corePackageInfo: PackageInfo = {
  name: corePackageName,
  area: 'core'
}

export {
  getSourceNodeSize,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  readAppNodeSize
} from './node-size.js'
export { GraphError } from './errors.js'
export { createGraphStore, GraphStore } from './graph-store.js'
export { validateRawGraph } from './validate.js'
export {
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph
} from './data-interchange.js'
export { createRawGraphFromRecords } from './record-builder.js'
export {
  compareGraphSourceContents,
  type GraphSnapshotChanges
} from './graph-comparison.js'
export { reconcileGraph } from './reconciliation.js'
export { compareGraphSnapshots } from './comparison.js'
export type {
  GraphComparisonStatus,
  GraphNodeChangeField,
  GraphEdgeChangeField,
  GraphComparisonOptions,
  GraphNodeComparison,
  GraphEdgeComparison,
  GraphComparisonSummary,
  GraphSnapshotComparison
} from './comparison.js'
export { createNeighborLoader } from './neighbor-loader.js'
export type {
  NeighborRequestContext,
  NeighborPlacementContext,
  NeighborLoadState,
  NeighborLoaderOptions,
  NeighborLoader
} from './neighbor-loader.js'
export type {
  GraphReconciliationOptions,
  GraphReconciliationResult,
  GraphReconciliationTarget
} from './reconciliation.js'
export type { GraphErrorCode, GraphIssue } from './errors.js'
export type { SerializeRawGraphOptions } from './data-interchange.js'
export type {
  RawEdgeRecordMapper,
  RawGraphRecordsInput,
  RawNodeRecordMapper,
  RecordAccessor
} from './record-builder.js'
export type {
  AttributeUpdateMode,
  EdgesBetweenOptions,
  EdgeAddedEvent,
  EdgeRemovedEvent,
  EdgeUpdatedEvent,
  GraphBatchAppliedEvent,
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphBatchOptions,
  GraphBatchReason,
  GraphChangedEvent,
  GraphChangedReason,
  GraphClearedEvent,
  GraphEvent,
  GraphEventBase,
  GraphEventTarget,
  GraphEventType,
  GraphAttributeValue,
  GraphAttributes,
  GraphBounds,
  GraphEdge,
  GraphId,
  GraphLoadedEvent,
  GraphMutationResult,
  GraphNode,
  GraphSelectors,
  GraphSnapshot,
  InternalGraphId,
  LayoutAdjacency,
  LayoutGraphSnapshot,
  NeighborDirection,
  NodeAddedEvent,
  NodePositionUpdatedEvent,
  NodePositionsUpdatedEvent,
  NodePositionUpdate,
  NodeRemovedEvent,
  NodeUpdatedEvent,
  Point,
  RawEdge,
  RawGraph,
  RawGraphInput,
  RawNode,
  Unsubscribe
} from './types.js'

export type { GraphNodeCollection, GraphEdgeCollection } from './collections.js'
