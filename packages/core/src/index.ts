export const corePackageName = '@graphora/core'

export interface PackageInfo {
  readonly name: string
  readonly area: 'core' | 'renderer' | 'layouts' | 'interactions' | 'react'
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
  GraphAttributeValue,
  GraphAttributes,
  GraphBounds,
  GraphEdge,
  GraphId,
  GraphMutationResult,
  GraphNode,
  GraphSelectors,
  GraphSnapshot,
  InternalGraphId,
  LayoutAdjacency,
  LayoutGraphSnapshot,
  NeighborDirection,
  Point,
  RawEdge,
  RawGraph,
  RawNode
} from './types.js'
