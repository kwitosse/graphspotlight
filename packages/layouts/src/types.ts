import type {
  GraphBounds,
  GraphId,
  GraphSnapshot,
  InternalGraphId,
  LayoutGraphSnapshot,
  Point
} from '@graphspotlight/core'

export type LayoutInput<NodeData = unknown, EdgeData = unknown> = (
  GraphSnapshot<NodeData, EdgeData> | LayoutGraphSnapshot<NodeData, EdgeData>
) & {
  /** Engine-visible view identity; absent on ordinary Core snapshots. */
  readonly view?: LayoutViewIdentity
}

export interface GraphLayout<NodeData = unknown, EdgeData = unknown> {
  readonly name: string
  readonly capabilities?: LayoutCapabilities
  /**
   * Describes every option that affects the result. Two layouts with the same
   * name and key arrange a graph the same way, so the framework components keep
   * the current arrangement. Omit it when options cannot be compared, for
   * example callbacks.
   */
  readonly configurationKey?: string | undefined
  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult | Promise<LayoutResult>
  /**
   * Like `run`, but lets the page react to input and draw in between. The engine
   * and the layouts that call others prefer it. Only a layout whose `run`
   * returns its result at once needs it.
   */
  runInSlices?(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Promise<LayoutResult>
}

/** Runs a layout without stopping the page where the layout allows it. */
export function runLayout<NodeData, EdgeData>(
  layout: GraphLayout<NodeData, EdgeData>,
  snapshot: LayoutInput<NodeData, EdgeData>,
  context?: LayoutRunContext
): LayoutResult | Promise<LayoutResult> {
  return (
    layout.runInSlices?.(snapshot, context) ?? layout.run(snapshot, context)
  )
}

/** Whether two layouts are the same object or declare the same configuration. */
export function isSameLayoutConfiguration(
  a: Pick<GraphLayout, 'name' | 'configurationKey'> | null | undefined,
  b: Pick<GraphLayout, 'name' | 'configurationKey'> | null | undefined
): boolean {
  if (a === b) return true
  if (!a || !b || a.name !== b.name) return false
  const key = a.configurationKey
  return key !== undefined && key === b.configurationKey
}

export interface LayoutResult {
  readonly positions: readonly LayoutNodePosition[]
  readonly bounds: GraphBounds | null
  readonly edgeRoutes?: LayoutArtifactUpdate<LayoutEdgeRoute>
  readonly labelPlacements?: LayoutArtifactUpdate<LayoutLabelPlacement>
  readonly provenance?: LayoutGeometryProvenance
}

export interface LayoutNodePosition {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly position: Point
  /**
   * The way out of the picture as an angle in radians, clockwise from the right.
   * Circles and trees set it where a name has room there. Labels with the
   * placement `'outside'` follow it.
   */
  readonly outward?: number
  /**
   * How large to draw the node, for a layout in which the size means something,
   * such as the bars of a Sankey diagram. It replaces the size that the node has
   * otherwise, until the next layout runs. The data stays as it is.
   */
  readonly nodeSize?: LayoutSize | undefined
}

/** A node position from a custom layout. The engine derives a missing key. */
export interface CustomLayoutNodePosition extends Omit<
  LayoutNodePosition,
  'key'
> {
  readonly key?: InternalGraphId | undefined
}

/**
 * What a custom layout may return. The engine computes missing bounds from the
 * positions that the graph has afterwards.
 */
export interface CustomLayoutResult extends Omit<
  LayoutResult,
  'positions' | 'bounds'
> {
  readonly positions: readonly CustomLayoutNodePosition[]
  readonly bounds?: GraphBounds | null | undefined
}

/** A layout that the application wrote. Every `GraphLayout` is one as well. */
export interface CustomGraphLayout<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphLayout<NodeData, EdgeData>, 'run'> {
  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): CustomLayoutResult | Promise<CustomLayoutResult>
}

export type LayoutRevision = string | number
export type LayoutArtifactRequest = 'ignore' | 'if-supported' | 'required'

export interface LayoutViewIdentity {
  readonly id: string
  readonly version: number
}

export interface LayoutGeometryProvenance {
  readonly graphVersion: number
  readonly view?: LayoutViewIdentity
  readonly styleRevision: LayoutRevision
  readonly metricsRevision: LayoutRevision
}

export interface LayoutSize {
  readonly width: number
  readonly height: number
}

