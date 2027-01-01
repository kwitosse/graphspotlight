import type { GraphOverviewOptions } from './overview.js'
import type {
  GraphRenderer,
  FitBoundsOptions,
  ViewportState,
  ViewportSize,
  ViewportConstraints,
  DisplayDetailOptions,
  RenderThemeInput,
  InteractionRenderStateInput,
  InteractionStyleInput,
  InteractionStyleMode
} from '@graphspotlight/renderer'
import type {
  CustomGraphLayout,
  GraphLayout,
  LayoutOutputRequest,
  LayoutNodePosition,
  LayoutResult,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import type {
  GraphAnimationHandle,
  GraphAnimationOptions
} from './animation.js'
import type { CreateLayoutGeometryOptions } from './layout-geometry.js'
import type { GraphId, RawGraphInput, GraphStore } from '@graphspotlight/core'
import type { GraphStyleRules } from './style-rules.js'
import type { AdditionalLabel } from './additional-labels.js'
import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import type { GraphEngineLifecycleObserverErrorHandler } from './lifecycle.js'
import type { GraphViewFilter } from './view.js'
import type { GraphViewGrouping } from './grouped-view.js'
import type { GraphViewProjection } from './projection.js'
import type { GraphViewEdgeAggregation } from './edge-aggregation.js'

export type GraphEngineRenderer<
  NodeData = unknown,
  EdgeData = unknown
> = GraphRenderer<NodeData, EdgeData>

export type GraphEngineLayout<
  NodeData = unknown,
  EdgeData = unknown
> = GraphLayout<NodeData, EdgeData>

/**
 * Fit options for Engine framing. With options, `extent: 'positions'` is the default
 * and frames node centers only; `'rendered'` frames what is drawn: node bodies
 * at their resolved size plus node labels below them, so start views never
 * cut off edge nodes or their labels.
 */
export interface GraphEngineFitOptions extends FitBoundsOptions {
  readonly extent?: 'positions' | 'rendered'
  /**
   * Frames only these nodes, by default with their whole bodies and labels and
   * at most at zoom 1.25. A node in a closed group stands for that group.
   * Unknown and hidden nodes are ignored. When none is left, the camera stays.
   */
  readonly nodeIds?: readonly GraphId[]
}

export interface GraphEngineLayoutOptions {
  /**
   * Measure node bodies before a geometry-aware layout runs, for example
   * `{ padding: 12 }`. Without it, layouts use their own fixed spacing and
   * large nodes can overlap.
   */
  readonly measureNodes?: Pick<CreateLayoutGeometryOptions, 'padding'>
  /**
   * Brings the graph into view after the layout. `true` fits whole nodes and
   * their names with a small margin, at most at zoom 1.25. Options without
   * `maxZoom` stop at zoom 2, so that a few nodes do not fill the view.
   */
  readonly fitToView?: boolean | GraphEngineFitOptions
  readonly output?: LayoutOutputRequest
  /**
   * How close together the automatic layout puts nodes, from 0 (airy, the
   * default) to 1 (compact). Nodes never overlap because of it. After a compact
   * picture, pass 0 to spread the nodes out again. Layouts that
   * you choose yourself ignore it and have their own spacing options.
   */
  readonly compactness?: number
  /**
   * Arranges only these nodes and leaves all others in place. The arranged part
   * stays around its old center, or moves to free room near it. A node in a
   * closed group stands for that group. Unknown, hidden and pinned nodes are
   * ignored. The engine reports the change with `nodes:moved`, so an edit
   * history can take it back as one step.
   */
  readonly nodeIds?: readonly GraphId[]
  /**
   * Moves nodes, edges and camera smoothly from the current picture to the new
   * one. `true` takes half a second. The layout itself is applied at once, so
   * whatever interrupts the movement leaves the finished layout.
   *
   * The first layout appears without movement, and so does every layout for
   * people who prefer reduced motion. Graphs with more than 20,000 nodes and
   * edges in view change at once, and a device that cannot draw the movement
   * smoothly ends it early.
   */
  readonly animate?: boolean | GraphAnimationOptions
}

export interface GraphEngineViewportAnimationOptions extends GraphAnimationOptions {
  /** Continue a camera-only animation across valid source, filter and group updates. Defaults to cancel. */
  readonly graphUpdates?: 'cancel' | 'continue'
  /** Adopt an explicit target zoom range. A target from this engine’s getFitViewport opts in automatically. */
  readonly useTargetZoomLimits?: boolean
}

export interface GraphEngineLayoutAnimationOptions
  extends
    GraphAnimationOptions,
    Omit<GraphEngineLayoutOptions, 'measureNodes' | 'animate'> {
  /** Explicit starts for newly visible members, e.g. their former group center. */
  readonly fromPositions?: readonly LayoutNodePosition[]
  /**
   * Allow an immediate zoom or fit to take over the camera while positions
   * keep animating. Defaults to cancelling the layout.
   */
  readonly cameraUpdates?: 'cancel' | 'continue-layout'
}

export interface GraphEngineLayoutApplication {
  readonly result: LayoutResult
  readonly appliedNodeCount: number
  readonly appliedVersion: number
  readonly bounds: LayoutResult['bounds']
  /** The camera for this layout. An animated one is still on its way there. */
  readonly viewport: ViewportState
  /** The movement to this layout, when `animate` started one. */
  readonly animation?: GraphAnimationHandle
}

export interface GraphEngineLayoutRun extends GraphEngineLayoutApplication {
  readonly layoutName: string
}

export interface GraphEngineScopedLayoutOptions extends GraphEngineLayoutOptions {
  readonly expectedPositionRevision?: number
}

export interface GraphEngineLayoutHandle {
  readonly runId: number
  readonly finished: Promise<GraphEngineLayoutRun>
  /** Invalidates only this job; never invokes foreign layout lifetime methods. */
  cancel(): void
}

export class GraphLayoutOwnershipError extends Error {
  constructor(
    readonly expected: number,
    readonly current: number
  ) {
    super('Layout position ownership changed before execution.')
    this.name = 'GraphLayoutOwnershipError'
  }
}

export type GraphEngineRenderHandle = number | ReturnType<typeof setTimeout>

export interface GraphEngineRenderScheduler {
  schedule(callback: (timeMs?: number) => void): GraphEngineRenderHandle
  cancel(handle: GraphEngineRenderHandle): void
  now?(): number
}

export interface GraphEngineResizeObserver {
  observe(container: HTMLElement): void
  disconnect(): void
}

export type GraphEngineResizeObserverFactory = (
  callback: (size: ViewportSize) => void
) => GraphEngineResizeObserver | null

export interface GraphEngineOptions<NodeData = unknown, EdgeData = unknown> {
  graph?: RawGraphInput<NodeData, EdgeData>
  store?: GraphStore<NodeData, EdgeData>
  renderer?: GraphRenderer<NodeData, EdgeData>
  layout?: CustomGraphLayout<NodeData, EdgeData>
  viewport?: ViewportState
  viewportConstraints?: ViewportConstraints
  displayDetail?: DisplayDetailOptions
  theme?: RenderThemeInput
  styleRules?: GraphStyleRules<NodeData, EdgeData>
  additionalLabels?: readonly AdditionalLabel[]
  /** Optional explicit edge attachment points, for example semantic ports. */
  edgeAnchors?: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  interaction?: InteractionRenderStateInput
  interactionStyles?: InteractionStyleInput
  /**
   * `merge` adds `interactionStyles` to the built-in feedback. `replace` uses
   * only the supplied styles, so omitted states keep the item's own look.
   * Defaults to `merge`.
   */
  interactionStyleMode?: InteractionStyleMode
  /**
   * Raise selected nodes and active edges within their paint layers, and the
   * dragged node above other nodes. Edges with routes from a layout do so anyway.
   */
  raiseActiveItems?: boolean
  /**
   * Nodes that keep their place in every layout, simulation and update. People
   * can still drag them. An id without a node stays pinned until the node
   * arrives.
   */
  pinnedNodeIds?: readonly GraphId[]
  /** Pins each node that someone drags or moves with the keyboard. */
  pinOnDrag?: boolean
  /**
   * After someone moves nodes, routes their edges again, and those that a moved
   * node now covers. It needs a layout with edge routes. Pass router options to
   * change the distances or to fix the sides of the nodes. Off by default.
   */
  rerouteOnDrag?: boolean | ObstacleRouterOptions
  /**
   * Moves nodes aside, animated, when one of them grows, for example a card that
   * opens. They go back when it shrinks again. Pinned nodes stay. Off by default.
   */
  makeRoom?: boolean
  /**
   * Whether a large graph starts as an overview of closed groups that people can
   * open. By default, a graph of more than 2,000 nodes does when the automatic
   * layout draws it for the first time and it has no groups and no pinned nodes.
   * Without a framework component, `createGraphStructure` has to be mounted.
   * `false` always draws every node. `true`, or an object that says by what to
   * group, already makes groups from 200 nodes on.
   */
  overview?: boolean | GraphOverviewOptions<NodeData>
  renderScheduler?: GraphEngineRenderScheduler
  resizeObserverFactory?: GraphEngineResizeObserverFactory | null
  lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler
  viewId?: string
  viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
  viewGroups?: GraphViewGrouping
  viewProjection?: GraphViewProjection
  viewEdgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData>
}
