export const corePackageName = '@graphora/core'

export interface PackageInfo {
  readonly name: string
  readonly area:
    'core' | 'engine' | 'renderer' | 'layouts' | 'interactions' | 'react'
}

export const corePackageInfo: PackageInfo = {
  name: corePackageName,
  area: 'core'
}

export { GraphError } from './errors.js'
export { createGraphStore, GraphStore } from './graph-store.js'
export { validateRawGraph } from './validate.js'
export type { GraphErrorCode, GraphIssue } from './errors.js'
export type {
  AttributeUpdateMode,
  EdgesBetweenOptions,
  EdgeAddedEvent,
  EdgeRemovedEvent,
  EdgeUpdatedEvent,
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
  RawNode,
  Unsubscribe
} from './types.js'