export interface LayoutPadding {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export interface LayoutNodeGeometry {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly size: LayoutSize
  readonly padding: LayoutPadding
}

export type LayoutLabelOwnerType = 'node' | 'edge'

export interface LayoutLabelGeometry {
  readonly id: string
  readonly ownerType: LayoutLabelOwnerType
  readonly ownerId: GraphId
  readonly ownerKey: InternalGraphId
  readonly size: LayoutSize
  readonly padding: LayoutPadding
}

export interface LayoutGeometrySnapshot {
  readonly units: 'world'
  readonly provenance: LayoutGeometryProvenance
  readonly nodes: readonly LayoutNodeGeometry[]
  readonly labels: readonly LayoutLabelGeometry[]
}

export interface LayoutOutputRequest {
  readonly edgeRoutes?: LayoutArtifactRequest
  readonly labelPlacements?: LayoutArtifactRequest
}

/** An open group. A box is drawn around its nodes. */
export interface LayoutGroup {
  readonly id: string
  /** The open group that contains this one. */
  readonly parentId?: string
  /** All nodes in the box, including those of groups inside this one. */
  readonly nodeKeys: readonly InternalGraphId[]
  /**
   * Room that the box needs around these nodes, with its border, its name and
   * its button. A group with other groups inside needs more.
   */
  readonly padding: LayoutPadding
}

/** A closed group. The graph has one node for it. */
export interface LayoutClosedGroup {
  readonly id: string
  /** The open group that contains this one. */
  readonly parentId?: string
  readonly label: string
  /** The `key` of the node that stands for the group. */
  readonly nodeKey: InternalGraphId
  /** Keys of the nodes inside, which are not part of the graph. */
  readonly memberKeys: readonly InternalGraphId[]
}

export interface LayoutRunContext {
  readonly geometry?: LayoutGeometrySnapshot
  /**
   * The open groups with visible nodes, or undefined when there are none. A
   * closed group is a single node of the graph. `closedGroups` lists those.
   */
  readonly groups?: readonly LayoutGroup[]
  /**
   * Estimated sizes of the visible labels at zoom 1, for a layout with the
   * capability `labelRoom`. Left out when there are none.
   */
  readonly labelSizes?: readonly LayoutLabelGeometry[]
  /**
   * Where the last run of the same layout and the user left the nodes, for a
   * layout with the capability `previousPositions`. New nodes are missing.
   */
  readonly previousPositions?: readonly LayoutNodePosition[]
  /** The closed groups in the graph, or undefined when there are none. */
  readonly closedGroups?: readonly LayoutClosedGroup[]
  /**
   * The pinned nodes with their places, or undefined when there are none. The
   * engine puts them back after the run, so a layout only needs this to arrange
   * the other nodes around them.
   */
  readonly fixedNodes?: readonly LayoutNodePosition[]
  /**
   * The room for the picture in CSS pixels, without the margin that a fit
   * leaves. Left out while the host has no size, and for a part of the graph.
   */
  readonly viewSize?: LayoutSize
  readonly output?: LayoutOutputRequest
  /** Engine-owned only for opt-in layouts; never serialize to a Worker. */
  readonly signal?: AbortSignal
}

export interface LayoutCapabilities {
  readonly abortSignal?: boolean
  readonly nodeGeometry?: 'ignored' | 'optional' | 'required'
  /**
   * The engine measures the nodes before a run when nobody has measured them.
   * Such a layout always gets `context.geometry` from the engine and returns its
   * provenance. With `'sized'`, this only happens when a node has a size of its
   * own. Most built-in layouts declare it. It needs a `nodeGeometry` other than
   * `'ignored'`.
   */
  readonly measuresNodes?: boolean | 'sized'
  readonly edgeRoutes?: boolean
  /**
   * The engine asks this layout for edge routes in every run, also without
   * measured nodes, unless the run says `edgeRoutes: 'ignore'`. Its routes are
   * drawing hints: after a later change, each one stays until its edge is gone
   * or one of its two nodes moves. Routes of other layouts are removed together,
   * and so are those of a layout that requires node geometry.
   */
  readonly edgeRoutesByDefault?: boolean
  readonly labelPlacements?: boolean
  /** The layout reads `context.labelSizes` and keeps room for labels. */
  readonly labelRoom?: boolean
  /**
   * The layout reads `context.previousPositions` to keep changed data close to
   * the picture before.
   */
  readonly previousPositions?: boolean
  /**
   * The layout reads `context.groups` and keeps group boxes apart. Before a run
   * with open groups, the engine measures all nodes, so such a layout also gets
   * `context.geometry` and returns its provenance.
   */
  readonly groups?: boolean
}

export interface LayoutEdgeRoute {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly kind: 'polyline'
  readonly points: readonly Point[]
}

export interface LayoutLabelPlacement {
  readonly id: string
  readonly ownerType: LayoutLabelOwnerType
  readonly ownerId: GraphId
  readonly ownerKey: InternalGraphId
  readonly center: Point
}

export type LayoutArtifactUpdate<T> =
  | { readonly mode: 'replace'; readonly items: readonly T[] }
  | { readonly mode: 'clear' }
