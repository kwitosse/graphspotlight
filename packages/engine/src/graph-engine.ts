import { warn, warnIgnoredFields } from './setup-warnings.js'
import type {
  GraphEngineOptions,
  GraphEngineFitOptions,
  GraphEngineLayoutAnimationOptions,
  GraphEngineViewportAnimationOptions,
  GraphEngineLayoutOptions,
  GraphEngineLayoutApplication,
  GraphEngineLayoutRun,
  GraphEngineScopedLayoutOptions,
  GraphEngineLayoutHandle
} from './engine-options.js'
import {
  type GraphEventTarget,
  type GraphStore,
  createGraphStore,
  compareGraphSourceContents,
  type RawGraphInput,
  type GraphMutationResult,
  type GraphBatchOperation,
  type GraphSnapshot,
  type NodePositionUpdate,
  type GraphId,
  type Point,
  type Unsubscribe,
  type GraphEvent
} from '@graphspotlight/core'
import type {
  PickResult,
  GraphItemRef,
  ScreenPoint,
  ViewportState,
  InteractionRenderState,
  InteractionStyleInput,
  RenderThemeInput,
  InteractionStyleMode,
  ResolvedInteractionStyleSet,
  ResolvedTheme,
  DisplayDetailOptions,
  ViewportPartial,
  ViewportConstraints,
  WorldRectangle,
  FitBoundsOptions,
  InteractionRenderStateInput,
  ViewportSize,
  GraphRegionCaptureOptions,
  GraphRegionCaptureStart,
  GraphGroupDragOptions,
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupStart
} from '@graphspotlight/renderer'
import {
  createViewportConstraints,
  createViewport,
  worldToScreen,
  resolveGraphItemAnchor,
  screenToWorld,
  mergeInteractionRenderState,
  renderColorScheme,
  normalizeDisplayDetailOptions
} from '@graphspotlight/renderer/internal'
import {
  normalizeAdditionalLabels,
  type AdditionalLabel,
  type AdditionalLabelReportEntry
} from './additional-labels.js'
import {
  normalizeInteractionStyles,
  normalizeStyleRules,
  type ResolvedGraphStyleRules,
  type GraphStyleRules
} from './style-rules.js'
import {
  defaultRenderScheduler,
  setStyleRules,
  setTheme,
  resolveInteractionPalettes,
  type InteractionStylePalettes,
  refreshStyles,
  updateInteractionStyles,
  updateNodeMeasurements,
  clearNodeMeasurements,
  getAdditionalLabelReport,
  setAdditionalLabels,
  scheduleRenderIfMounted,
  invalidateRender,
  render
} from './engine-rendering.js'
import {
  createDefaultResizeObserver,
  trackCleanup,
  mount,
  unmount,
  destroy
} from './engine-lifecycle.js'
import { assertActive, emitLifecycle } from './engine-lifecycle-events.js'
import {
  GraphViewRuntime,
  isSourceOnlyView,
  type GraphViewSnapshot,
  type GraphViewState,
  type GraphViewFilter,
  type GraphViewRefreshResult,
  type GraphViewPickResult
} from './view.js'
import {
  collectSyntheticMembership,
  finishViewRefresh,
  getDiagnostics,
  setViewFilters,
  setViewConfiguration,
  setViewProjection,
  setViewEdgeAggregation,
  setSyntheticNodePositions,
  setViewGroups,
  updateViewFilter,
  setViewFilterEnabled,
  refreshView,
  pick,
  pickAll,
  setInteractionState
} from './engine-view.js'
import {
  constrainCamera,
  acquireMotion,
  setDisplayDetail,
  setViewport,
  setViewportConstraints,
  zoomToRectangle,
  getFitViewport,
  fitToView,
  resize
} from './engine-camera.js'
import {
  animateLayoutResult,
  animateViewport,
  startSimulation,
  captureRegionSelection,
  startGroupDrag,
  startNodeDragGroup,
  cancelPositionWork
} from './engine-position-work.js'
import { invalidateRegion } from './region-changes.js'
import {
  invalidateNodeMeasurementGeometry,
  invalidateLayoutGeometry,
  createLayoutGeometry,
  setLayoutGeometry,
  applyLayoutResult,
  currentLayoutArtifacts
} from './engine-layout-artifacts.js'
import { completeLayoutResult } from './layout-result.js'
import {
  invalidateActiveLayoutsForGraphChange,
  executeLayout,
  startLayoutPreview,
  startLayout
} from './engine-layout.js'
import type {
  GraphDiagnosticsReadOptions,
  GraphEngineDiagnostics
} from './diagnostics.js'
import {
  readGroupBoxPadding,
  type GraphGroupBoxPadding
} from './group-box-padding.js'
import { pickGroupBox } from './group-layer.js'
import type { GraphViewGrouping } from './grouped-view.js'
import type { GraphViewProjection } from './projection.js'
import type { GraphViewEdgeAggregation } from './edge-aggregation.js'
import { keptMeasurements } from './node-measurements.js'
import type {
  GraphNodeMeasurement,
  GraphNodeMeasurementOptions,
  GraphNodeMeasurementClearOptions
} from './node-measurements.js'
import type { CreateLayoutGeometryOptions } from './layout-geometry.js'
import type {
  CustomGraphLayout,
  CustomLayoutResult,
  LayoutGeometrySnapshot,
  ObstacleRouterOptions,
  SimulationSource
} from '@graphspotlight/layouts'
import {
  type LocalArtifactRepairOptions,
  LocalArtifactRepair
} from './local-artifact-repair.js'
import {
  createArtifactRepairSnapshot,
  createPresentationSnapshot,
  createRenderSnapshot
} from './engine-render-snapshot.js'
import { getItemPlace, type GraphItemPlace } from './item-place.js'
import type { GraphLayoutArtifacts } from './layout-artifacts.js'
import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import type { GraphAnimationHandle } from './animation.js'
import {
  hideItems,
  setHiddenItems,
  showAllItems,
  showOnlyItems,
  undoHide,
  type GraphHiddenItems,
  type GraphItemIds
} from './hidden-items.js'
import { changePins, setPinnedNodeIds } from './pins.js'
import { rerouteMovedEdges, setRerouteOnDrag } from './reroute-edges.js'
import { setMakeRoom } from './growth-room.js'
import { themeOnPage } from './page-theme.js'
import {
  readOverview,
  setOverview,
  type GraphOverviewOptions
} from './overview.js'
import { hasMadeRoom } from './position-memory.js'
import { prepareLayoutTransition } from './layout-transition.js'
import type {
  GraphSimulationOptions,
  GraphSimulationHandle
} from './simulation.js'
import type { GraphLayoutPreviewHandle } from './layout-preview.js'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleListener
} from './lifecycle.js'
import { EngineState } from './engine-state.js'
import { listNodeSizes } from './node-size.js'

/**
 * Creates a graph engine. Pass a `graph` and a `renderer`, then call `mount`
 * with the element to draw into.
 */
export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
}

// Shared with Core only. Older stores can still use the public event API.
const subscribeStoreCommit = Symbol.for(
  '@graphspotlight/internal/subscribe-store-commit'
)

function observeStoreCommit<
  N,
  E,
  T extends 'graph:batch-applied' | 'graph:changed'
>(
  store: GraphStore<N, E>,
  type: T,
  listener: (event: Extract<GraphEvent<N, E>, { type: T }>) => void
): Unsubscribe {
  const internal = store as unknown as {
    [subscribeStoreCommit]?: (type: T, handler: typeof listener) => Unsubscribe
  }
  return (
    internal[subscribeStoreCommit]?.(type, listener) ?? store.on(type, listener)
  )
}

/**
 * Connects a graph store with a layout and a renderer. Use it to load data, run
 * layouts, move the camera, filter and group the view, and draw into a mounted
 * element. Call `destroy` when you are done.
 */
export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly state = new EngineState(this)
  private readonly startupInteractionStyles: InteractionStylePalettes
  private warnedOfLayout = false
  private inputSourceRefresh: {
    readonly previous: GraphSnapshot<NodeData, EdgeData>
    readonly version: number
  } | null = null

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.state.displayDetail = normalizeDisplayDetailOptions(
      options.displayDetail
    )
    this.store = options.store ?? createGraphStore(options.graph ?? undefined)
    this.state.renderer = options.renderer
    this.state.layout = options.layout
    this.state.viewportConstraints =
      options.viewportConstraints === undefined
        ? undefined
        : createViewportConstraints(options.viewportConstraints)
    this.state.viewport = constrainCamera(
      this.state,
      options.viewport ?? createViewport()
    )
    this.state.ownTheme = options.theme
    this.state.theme = themeOnPage(this.state, options.theme)
    this.state.additionalLabels = normalizeAdditionalLabels(
      options.additionalLabels ?? []
    )
    if (
      options.edgeAnchors !== undefined &&
      options.edgeAnchors !== null &&
      typeof options.edgeAnchors !== 'function'
    )
      throw new TypeError('edgeAnchors must be a function or null.')
    this.state.edgeAnchors = options.edgeAnchors ?? null
    this.state.styleRules = normalizeStyleRules(
      options.styleRules === undefined ? {} : options.styleRules
    )
    this.state.interaction = mergeInteractionRenderState(options.interaction)
    this.startupInteractionStyles = resolveInteractionPalettes(
      options.interactionStyles,
      options.interactionStyleMode
    )
    this.state.interactionPalettes = this.startupInteractionStyles
    this.state.interactionStyles =
      this.startupInteractionStyles[renderColorScheme(this.state.theme)]
    this.state.raiseActiveItems = options.raiseActiveItems ?? false
    this.state.pins.set(options.pinnedNodeIds ?? [])
    this.state.pinOnDrag = options.pinOnDrag ?? false
    setRerouteOnDrag(this.state, options.rerouteOnDrag ?? false)
    setMakeRoom(this.state, options.makeRoom ?? false)
    this.state.overview = readOverview(options.overview)
    this.state.renderScheduler =
      options.renderScheduler ?? defaultRenderScheduler
    this.state.lifecycleObserverErrorHandler =
      options.lifecycleObserverErrorHandler
    this.state.resizeObserverFactory =
      options.resizeObserverFactory === undefined
        ? createDefaultResizeObserver
        : options.resizeObserverFactory

    if (options.store && options.graph) {
      this.store.loadGraph(options.graph)
    }
    if (options.graph) warnIgnoredFields(options.graph)
    else if ('graph' in options && !options.store)
      warn((texts) => texts.warnMissingGraph())

    this.state.viewRuntime = new GraphViewRuntime(this.store.snapshot(), {
      viewId: options.viewId,
      filters: options.viewFilters,
      grouping: options.viewGroups,
      projection: options.viewProjection,
      edgeAggregation: options.viewEdgeAggregation
    })
    const initialView = this.state.viewRuntime.snapshot()
    this.state.syntheticInteractionMembership = isSourceOnlyView(initialView)
      ? new Map()
      : collectSyntheticMembership(initialView.provenance)

    let latestSourceEventVersion = this.store.getVersion()
    let lastReplacementVersion = this.store.getGraphReplacementVersion?.()
    trackCleanup(
      this.state,
      observeStoreCommit(this.store, 'graph:batch-applied', (event) => {
        if (!this.state.destroyed && event.reasons.includes('position:update'))
          this.state.positionOwnerSequence++
      })
    )
    trackCleanup(
      this.state,
      observeStoreCommit(this.store, 'graph:changed', (event) => {
        if (this.state.destroyed) {
          return
        }
        if (
          event.reason === 'position:update' &&
          event.version !== this.state.expectedLayoutPositionVersion &&
          event.version !== this.state.expectedDragPositionVersion
        )
          this.state.positionOwnerSequence++
        // A nested event already processed the newest source. Replaying the
        // older event would also invalidate geometry built on that source.
        if (event.version <= latestSourceEventVersion) return
        latestSourceEventVersion = event.version

        const dragErrors: unknown[] = []
        try {
          invalidateRegion(this.state, 'source-changed')
        } catch (error) {
          dragErrors.push(error)
        }
        try {
          this.state.nodeDragGroup?.isCurrent()
        } catch (error) {
          dragErrors.push(error)
        }
        const refresh = () => {
          if (
            this.state.destroyed ||
            event.version !== latestSourceEventVersion
          )
            return
          if (
            event.reason !== 'position:update' ||
            event.version !== this.state.simulationCommit?.expected
          )
            this.state.simulation?.cancel('source-changed')
          if (!this.state.cameraAnimationContinuesOnGraphUpdates)
            this.state.animation?.cancel()
          const replacementVersion = this.store.getGraphReplacementVersion?.()
          const replaced =
            replacementVersion === undefined
              ? event.reason === 'load' || event.reason === 'clear'
              : replacementVersion !== lastReplacementVersion
          lastReplacementVersion = replacementVersion
          if (
            replaced &&
            !keptMeasurements.has(this) &&
            this.state.nodeMeasurements.clear()
          )
            invalidateNodeMeasurementGeometry(this.state)

          invalidateActiveLayoutsForGraphChange(this.state)
          if (
            this.state.destroyed ||
            event.version !== latestSourceEventVersion
          )
            return
          if (event.version !== this.state.expectedLayoutPositionVersion) {
            invalidateLayoutGeometry(this.state)
          }
          if (
            this.state.destroyed ||
            event.version !== latestSourceEventVersion ||
            this.state.viewRuntime.noteSourceChangeDuringEvaluation(
              this.store.getVersion()
            )
          )
            return
          const result = this.state.viewRuntime.refresh(this.store.snapshot())
          finishViewRefresh(this.state, 'source', result)
        }
        try {
          refresh()
        } catch (error) {
          if (dragErrors.length === 0) throw error
          dragErrors.push(error)
        }
        if (dragErrors.length)
          throw new AggregateError(
            dragErrors,
            'Source change observers failed after publication.'
          )
      })
    )
    try {
      this.state.renderer?.setInvalidationHandler?.(() => {
        if (!this.state.destroyed) this.invalidateRender()
      })
    } catch (error) {
      try {
        this.destroy()
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Renderer invalidation setup failed.'
        )
      }
      throw error
    }
  }

  mount(container: HTMLElement): void {
    return mount(this.state, container)
  }

  unmount(): void {
    return unmount(this.state)
  }

  destroy(): void {
    return destroy(this.state)
  }

  loadGraph(graph: RawGraphInput<NodeData, EdgeData>): GraphMutationResult {
    return this.replaceGraph(graph)
  }

  private replaceGraph(
    graph: RawGraphInput<NodeData, EdgeData>,
    /** All that differs from the current graph, if there is little. */
    changes?: readonly GraphBatchOperation<NodeData, EdgeData>[]
  ): GraphMutationResult {
    assertActive(this.state)
    const makesRoom = hasMadeRoom(graph)
    const moved = this.state.growthRoom?.withMoves(graph)
    if (moved && moved !== graph) {
      graph = moved
      changes = undefined
    }
    const opened = this.state.openNeighbors?.merge(graph, !!changes)
    if (opened) {
      graph = opened.graph
      changes = undefined
    }

    if (this.state.cameraAnimationActive && !changes) {
      const previous = this.store.snapshot()
      const incoming = createGraphStore(graph).snapshot()
      if (!compareGraphSourceContents(previous, incoming).changed)
        return { ok: true, version: previous.version }
    }
    const { arrangedTogether, viewRuntime } = this.state
    const view = viewRuntime.getState()
    arrangedTogether.replace([
      ...this.store.snapshot().nodes,
      // Closed groups only exist in the view.
      ...(view.status === 'current' ? view.snapshot.nodes : [])
    ])
    const transition = makesRoom
      ? prepareLayoutTransition(this.state, true)
      : null
    const result = changes
      ? this.store.applyBatch(changes)
      : this.store.loadGraph(this.withPinnedPlaces(graph))
    opened?.accept()
    transition?.start()
    warnIgnoredFields(graph)
    const { pins } = this.state
    if (
      this.store
        .snapshot()
        .nodes.some(({ key, position }) => position !== null && !pins.has(key))
    )
      arrangedTogether.forgetPrevious()
    return result
  }

  /** New data without positions leaves pinned nodes where they are. */
  private withPinnedPlaces(
    graph: RawGraphInput<NodeData, EdgeData>
  ): RawGraphInput<NodeData, EdgeData> {
    const { pins } = this.state
    if (pins.ids.length === 0 || !Array.isArray(graph?.nodes)) return graph
    let kept = false
    const nodes = graph.nodes.map((node) => {
      if (!node || node.position !== undefined || !pins.has(String(node.id)))
        return node
      const position = this.store.getNode(node.id)?.position
      if (!position) return node
      kept = true
      return { ...node, position }
    })
    return kept ? { ...graph, nodes } : graph
  }

  /**
   * Publish a preserve-mode source refresh, with a compatibility scope for editing extensions.
   *
   * @internal
   */
  loadGraphForInput(
    graph: RawGraphInput<NodeData, EdgeData>,
    changes?: readonly GraphBatchOperation<NodeData, EdgeData>[]
  ): GraphMutationResult {
    const previous = this.snapshot()
    const previousRefresh = this.inputSourceRefresh
    this.inputSourceRefresh = { previous, version: previous.version + 1 }
    try {
      return this.replaceGraph(graph, changes)
    } finally {
      this.inputSourceRefresh = previousRefresh
    }
  }

  /**
   * Compare the actual source records of a preserve-mode load during its synchronous store event.
   *
   * @internal
   */
  isGraphInputRefreshCompatible(
    version: number,
    nodes: readonly GraphId[],
    edgeId?: GraphId
  ): boolean {
    const refresh = this.inputSourceRefresh
    if (refresh?.version !== version || version !== this.store.getVersion())
      return false

    const current = this.snapshot()
    const changes = compareGraphSourceContents(refresh.previous, current)
    if (nodes.some((id) => changes.nodeKeys.has(String(id)))) return false
    if (edgeId === undefined) return true
    if (changes.edgeKeys.has(String(edgeId))) return false
    const edge = this.store.getEdge(edgeId)
    return (
      edge !== undefined &&
      !changes.nodeKeys.has(edge.sourceKey) &&
      !changes.nodeKeys.has(edge.targetKey)
    )
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return this.store.snapshot()
  }

  viewSnapshot(): GraphViewSnapshot<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.viewRuntime.snapshot()
  }

  getViewState(): GraphViewState<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.viewRuntime.getState()
  }

  /** Scalar inspection only; disposed view/source metadata is explicitly unavailable. */
  getDiagnostics(
    options: GraphDiagnosticsReadOptions = {}
  ): GraphEngineDiagnostics {
    return getDiagnostics(this.state, options)
  }

  setViewFilters(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewFilters(this.state, filters)
  }

  getViewConfiguration() {
    assertActive(this.state)
    return this.state.viewRuntime.getConfiguration()
  }

  setViewConfiguration(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[],
    grouping: GraphViewGrouping | undefined,
    projection?: GraphViewProjection | null,
    edgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData> | null
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewConfiguration(
      this.state,
      filters,
      grouping,
      projection,
      edgeAggregation
    )
  }

  setViewProjection(
    projection: GraphViewProjection | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewProjection(this.state, projection)
  }

  setViewEdgeAggregation(
    aggregation: GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewEdgeAggregation(this.state, aggregation)
  }

  setSyntheticNodePositions(
    updates: readonly NodePositionUpdate[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setSyntheticNodePositions(this.state, updates)
  }

  setViewGroups(
    grouping: GraphViewGrouping | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewGroups(this.state, grouping)
  }

  updateViewFilter(
    id: string,
    replacement: GraphViewFilter<NodeData, EdgeData>
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return updateViewFilter(this.state, id, replacement)
  }

  setViewFilterEnabled(
    id: string,
    enabled: boolean
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewFilterEnabled(this.state, id, enabled)
  }

  refreshView(): GraphViewRefreshResult<NodeData, EdgeData> {
    return refreshView(this.state)
  }

  pick(point: ScreenPoint): GraphViewPickResult<NodeData, EdgeData> | null {
    // Until the first layout is ready, every node sits unseen at the origin.
    if (this.state.concealment !== null) return null
    return pick(this.state, point)
  }

  /**
   * Every node and edge at a point, the topmost first, for example for a list
   * of what lies on top of each other. Holds at most 50 items.
   */
  pickAll(
    point: ScreenPoint
  ): readonly GraphViewPickResult<NodeData, EdgeData>[] {
    if (this.state.concealment !== null) return []
    return pickAll(this.state, point)
  }

  /**
   * Where a node or an edge and its labels are on screen, for your own elements
   * next to it. Null while no part of it is in view. Read it again after
   * `render:after`, because a moving camera or node changes it.
   */
  getItemPlace(item: GraphItemRef): GraphItemPlace | null {
    return getItemPlace(this.state, item)
  }

  /** Visible keyboard focus independent of pointer hit-testing. Opt into painted centers with the second argument. */
  pickFocused(
    fallback?: GraphItemRef,
    useRenderedAnchor = false
  ): PickResult<NodeData, EdgeData> | null {
    if (this.getViewState().status === 'stale') return null
    const { focusedNodeId, focusedEdgeId } = this.getInteractionState()
    if (focusedNodeId === null && focusedEdgeId === null && !fallback)
      return null
    const renderer = useRenderedAnchor ? this.state.renderer : undefined
    const snapshot = renderer?.getItemAnchorResult
      ? createPresentationSnapshot(this.state)
      : createRenderSnapshot(this.state)
    const locate = (item: GraphItemRef, world: Point) => {
      const result =
        renderer &&
        resolveGraphItemAnchor(renderer, item, snapshot.viewport, snapshot)
      if (result?.status === 'hidden') return null
      const anchor = result?.status === 'visible' ? result.anchor : undefined
      const screenPoint =
        anchor?.type === 'edge'
          ? anchor.midpoint
          : anchor?.type === 'node'
            ? {
                x: (anchor.bounds.left + anchor.bounds.right) / 2,
                y: (anchor.bounds.top + anchor.bounds.bottom) / 2
              }
            : worldToScreen(snapshot.viewport, world)
      const worldPoint = anchor
        ? screenToWorld(snapshot.viewport, screenPoint)
        : world
      const { width, height } = snapshot.viewport
      // Painted anchors can lie on a clip boundary. Logical points retain
      // the same half-open viewport as ordinary pointer coordinates.
      return screenPoint.x >= 0 &&
        screenPoint.y >= 0 &&
        (anchor
          ? screenPoint.x <= width && screenPoint.y <= height
          : screenPoint.x < width && screenPoint.y < height)
        ? { worldPoint, screenPoint }
        : null
    }
    const locateNode = (id: GraphId) => {
      const node = snapshot.nodes.find(
        (candidate) =>
          candidate.key === String(id) &&
          candidate.style.visible &&
          candidate.style.opacity > 0
      )
      const point = node && locate({ type: 'node', id }, node.position)
      return node && point
        ? { type: 'node' as const, nodeId: node.id, node, ...point }
        : null
    }
    const locateEdge = (id: GraphId) => {
      const edge = snapshot.edges.find(
        (candidate) =>
          candidate.key === String(id) &&
          candidate.style.visible &&
          candidate.style.opacity > 0
      )
      if (!edge) return null
      const from = edge.sourceAnchor ?? edge.sourcePoint
      const to = edge.targetAnchor ?? edge.targetPoint
      const point = locate(
        { type: 'edge', id },
        {
          x: from.x / 2 + to.x / 2,
          y: from.y / 2 + to.y / 2
        }
      )
      return point
        ? { type: 'edge' as const, edgeId: edge.id, edge, ...point }
        : null
    }
    return (
      (focusedNodeId === null ? null : locateNode(focusedNodeId)) ??
      (focusedEdgeId === null ? null : locateEdge(focusedEdgeId)) ??
      (fallback?.type === 'node'
        ? locateNode(fallback.id)
        : fallback?.type === 'edge'
          ? locateEdge(fallback.id)
          : null)
    )
  }

  getStyleRules(): ResolvedGraphStyleRules<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.controlStyles?.app ?? this.state.styleRules
  }

  /** Preflight a complete ordered rule configuration before publishing it. */
  setStyleRules(rules: GraphStyleRules<NodeData, EdgeData>): void {
    return setStyleRules(this.state, rules)
  }

  /** Reevaluate pure rules after application-owned captured state changes. */
  refreshStyles(): void {
    return refreshStyles(this.state)
  }

  /** Read the resolved theme, for example to match your own controls to it. */
  getTheme(): ResolvedTheme {
    assertActive(this.state)
    return this.state.theme
  }

  /**
   * Replace the theme without recreating the engine. Omitted fields use the SDK
   * defaults, which are dark on a dark page while the theme names no color. Node positions stay, so rerun the layout if node sizes changed.
   * Returns false for an equivalent theme.
   */
  setTheme(theme?: RenderThemeInput): boolean {
    return setTheme(this.state, theme)
  }

  /** Replace the layout that `runLayout` uses. This does not start a run. */
  setLayout(layout?: CustomGraphLayout<NodeData, EdgeData>): void {
    assertActive(this.state)
    this.state.layout = layout
  }

  /** Read the immutable palette currently resolved for this engine. */
  getInteractionStyles(): ResolvedInteractionStyleSet {
    assertActive(this.state)
    return this.state.interactionStyles
  }

  /**
   * Install a complete runtime palette. Merge uses SDK defaults as its base.
   * Replace uses only the supplied overlays. A supplied endpoint marker gets
   * the standard triangle and size-8 defaults for its omitted fields.
   * An equivalent resolved palette leaves active region selection intact.
   */
  setInteractionStyles(
    styles: InteractionStyleInput,
    mode: InteractionStyleMode = 'merge'
  ): void {
    updateInteractionStyles(this.state, () =>
      resolveInteractionPalettes(normalizeInteractionStyles(styles), mode)
    )
  }

  /** Restore the palette resolved at engine creation. */
  resetInteractionStyles(): void {
    updateInteractionStyles(this.state, () => this.startupInteractionStyles)
  }

  /** Inspect immutable runtime body measurements without source graph writes. */
  getNodeMeasurements(): readonly GraphNodeMeasurement[] {
    return this.state.nodeMeasurements.snapshot()
  }

  /**
   * The nodes that have a size of their own: set with the size attribute,
   * measured in the page, or fitted to the label with `fitLabel`. Others are as
   * large as the radius in their style.
   */
  getNodeSizes(): readonly GraphNodeMeasurement[] {
    return listNodeSizes(this.state)
  }

  updateNodeMeasurements(
    updates: readonly GraphNodeMeasurement[],
    options: GraphNodeMeasurementOptions = {}
  ): boolean {
    return updateNodeMeasurements(this.state, updates, options)
  }

  clearNodeMeasurements(
    ids?: readonly GraphId[],
    options: GraphNodeMeasurementClearOptions = {}
  ): number {
    return clearNodeMeasurements(this.state, ids, options)
  }

  getAdditionalLabels(): readonly AdditionalLabel[] {
    assertActive(this.state)
    return this.state.additionalLabels
  }

  getAdditionalLabelReport(): readonly AdditionalLabelReportEntry[] {
    return getAdditionalLabelReport(this.state)
  }

  /** Atomic presentation replacement; source data/version remain unchanged. */
  setAdditionalLabels(labels: readonly AdditionalLabel[]): void {
    return setAdditionalLabels(this.state, labels)
  }

  /** Build stable fill measurements, including runtime rectangle overrides. */
  createLayoutGeometry(
    options: CreateLayoutGeometryOptions = {}
  ): LayoutGeometrySnapshot {
    return createLayoutGeometry(this.state, options)
  }

  /** Explicit position-free repair, executed through the ordinary scoped layout path. */
  createLocalArtifactRepair(
    options: LocalArtifactRepairOptions = {}
  ): LocalArtifactRepair<NodeData, EdgeData> {
    assertActive(this.state)
    return new LocalArtifactRepair(
      () => createArtifactRepairSnapshot(this.state),
      options
    )
  }

  /** Install caller-owned layout measurements for the current graph version. */
  setLayoutGeometry(geometry: LayoutGeometrySnapshot | null): void {
    return setLayoutGeometry(this.state, geometry)
  }

  getLayoutArtifacts(): GraphLayoutArtifacts {
    assertActive(this.state)
    return currentLayoutArtifacts(this.state)
  }

  getLayoutGeometry(): LayoutGeometrySnapshot | null {
    assertActive(this.state)
    return this.state.layoutGeometry
  }

  getViewport(): ViewportState {
    assertActive(this.state)

    return this.state.viewport
  }

  getInteractionState(): InteractionRenderState {
    assertActive(this.state)

    return this.state.interaction
  }

  getDisplayDetail(): Readonly<Required<DisplayDetailOptions>> {
    assertActive(this.state)
    return this.state.displayDetail
  }

  /** Acquire independent display-motion ownership. Release is idempotent, including after destroy. */
  acquireMotion(reason: string): () => void {
    return acquireMotion(this.state, reason)
  }

  setDisplayDetail(options: DisplayDetailOptions): void {
    return setDisplayDetail(this.state, options)
  }

  setViewport(viewport: ViewportPartial): ViewportState {
    return setViewport(this.state, viewport)
  }

  /** Apply an immediate zoom, including a gesture clamped to the current zoom. */
  setZoomViewport(viewport: ViewportPartial): ViewportState {
    return this.state.layoutCameraTakeover === null
      ? this.setViewport(viewport)
      : setViewport(this.state, viewport, true)
  }

  getViewportConstraints(): Readonly<ViewportConstraints> | undefined {
    assertActive(this.state)
    return this.state.viewportConstraints
  }

  setViewportConstraints(
    value: ViewportConstraints | undefined
  ): ViewportState {
    return setViewportConstraints(this.state, value)
  }

  zoomToRectangle(
    rectangle: WorldRectangle,
    options: FitBoundsOptions = {}
  ): ViewportState {
    return zoomToRectangle(this.state, rectangle, options)
  }

  /**
   * Brings the whole graph into view. Without options, it fits whole nodes and
   * their names with a small margin, at most at zoom 1.25, as after a layout.
   */
  fitToView(options?: GraphEngineFitOptions): ViewportState {
    return fitToView(this.state, options)
  }

  /** Compute a render-aware camera target without changing the viewport or starting an animation. */
  getFitViewport(options: GraphEngineFitOptions = {}): ViewportState {
    return getFitViewport(this.state, options)
  }

  setInteractionState(
    interaction: InteractionRenderStateInput
  ): InteractionRenderState {
    return setInteractionState(this.state, interaction)
  }

  /** Change selection and drag paint priority without changing the graph. */
  setRaiseActiveItems(enabled: boolean): void {
    assertActive(this.state)
    if (this.state.raiseActiveItems === enabled) return
    this.state.raiseActiveItems = enabled
    this.state.renderSnapshotCache = null
    scheduleRenderIfMounted(this.state, 'manual')
  }

  /** What `hideItems` and `showOnlyItems` have hidden. */
  getHiddenItems(): GraphHiddenItems {
    return this.state.hiddenItems.current
  }

  /**
   * Hides these nodes and edges, in addition to those hidden already. A group
   * stands for all of its members. Everything else keeps its place, and so does
   * the camera. Returns false when nothing changes.
   */
  hideItems(items: GraphItemIds): boolean {
    return hideItems(this.state, items)
  }

  /**
   * Hides everything except these nodes and the edges between them. Edges
   * without nodes stay with both of their ends. Items that arrive later show.
   * Without any item, nothing changes.
   */
  showOnlyItems(items: GraphItemIds): boolean {
    return showOnlyItems(this.state, items)
  }

  /** Shows everything that `hideItems` and `showOnlyItems` have hidden. */
  showAllItems(): boolean {
    return showAllItems(this.state)
  }

  /** Takes back the last of these three calls. */
  undoHide(): boolean {
    return undoHide(this.state)
  }

  canUndoHide(): boolean {
    return this.state.hiddenItems.canUndo
  }

  /** Replaces the hidden items, for example with stored ones. It ends undo. */
  setHiddenItems(items: GraphItemIds): boolean {
    return setHiddenItems(this.state, items)
  }

  /** The pinned nodes. The array stays the same until a pin changes. */
  getPinnedNodeIds(): readonly GraphId[] {
    return this.state.pins.ids
  }

  isNodePinned(id: GraphId): boolean {
    return this.state.pins.has(String(id))
  }

  /**
   * Replaces the pinned nodes. A pinned node keeps its place in every layout,
   * simulation and update, and people can still drag it. An id without a node
   * stays in the list. Returns false when nothing changes.
   */
  setPinnedNodeIds(ids: readonly GraphId[]): boolean {
    return setPinnedNodeIds(this.state, ids)
  }

  /** Pins these nodes where they are, in addition to those pinned already. */
  pinNodes(ids: readonly GraphId[]): boolean {
    return changePins(this.state, ids, true)
  }

  /** Lets layouts move these nodes again, or all nodes when left out. */
  unpinNodes(ids?: readonly GraphId[]): boolean {
    return ids === undefined
      ? setPinnedNodeIds(this.state, [])
      : changePins(this.state, ids, false)
  }

  /** Pins each node that someone drags or moves with the keyboard. */
  setPinOnDrag(enabled: boolean): void {
    assertActive(this.state)
    this.state.pinOnDrag = enabled
  }

  /**
   * Routes the edges of a node again after someone has moved it, and those that
   * it now covers. Pass router options to change the distances.
   */
  setRerouteOnDrag(options: boolean | ObstacleRouterOptions): void {
    setRerouteOnDrag(this.state, options)
  }

  /**
   * Moves nodes aside when one of them grows, for example a card that opens. They
   * go back when it shrinks again.
   */
  setMakeRoom(enabled: boolean): void {
    setMakeRoom(this.state, enabled)
  }

  /**
   * Turns the overview of a large graph on or off, see
   * `GraphEngineOptions.overview`. `false` shows every node again.
   */
  setOverview(
    overview: boolean | GraphOverviewOptions<NodeData> | undefined
  ): void {
    setOverview(this.state, overview)
  }

  /**
   * Input-host hook: a person has moved these nodes.
   *
   * @internal
   */
  nodesMoved(ids: readonly GraphId[]): void {
    if (this.state.destroyed) return
    if (this.state.pinOnDrag) this.pinNodes(ids)
    void rerouteMovedEdges(this.state)
  }

  /**
   * Input-host hook: where nodes were before a person moved them.
   *
   * @internal
   */
  reportMove(from: readonly NodePositionUpdate[]): void {
    if (this.state.destroyed) return
    emitLifecycle(this.state, {
      type: 'nodes:moved',
      snapshotVersion: this.store.getVersion(),
      from
    })
  }

  resize(size: ViewportSize): ViewportState {
    return resize(this.state, size)
  }

  /** Current explicit edge attachment resolver, or null for boundary clipping. */
  getEdgeAnchors(): GraphEdgeAnchorResolver<NodeData, EdgeData> | null {
    assertActive(this.state)
    return this.state.edgeAnchors
  }

  /**
   * Replace the explicit edge attachment resolver. Drawing, picking and SVG
   * export share the resulting endpoints. Pass null to restore clipping.
   */
  setEdgeAnchors(
    resolver: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  ): void {
    assertActive(this.state)
    if (resolver !== null && typeof resolver !== 'function')
      throw new TypeError('Edge anchor resolver must be a function or null.')
    if (resolver === this.state.edgeAnchors) return
    this.state.edgeAnchors = resolver
    this.state.renderSnapshotCache = null
    scheduleRenderIfMounted(this.state, 'manual')
  }

  /**
   * The paddings of the group boxes that you draw. Edges to a group end at this
   * box. They default to those of `createGroupBackgroundLayer`, and the
   * framework components set them on their own.
   */
  setGroupBoxPadding(padding: GraphGroupBoxPadding): void {
    assertActive(this.state)
    const next = readGroupBoxPadding(padding)
    const { groupBoxPadding: before } = this.state
    if (
      next.padding === before.padding &&
      next.nestedPadding === before.nestedPadding
    )
      return
    this.state.groupBoxPadding = next
    this.state.renderSnapshotCache = null
    scheduleRenderIfMounted(this.state, 'manual')
  }

  invalidateRender(): void {
    return invalidateRender(this.state)
  }

  render(): void {
    return render(this.state)
  }

  /** Animate visible positions without publishing source changes on each frame. */
  animateLayoutResult(
    result: CustomLayoutResult,
    options: GraphEngineLayoutAnimationOptions = {}
  ): GraphAnimationHandle {
    return animateLayoutResult(
      this.state,
      completeLayoutResult(this.state, result),
      options
    )
  }

  /** Animate camera focus/zoom, carrying the zoom range of a target from getFitViewport. */
  animateViewport(
    target: Pick<ViewportPartial, 'center' | 'zoom' | 'minZoom' | 'maxZoom'>,
    options: GraphEngineViewportAnimationOptions = {}
  ): GraphAnimationHandle {
    return animateViewport(this.state, target, options)
  }

  /** Start an explicit, version-guarded simulation transaction. Core stays canonical until commit. */
  startSimulation(
    source: SimulationSource<NodeData, EdgeData>,
    options: GraphSimulationOptions = {}
  ): GraphSimulationHandle {
    return startSimulation(this.state, source, options)
  }

  /**
   * Bounded CSS-center capture for the shared optional region-selection controller.
   *
   * @internal
   */
  captureRegionSelection(
    options: GraphRegionCaptureOptions = {}
  ): GraphRegionCaptureStart {
    return captureRegionSelection(this.state, options)
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  startNodeDragGroup(
    options: GraphNodeDragGroupOptions
  ): GraphNodeDragGroupStart {
    return startNodeDragGroup(this.state, options)
  }

  /**
   * Input-host hook: a drag of all nodes in a view group. Hidden ones move along,
   * and so does the node of a closed group.
   */
  startGroupDrag(options: GraphGroupDragOptions): GraphNodeDragGroupStart {
    return startGroupDrag(this.state, options)
  }

  /**
   * The id of the innermost open group whose box contains a point on the
   * surface, or null. The name on the top border counts as well. The paddings
   * default to those of `setGroupBoxPadding`.
   */
  pickGroup(
    point: Readonly<ScreenPoint>,
    options: GraphGroupBoxPadding = {}
  ): string | null {
    assertActive(this.state)
    return pickGroupBox(this, point, options)?.id ?? null
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  canDragNode(id: GraphId): boolean {
    return this.state.simulation?.canDrag(id) ?? true
  }

  /** Shared input host writes preview while a simulation owns the position transaction. */
  updateNodePosition(id: GraphId, position: Point): void {
    assertActive(this.state)
    if (this.state.simulation) this.state.simulation.drag(id, position)
    else {
      const current = this.store.getNode(id)?.position
      if (current?.x !== position.x || current?.y !== position.y)
        this.store.updateNodePosition(id, position)
    }
  }

  applyLayoutResult(
    result: CustomLayoutResult,
    options: Omit<GraphEngineLayoutOptions, 'measureNodes'> = {}
  ): GraphEngineLayoutApplication {
    const transition = prepareLayoutTransition(this.state, options.animate)
    const application = applyLayoutResult(
      this.state,
      completeLayoutResult(this.state, result),
      options
    )
    const animation = transition?.start()
    return animation
      ? Object.freeze({ ...application, animation })
      : application
  }

  /**
   * Runs the `layout` of this engine. Without one, it resolves with null and
   * says so once in the console. `startInitialLayout(engine, { rearrange: true })`
   * arranges the graph automatically.
   */
  async runLayout(
    options: GraphEngineLayoutOptions = {}
  ): Promise<GraphEngineLayoutRun | null> {
    const layout = this.state.chosenLayout ?? this.state.layout
    if (!layout && !this.state.destroyed && !this.warnedOfLayout) {
      this.warnedOfLayout = true
      warn((texts) => texts.warnMissingLayout())
    }
    return executeLayout(this.state, layout, options)
  }

  /** Scalar ownership stamp; also safe to inspect after destruction. */
  getPositionRevision(): number {
    return this.state.positionOwnerSequence
  }

  /** Cancel only this Engine's current jobs; canonical publications remain. */
  cancelPositionWork(): number {
    return cancelPositionWork(this.state)
  }

  /** Compute and hold a position-only presentation until explicit Apply/Discard. */
  startLayoutPreview(
    layout: CustomGraphLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {}
  ): GraphLayoutPreviewHandle {
    return startLayoutPreview(this.state, layout, options)
  }

  startLayout(
    layout: CustomGraphLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {}
  ): GraphEngineLayoutHandle {
    return startLayout(this.state, layout, options)
  }

  onLifecycle<TType extends GraphEngineLifecycleEvent['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEngineLifecycleEvent, { type: TType }>
    ) => void
  ): Unsubscribe {
    return this.state.lifecycleEvents.on(type, handler)
  }

  onAnyLifecycle(handler: GraphEngineLifecycleListener): Unsubscribe {
    return this.state.lifecycleEvents.onAny(handler)
  }

  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe {
    assertActive(this.state)

    return trackCleanup(this.state, this.store.on(type, handler))
  }

  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe {
    assertActive(this.state)

    return trackCleanup(this.state, this.store.onAny(handler))
  }
}
