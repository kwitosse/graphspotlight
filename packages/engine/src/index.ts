import {
  corePackageName,
  createGraphStore,
  type GraphEvent,
  type GraphEventTarget,
  type GraphId,
  type GraphMutationResult,
  type GraphSnapshot,
  type GraphStore,
  type InternalGraphId,
  type PackageInfo,
  type Point,
  type RawGraph,
  type Unsubscribe
} from '@graphora/core'
import {
  layoutsPackageName,
  type LayoutCapabilities,
  type GraphLayout,
  type LayoutGeometrySnapshot,
  type LayoutOutputRequest,
  type LayoutRunContext,
  type LayoutResult
} from '@graphora/layouts'
import {
  createViewport,
  fitBounds,
  mergeInteractionRenderState,
  rendererPackageName,
  resolveEdgeStyle,
  resolveInteractionStyles,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme,
  setViewport as updateViewport,
  type FitBoundsOptions,
  type GraphRenderer,
  type InteractionRenderState,
  type InteractionRenderStateInput,
  type InteractionStyleInput,
  type RenderEdge,
  type RenderLabel,
  type RenderNode,
  type RenderSnapshot,
  type RenderThemeInput,
  type ResolvedInteractionStyleSet,
  type ResolvedTheme,
  type ViewportSize,
  type ViewportPartial,
  type ViewportState,
  type WorldPoint
} from '@graphora/renderer'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleEventType,
  GraphEngineLifecycleListener,
  GraphEngineLifecycleObserverErrorHandler,
  GraphEngineRenderMode,
  GraphEngineRenderReason
} from './lifecycle.js'
import {
  createBaseLayoutGeometry,
  hasCompleteNodeGeometry,
  layoutProvenanceEquals,
  rebaseLayoutGeometry,
  validateGeometryForSnapshot,
  type CreateLayoutGeometryOptions
} from './layout-geometry.js'

export type {
  GraphEngineDestroyedEvent,
  GraphEngineLayoutCancelledEvent,
  GraphEngineLayoutCompletedEvent,
  GraphEngineLayoutErrorEvent,
  GraphEngineLayoutStaleEvent,
  GraphEngineLayoutStartedEvent,
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleEventType,
  GraphEngineLifecycleListener,
  GraphEngineLifecycleObserverErrorHandler,
  GraphEngineRenderAfterEvent,
  GraphEngineRenderBeforeEvent,
  GraphEngineRenderErrorEvent,
  GraphEngineRenderMode,
  GraphEngineRenderReason,
  GraphEngineRenderScheduledEvent
} from './lifecycle.js'
export type { CreateLayoutGeometryOptions } from './layout-geometry.js'

export const enginePackageName = '@graphora/engine'

export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

export const enginePackageDependencies = [
  corePackageName,
  rendererPackageName,
  layoutsPackageName
] as const

export {
  GRAPHORA_COLLAPSE_ATTRIBUTE,
  collapseGroup,
  createCollapseState,
  createCollapsedGraph,
  expandGroup,
  isGroupCollapsed,
  toggleCollapsedGroup
} from './collapse.js'
export type {
  CollapseEdgeGroup,
  CollapseGroup,
  CollapseState,
  CollapseStateInput,
  CollapsedGraphOptions
} from './collapse.js'
export { createGraphPositionMemory } from './position-memory.js'
export type {
  GraphPositionMemory,
  GraphPositionMemoryOptions
} from './position-memory.js'
export {
  GRAPHORA_CLUSTER_ATTRIBUTE,
  createClusteredGraph
} from './clustering.js'
export type {
  ClusterEdgeGroup,
  ClusteredGraphOptions,
  ClusterGroup
} from './clustering.js'

export type GraphEngineRenderer<
  NodeData = unknown,
  EdgeData = unknown
> = GraphRenderer<NodeData, EdgeData>

export type GraphEngineLayout<
  NodeData = unknown,
  EdgeData = unknown
> = GraphLayout<NodeData, EdgeData>

export interface GraphEngineLayoutOptions {
  readonly fitToView?: boolean | FitBoundsOptions
  readonly output?: LayoutOutputRequest
}

export interface GraphEngineLayoutApplication {
  readonly result: LayoutResult
  readonly appliedNodeCount: number
  readonly appliedVersion: number
  readonly bounds: LayoutResult['bounds']
  readonly viewport: ViewportState
}

export interface GraphEngineLayoutRun extends GraphEngineLayoutApplication {
  readonly layoutName: string
}

export type GraphEngineRenderHandle = number | ReturnType<typeof setTimeout>

export interface GraphEngineRenderScheduler {
  schedule(callback: () => void): GraphEngineRenderHandle
  cancel(handle: GraphEngineRenderHandle): void
}

export interface GraphEngineResizeObserver {
  observe(container: HTMLElement): void
  disconnect(): void
}

export type GraphEngineResizeObserverFactory = (
  callback: (size: ViewportSize) => void
) => GraphEngineResizeObserver | null

export interface GraphEngineOptions<NodeData = unknown, EdgeData = unknown> {
  graph?: RawGraph<NodeData, EdgeData>
  store?: GraphStore<NodeData, EdgeData>
  renderer?: GraphRenderer<NodeData, EdgeData>
  layout?: GraphEngineLayout<NodeData, EdgeData>
  viewport?: ViewportState
  theme?: RenderThemeInput
  interaction?: InteractionRenderStateInput
  interactionStyles?: InteractionStyleInput
  renderScheduler?: GraphEngineRenderScheduler
  resizeObserverFactory?: GraphEngineResizeObserverFactory | null
  lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler
}

interface PendingRender {
  handle: GraphEngineRenderHandle | null
  readonly reasons: Set<GraphEngineRenderReason>
}

interface ActiveLayoutRun {
  readonly runId: number
  readonly layoutName: string
  readonly snapshotVersion: number
  readonly geometryGeneration: number
  readonly cancellation: Promise<never>
  readonly rejectCancellation: (error: Error) => void
  terminal: boolean
}

interface QueuedLifecycleEvent {
  readonly event: GraphEngineLifecycleEvent
  readonly deliverAfterDestroy: boolean
}

export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly renderer?: GraphRenderer<NodeData, EdgeData>
  private readonly layout?: GraphEngineLayout<NodeData, EdgeData>
  private readonly renderScheduler: GraphEngineRenderScheduler
  private readonly resizeObserverFactory: GraphEngineResizeObserverFactory | null
  private readonly lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler
  private readonly theme: ResolvedTheme
  private readonly interactionStyles: ResolvedInteractionStyleSet
  private viewport: ViewportState
  private interaction: InteractionRenderState
  private readonly cleanups = new Set<Unsubscribe>()
  private readonly lifecycleListenersByType = new Map<
    GraphEngineLifecycleEventType,
    Set<GraphEngineLifecycleListener>
  >()
  private readonly anyLifecycleListeners =
    new Set<GraphEngineLifecycleListener>()
  private readonly lifecycleEventQueue: QueuedLifecycleEvent[] = []
  private dispatchingLifecycle = false
  private pendingRender: PendingRender | null = null
  private readonly deferredRenderReasons = new Set<GraphEngineRenderReason>()
  private resizeObserver: GraphEngineResizeObserver | null = null
  private renderSuppressionDepth = 0
  private rendering = false
  private layoutRunSequence = 0
  private layoutGeometry: LayoutGeometrySnapshot | null = null
  private layoutGeometryGeneration = 0
  private expectedLayoutPositionVersion: number | null = null
  private readonly activeLayoutRuns = new Map<number, ActiveLayoutRun>()
  private publishingLayoutRun: ActiveLayoutRun | null = null
  private destroyLifecyclePending = false
  private destroyLifecycleFinished = false
  private mounted = false
  private destroyed = false

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.store = options.store ?? createGraphStore(options.graph)
    this.renderer = options.renderer
    this.layout = options.layout
    this.viewport = options.viewport ?? createViewport()
    this.theme = resolveRenderTheme(options.theme)
    this.interaction = mergeInteractionRenderState(options.interaction)
    this.interactionStyles = resolveInteractionStyles(options.interactionStyles)
    this.renderScheduler = options.renderScheduler ?? defaultRenderScheduler
    this.lifecycleObserverErrorHandler = options.lifecycleObserverErrorHandler
    this.resizeObserverFactory =
      options.resizeObserverFactory === undefined
        ? createDefaultResizeObserver
        : options.resizeObserverFactory

    if (options.store && options.graph) {
      this.store.loadGraph(options.graph)
    }

    this.trackCleanup(
      this.store.on('graph:changed', (event) => {
        if (this.destroyed) {
          return
        }

        this.invalidateActiveLayoutsForGraphChange()
        if (event.version !== this.expectedLayoutPositionVersion) {
          this.invalidateLayoutGeometry()
        }
        if (this.renderSuppressionDepth === 0) {
          this.scheduleRenderIfMounted('graph')
        }
      })
    )
  }

  mount(container: HTMLElement): void {
    this.assertActive()

    if (this.mounted) {
      this.unmount()
    }

    this.renderer?.mount(container)
    this.mounted = true
    this.resizeRenderer(readContainerSize(container, this.viewport))
    this.observeContainer(container)
    this.scheduleRenderIfMounted('mount')
  }

  unmount(): void {
    if (!this.mounted) {
      return
    }

    this.mounted = false
    this.cancelPendingRender()
    this.disconnectResizeObserver()
    this.renderer?.unmount()
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.destroyed = true
    this.cancelActiveLayoutRuns('destroyed')
    this.layoutGeometry = null
    this.layoutGeometryGeneration += 1
    const errors: unknown[] = []

    for (const cleanup of [...this.cleanups]) {
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    }
    this.cleanups.clear()

    const wasMounted = this.mounted
    this.mounted = false
    try {
      this.cancelPendingRender()
    } catch (error) {
      errors.push(error)
    }
    this.deferredRenderReasons.clear()
    try {
      this.disconnectResizeObserver()
    } catch (error) {
      errors.push(error)
    }
    if (wasMounted) {
      try {
        this.renderer?.unmount()
      } catch (error) {
        errors.push(error)
      }
    }
    try {
      this.renderer?.destroy?.()
    } catch (error) {
      errors.push(error)
    }

    if (this.publishingLayoutRun !== null) {
      this.destroyLifecyclePending = true
    } else {
      this.finishDestroyLifecycle()
    }

    throwDestroyErrors(errors)
  }

  loadGraph(graph: RawGraph<NodeData, EdgeData>): GraphMutationResult {
    this.assertActive()

    return this.store.loadGraph(graph)
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return this.store.snapshot()
  }

  /** Build explicit base node measurements from theme and node attributes. */
  createLayoutGeometry(
    options: CreateLayoutGeometryOptions = {}
  ): LayoutGeometrySnapshot {
    this.assertActive()
    return createBaseLayoutGeometry(this.snapshot(), this.theme, options)
  }

  /** Install caller-owned layout measurements for the current graph version. */
  setLayoutGeometry(geometry: LayoutGeometrySnapshot | null): void {
    this.assertActive()
    this.layoutGeometry =
      geometry === null
        ? null
        : validateGeometryForSnapshot(geometry, this.snapshot())
    this.layoutGeometryGeneration += 1
    this.invalidateActiveLayoutsForGeometryChange()
  }

  getLayoutGeometry(): LayoutGeometrySnapshot | null {
    this.assertActive()
    return this.layoutGeometry
  }

  getViewport(): ViewportState {
    this.assertActive()

    return this.viewport
  }

  getInteractionState(): InteractionRenderState {
    this.assertActive()

    return this.interaction
  }

  setViewport(viewport: ViewportPartial): ViewportState {
    this.assertActive()

    const previousViewport = this.viewport
    this.viewport = updateViewport(this.viewport, viewport)

    if (hasViewportSizeChanged(previousViewport, this.viewport)) {
      this.renderer?.resize({
        width: this.viewport.width,
        height: this.viewport.height
      })
    }

    this.scheduleRenderIfMounted('viewport')

    return this.viewport
  }

  setInteractionState(
    interaction: InteractionRenderStateInput
  ): InteractionRenderState {
    this.assertActive()

    this.interaction = mergeInteractionRenderState(interaction)
    this.scheduleRenderIfMounted('interaction')

    return this.interaction
  }

  resize(size: ViewportSize): ViewportState {
    this.assertActive()

    this.resizeRenderer(size)
    this.scheduleRenderIfMounted('resize')

    return this.viewport
  }

  invalidateRender(): void {
    this.assertActive()
    this.scheduleRenderIfMounted('manual')
  }

  render(): void {
    this.assertActive()

    if (this.rendering) {
      return
    }

    const pendingReasons = this.cancelPendingRender()
    this.renderNow('immediate', [...pendingReasons, 'manual'])
  }

  applyLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutOptions = {}
  ): GraphEngineLayoutApplication {
    this.assertActive()
    const snapshotBefore = this.snapshot()
    const geometryBefore = this.layoutGeometry
    const geometryGeneration = this.layoutGeometryGeneration
    validateLayoutResultForStore(result, this.store)
    validateUnsupportedLayoutArtifacts(result)
    validateResultProvenance(result, geometryBefore)
    validateGeometryAwareBounds(result, snapshotBefore)
    const nextViewport = fitViewportAfterLayout(this.viewport, result, options)

    let appliedVersion = snapshotBefore.version
    this.renderSuppressionDepth += 1
    this.viewport = nextViewport
    try {
      this.expectedLayoutPositionVersion =
        result.positions.length === 0 ? null : snapshotBefore.version + 1
      appliedVersion = this.store.updateNodePositions(result.positions).version
    } finally {
      this.expectedLayoutPositionVersion = null
      this.renderSuppressionDepth -= 1
      if (this.renderSuppressionDepth === 0) {
        this.flushDeferredRenderReasons()
      }
    }

    if (
      geometryBefore !== null &&
      result.positions.length > 0 &&
      !this.destroyed &&
      this.snapshot().version === appliedVersion &&
      this.layoutGeometryGeneration === geometryGeneration &&
      this.layoutGeometry === geometryBefore
    ) {
      this.layoutGeometry = rebaseLayoutGeometry(geometryBefore, appliedVersion)
    }

    this.scheduleRenderIfMounted('layout')

    return Object.freeze({
      result,
      appliedNodeCount: result.positions.length,
      appliedVersion,
      bounds: result.bounds,
      viewport: this.viewport
    })
  }

  async runLayout(
    options: GraphEngineLayoutOptions = {}
  ): Promise<GraphEngineLayoutRun | null> {
    if (this.dispatchingLifecycle) {
      await Promise.resolve()
    }
    this.assertActive()

    if (!this.layout) {
      return null
    }

    const runId = (this.layoutRunSequence += 1)
    const snapshot = this.snapshot()
    const snapshotVersion = snapshot.version
    const output = normalizeLayoutOutputRequest(options.output)
    const capabilities = this.layout.capabilities
    validateArtifactRequestSupport(this.layout.name, capabilities, output)
    const nodeGeometryCapability = capabilities?.nodeGeometry ?? 'ignored'
    const geometry =
      nodeGeometryCapability === 'ignored' ? undefined : this.layoutGeometry
    if (
      nodeGeometryCapability === 'required' &&
      (geometry === undefined ||
        geometry === null ||
        !hasCompleteNodeGeometry(geometry, snapshot))
    ) {
      throw new Error(
        `Layout ${JSON.stringify(this.layout.name)} requires geometry for every active node.`
      )
    }
    const context: LayoutRunContext = Object.freeze({
      ...(geometry === undefined || geometry === null ? {} : { geometry }),
      output
    })
    const geometryGeneration = this.layoutGeometryGeneration
    const run = this.createActiveLayoutRun(
      runId,
      this.layout.name,
      snapshotVersion,
      geometryGeneration
    )
    this.activeLayoutRuns.set(runId, run)
    this.emitLifecycle({
      type: 'layout:started',
      runId,
      layoutName: run.layoutName,
      snapshotVersion
    })
    this.cancelLayoutRunsBefore(runId)

    if (run.terminal) {
      return run.cancellation
    }

    let layoutPromise: Promise<LayoutResult>
    try {
      layoutPromise = Promise.resolve(this.layout.run(snapshot, context))
    } catch (error) {
      this.finishLayoutError(run, error)
      throw error
    }

    try {
      const result = await Promise.race([layoutPromise, run.cancellation])

      if (run.terminal) {
        return run.cancellation
      }

      if (this.destroyed) {
        this.cancelLayoutRun(run, 'destroyed')
        return run.cancellation
      }

      if (this.snapshot().version !== snapshotVersion) {
        this.staleLayoutRun(run)
        return run.cancellation
      }
      if (this.layoutGeometryGeneration !== geometryGeneration) {
        throw new Error(
          'Layout run was superseded by a layout geometry change.'
        )
      }

      if (geometry !== undefined && geometry !== null) {
        if (result.provenance === undefined) {
          throw new Error(
            `Layout ${JSON.stringify(this.layout.name)} must return the supplied geometry provenance.`
          )
        }
        if (!layoutProvenanceEquals(result.provenance, geometry.provenance)) {
          throw new Error(
            `Layout ${JSON.stringify(this.layout.name)} returned mismatched geometry provenance.`
          )
        }
      }

      // This is the commit boundary. Core position events occur inside the
      // publication below and describe an already-applied atomic update.
      this.activeLayoutRuns.delete(runId)
      this.publishingLayoutRun = run
      let application: GraphEngineLayoutApplication
      try {
        application = this.applyLayoutResult(result, options)
      } catch (error) {
        this.finishLayoutError(run, error)
        throw error
      } finally {
        this.publishingLayoutRun = null
      }

      run.terminal = true
      this.emitLifecycle({
        type: 'layout:completed',
        runId,
        layoutName: run.layoutName,
        snapshotVersion,
        appliedVersion: application.appliedVersion,
        appliedNodeCount: application.appliedNodeCount
      })
      this.finishPendingDestroyLifecycle()

      return Object.freeze({
        ...application,
        layoutName: run.layoutName
      })
    } catch (error) {
      if (!run.terminal) {
        this.finishLayoutError(run, error)
      }
      this.finishPendingDestroyLifecycle()
      throw error
    }
  }

  onLifecycle<TType extends GraphEngineLifecycleEvent['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEngineLifecycleEvent, { type: TType }>
    ) => void
  ): Unsubscribe {
    this.assertActive()
    const listeners = this.lifecycleListenersByType.get(type) ?? new Set()
    const listener = handler as GraphEngineLifecycleListener
    listeners.add(listener)
    this.lifecycleListenersByType.set(type, listeners)

    return this.trackLifecycleCleanup(() => {
      listeners.delete(listener)
      if (listeners.size === 0) {
        this.lifecycleListenersByType.delete(type)
      }
    })
  }

  onAnyLifecycle(handler: GraphEngineLifecycleListener): Unsubscribe {
    this.assertActive()
    this.anyLifecycleListeners.add(handler)

    return this.trackLifecycleCleanup(() => {
      this.anyLifecycleListeners.delete(handler)
    })
  }

  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe {
    this.assertActive()

    return this.trackCleanup(this.store.on(type, handler))
  }

  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe {
    this.assertActive()

    return this.trackCleanup(this.store.onAny(handler))
  }

  private trackCleanup(cleanup: Unsubscribe): Unsubscribe {
    let active = true
    const trackedCleanup = (): void => {
      if (!active) {
        return
      }

      active = false
      this.cleanups.delete(trackedCleanup)
      cleanup()
    }

    this.cleanups.add(trackedCleanup)

    return trackedCleanup
  }

  private trackLifecycleCleanup(cleanup: Unsubscribe): Unsubscribe {
    let active = true

    return () => {
      if (!active) {
        return
      }

      active = false
      cleanup()
    }
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('GraphEngine has been destroyed.')
    }
  }

  private scheduleRenderIfMounted(reason: GraphEngineRenderReason): void {
    if (this.rendering || this.renderSuppressionDepth > 0) {
      this.deferredRenderReasons.add(reason)
      return
    }

    if (this.destroyed || !this.mounted || this.renderer === undefined) {
      return
    }

    if (this.pendingRender !== null) {
      this.pendingRender.reasons.add(reason)
      return
    }

    const pending: PendingRender = {
      handle: null,
      reasons: new Set([reason])
    }
    this.pendingRender = pending
    try {
      pending.handle = this.renderScheduler.schedule(() => {
        if (this.pendingRender !== pending) {
          return
        }

        this.pendingRender = null

        if (this.destroyed || !this.mounted) {
          return
        }

        this.renderNow('scheduled', [...pending.reasons])
      })
    } catch (error) {
      if (this.pendingRender === pending) {
        this.pendingRender = null
      }
      throw error
    }
    this.emitLifecycle({
      type: 'render:scheduled',
      reason,
      snapshotVersion: this.snapshot().version
    })
  }

  private cancelPendingRender(): readonly GraphEngineRenderReason[] {
    if (this.pendingRender === null) {
      return []
    }

    const pending = this.pendingRender
    this.pendingRender = null
    if (pending.handle !== null) {
      this.renderScheduler.cancel(pending.handle)
    }

    return [...pending.reasons]
  }

  private renderNow(
    mode: GraphEngineRenderMode,
    reasons: readonly GraphEngineRenderReason[]
  ): void {
    if (this.renderer === undefined) {
      return
    }

    const renderReasons = Object.freeze([...new Set(reasons)])
    const snapshotVersion = this.snapshot().version
    const mountedAtStart = this.mounted
    this.rendering = true
    try {
      const snapshot = this.createRenderSnapshot()
      this.emitLifecycle({
        type: 'render:before',
        mode,
        reasons: renderReasons,
        snapshotVersion
      })

      if (this.destroyed || (mountedAtStart && !this.mounted)) {
        return
      }

      this.renderer.render(snapshot)

      if (this.destroyed) {
        return
      }

      this.emitLifecycle({
        type: 'render:after',
        mode,
        reasons: renderReasons,
        snapshotVersion
      })
    } catch (error) {
      if (!this.destroyed) {
        this.emitLifecycle({
          type: 'render:error',
          mode,
          reasons: renderReasons,
          snapshotVersion,
          error
        })
      }
      throw error
    } finally {
      this.rendering = false
      this.flushDeferredRenderReasons()
    }
  }

  private flushDeferredRenderReasons(): void {
    if (this.rendering || this.renderSuppressionDepth > 0) {
      return
    }

    const deferredReasons = [...this.deferredRenderReasons]
    this.deferredRenderReasons.clear()
    for (const reason of deferredReasons) {
      this.scheduleRenderIfMounted(reason)
    }
  }

  private resizeRenderer(size: ViewportSize): void {
    this.viewport = updateViewport(this.viewport, size)
    this.renderer?.resize({
      width: this.viewport.width,
      height: this.viewport.height
    })
  }

  private createActiveLayoutRun(
    runId: number,
    layoutName: string,
    snapshotVersion: number,
    geometryGeneration: number
  ): ActiveLayoutRun {
    let rejectCancellation: (error: Error) => void = () => {}
    const cancellation = new Promise<never>((_resolve, reject) => {
      rejectCancellation = reject
    })
    void cancellation.catch(() => undefined)

    return {
      runId,
      layoutName,
      snapshotVersion,
      geometryGeneration,
      cancellation,
      rejectCancellation,
      terminal: false
    }
  }

  private cancelActiveLayoutRuns(reason: 'superseded' | 'destroyed'): void {
    for (const run of [...this.activeLayoutRuns.values()]) {
      this.cancelLayoutRun(run, reason)
    }
  }

  private cancelLayoutRunsBefore(runId: number): void {
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.runId < runId) {
        this.cancelLayoutRun(run, 'superseded')
      }
    }
  }

  private cancelLayoutRun(
    run: ActiveLayoutRun,
    reason: 'superseded' | 'destroyed'
  ): void {
    if (run.terminal) {
      return
    }

    run.terminal = true
    this.activeLayoutRuns.delete(run.runId)
    this.emitLifecycle({
      type: 'layout:cancelled',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      reason
    })
    run.rejectCancellation(
      new Error(
        reason === 'superseded'
          ? 'Layout run was superseded by a newer layout run.'
          : 'GraphEngine has been destroyed.'
      )
    )
  }

  private invalidateActiveLayoutsForGraphChange(): void {
    const currentVersion = this.snapshot().version
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.snapshotVersion !== currentVersion) {
        this.staleLayoutRun(run, currentVersion)
      }
    }
  }

  private invalidateActiveLayoutsForGeometryChange(): void {
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.geometryGeneration !== this.layoutGeometryGeneration) {
        this.staleLayoutRun(run, this.snapshot().version, 'geometry-changed')
      }
    }
  }

  private invalidateLayoutGeometry(): void {
    if (this.layoutGeometry === null) return
    this.layoutGeometry = null
    this.layoutGeometryGeneration += 1
  }

  private staleLayoutRun(
    run: ActiveLayoutRun,
    currentVersion = this.snapshot().version,
    reason: 'graph-changed' | 'geometry-changed' = 'graph-changed'
  ): void {
    if (run.terminal) {
      return
    }

    run.terminal = true
    this.activeLayoutRuns.delete(run.runId)
    this.emitLifecycle({
      type: 'layout:stale',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      currentVersion,
      reason
    })
    run.rejectCancellation(
      new Error(
        reason === 'graph-changed'
          ? 'Layout run was superseded by a graph change.'
          : 'Layout run was superseded by a layout geometry change.'
      )
    )
  }

  private finishLayoutError(run: ActiveLayoutRun, error: unknown): void {
    if (run.terminal) {
      return
    }

    run.terminal = true
    this.activeLayoutRuns.delete(run.runId)
    this.emitLifecycle({
      type: 'layout:error',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      error
    })
  }

  private emitLifecycle(event: GraphEngineLifecycleEvent): void {
    const frozenEvent = Object.freeze(event) as GraphEngineLifecycleEvent
    this.lifecycleEventQueue.push({
      event: frozenEvent,
      deliverAfterDestroy: this.destroyed
    })
    if (this.dispatchingLifecycle) {
      return
    }

    this.dispatchingLifecycle = true
    try {
      while (this.lifecycleEventQueue.length > 0) {
        const queued = this.lifecycleEventQueue.shift()
        if (queued === undefined) {
          break
        }
        const listeners = this.lifecycleListenersByType.get(queued.event.type)

        for (const listener of [
          ...(listeners ?? []),
          ...this.anyLifecycleListeners
        ]) {
          try {
            listener(queued.event)
          } catch (error) {
            this.reportLifecycleObserverError(error, queued.event)
          }

          if (this.destroyLifecycleFinished && !queued.deliverAfterDestroy) {
            break
          }
        }

        if (queued.event.type === 'engine:destroyed') {
          this.lifecycleListenersByType.clear()
          this.anyLifecycleListeners.clear()
          this.lifecycleEventQueue.length = 0
          break
        }
      }
    } finally {
      this.dispatchingLifecycle = false
    }
  }

  private reportLifecycleObserverError(
    error: unknown,
    event: GraphEngineLifecycleEvent
  ): void {
    if (this.lifecycleObserverErrorHandler !== undefined) {
      try {
        this.lifecycleObserverErrorHandler(error, event)
        return
      } catch (observerErrorHandlerError) {
        reportUnhandledLifecycleObserverError(observerErrorHandlerError)
        return
      }
    }

    reportUnhandledLifecycleObserverError(error)
  }

  private finishPendingDestroyLifecycle(): void {
    if (!this.destroyLifecyclePending || this.publishingLayoutRun !== null) {
      return
    }

    this.destroyLifecyclePending = false
    this.finishDestroyLifecycle()
  }

  private finishDestroyLifecycle(): void {
    this.destroyLifecycleFinished = true
    this.emitLifecycle({
      type: 'engine:destroyed',
      snapshotVersion: this.snapshot().version
    })
  }

  private observeContainer(container: HTMLElement): void {
    this.disconnectResizeObserver()

    const observer = this.resizeObserverFactory?.((size) => {
      if (this.destroyed || !this.mounted) {
        return
      }

      this.resize(size)
    })

    if (observer === null || observer === undefined) {
      return
    }

    observer.observe(container)
    this.resizeObserver = observer
  }

  private disconnectResizeObserver(): void {
    const observer = this.resizeObserver
    this.resizeObserver = null
    observer?.disconnect()
  }

  private createRenderSnapshot(): RenderSnapshot<NodeData, EdgeData> {
    const snapshot = this.snapshot()
    const nodePositions = new Map<string, WorldPoint>()
    const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
      const position = node.position ?? { x: 0, y: 0 }
      const style = resolveNodeStyle({
        id: node.id,
        theme: this.theme,
        attributes: node.attributes,
        interaction: this.interaction,
        interactionStyles: this.interactionStyles
      })

      nodePositions.set(node.key, position)

      return {
        id: node.id,
        key: node.key,
        position,
        radius: style.radius,
        size: {
          width: style.radius * 2,
          height: style.radius * 2
        },
        label: node.label,
        data: node.data,
        attributes: node.attributes,
        needsLayout: node.needsLayout,
        style
      }
    })
    const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => {
      const style = resolveEdgeStyle({
        id: edge.id,
        theme: this.theme,
        attributes: edge.attributes,
        interaction: this.interaction,
        interactionStyles: this.interactionStyles
      })

      return {
        id: edge.id,
        key: edge.key,
        sourceId: edge.source,
        targetId: edge.target,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        sourcePoint: nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
        targetPoint: nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 },
        label: edge.label,
        data: edge.data,
        attributes: edge.attributes,
        directed: edge.directed,
        style
      }
    })

    return {
      viewport: this.viewport,
      nodes,
      edges,
      labels: createRenderLabels(
        nodes,
        edges,
        this.theme,
        this.interaction,
        this.interactionStyles
      ),
      theme: this.theme,
      interaction: this.interaction,
      version: snapshot.version
    }
  }
}

function fitViewportAfterLayout(
  viewport: ViewportState,
  result: LayoutResult,
  options: GraphEngineLayoutOptions
): ViewportState {
  if (result.positions.length === 0) {
    return viewport
  }
  if (options.fitToView === undefined || options.fitToView === false) {
    return viewport
  }

  const fitOptions = options.fitToView === true ? undefined : options.fitToView

  return fitBounds(viewport, result.bounds, fitOptions)
}

function normalizeLayoutOutputRequest(
  output: LayoutOutputRequest | undefined
): Readonly<Required<LayoutOutputRequest>> {
  const edgeRoutes = output?.edgeRoutes ?? 'ignore'
  const labelPlacements = output?.labelPlacements ?? 'ignore'
  for (const [name, value] of [
    ['edge routes', edgeRoutes],
    ['label placements', labelPlacements]
  ] as const) {
    if (!['ignore', 'if-supported', 'required'].includes(value)) {
      throw new TypeError(
        `Layout output request for ${name} must be "ignore", "if-supported", or "required".`
      )
    }
  }
  return Object.freeze({ edgeRoutes, labelPlacements })
}

function validateArtifactRequestSupport(
  layoutName: string,
  capabilities: LayoutCapabilities | undefined,
  output: Readonly<Required<LayoutOutputRequest>>
): void {
  if (output.edgeRoutes === 'required') {
    if (capabilities?.edgeRoutes !== true) {
      throw new Error(
        `Layout ${JSON.stringify(layoutName)} does not support required edge routes.`
      )
    }
    throw new Error(
      'Layout edge-route application is not implemented; use "ignore" or "if-supported" until GAP-L02.'
    )
  }
  if (output.labelPlacements === 'required') {
    if (capabilities?.labelPlacements !== true) {
      throw new Error(
        `Layout ${JSON.stringify(layoutName)} does not support required label placements.`
      )
    }
    throw new Error(
      'Layout label-placement application is not implemented; use "ignore" or "if-supported" until GAP-L03.'
    )
  }
}

function validateUnsupportedLayoutArtifacts(result: LayoutResult): void {
  if (result.edgeRoutes !== undefined) {
    throw new Error(
      'Layout edge-route application is not implemented; the result was not applied.'
    )
  }
  if (result.labelPlacements !== undefined) {
    throw new Error(
      'Layout label-placement application is not implemented; the result was not applied.'
    )
  }
}

function validateResultProvenance(
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot | null
): void {
  if (result.provenance === undefined) return
  if (
    geometry === null ||
    !layoutProvenanceEquals(result.provenance, geometry.provenance)
  ) {
    throw new Error('Layout result geometry provenance is not current.')
  }
}

function validateGeometryAwareBounds<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphSnapshot<NodeData, EdgeData>
): void {
  if (result.provenance === undefined || result.bounds !== null) return
  const positionedKeys = new Set(result.positions.map((item) => item.key))
  const leavesPositionedNode = snapshot.nodes.some(
    (node) => positionedKeys.has(node.key) || node.position !== null
  )
  if (leavesPositionedNode) {
    throw new Error(
      'A geometry-aware layout result cannot use null bounds while active nodes remain positioned.'
    )
  }
}

const defaultRenderScheduler: GraphEngineRenderScheduler = {
  schedule(callback) {
    if (typeof globalThis.requestAnimationFrame === 'function') {
      return globalThis.requestAnimationFrame(callback)
    }

    return setTimeout(callback, 0)
  },
  cancel(handle) {
    if (
      typeof handle === 'number' &&
      typeof globalThis.cancelAnimationFrame === 'function'
    ) {
      globalThis.cancelAnimationFrame(handle)
      return
    }

    clearTimeout(handle)
  }
}

function createDefaultResizeObserver(
  callback: (size: ViewportSize) => void
): GraphEngineResizeObserver | null {
  if (typeof globalThis.ResizeObserver !== 'function') {
    return null
  }

  return new globalThis.ResizeObserver((entries) => {
    const entry = entries[0]

    if (entry === undefined || !isUsableViewportSize(entry.contentRect)) {
      return
    }

    callback({
      width: entry.contentRect.width,
      height: entry.contentRect.height
    })
  })
}

function readContainerSize(
  container: HTMLElement,
  fallback: ViewportSize
): ViewportSize {
  const clientSize = {
    width: container.clientWidth,
    height: container.clientHeight
  }

  if (isUsableViewportSize(clientSize)) {
    return clientSize
  }

  const bounds = container.getBoundingClientRect?.()

  if (bounds !== undefined && isUsableViewportSize(bounds)) {
    return {
      width: bounds.width,
      height: bounds.height
    }
  }

  return {
    width: fallback.width,
    height: fallback.height
  }
}

function isUsableViewportSize(size: ViewportSize): boolean {
  return (
    Number.isFinite(size.width) &&
    Number.isFinite(size.height) &&
    size.width > 0 &&
    size.height > 0
  )
}

function hasViewportSizeChanged(
  previousViewport: ViewportState,
  nextViewport: ViewportState
): boolean {
  return (
    previousViewport.width !== nextViewport.width ||
    previousViewport.height !== nextViewport.height
  )
}

function validateLayoutResultForStore<NodeData, EdgeData>(
  result: LayoutResult,
  store: GraphStore<NodeData, EdgeData>
): void {
  if (typeof result !== 'object' || result === null) {
    throw new TypeError('Layout result must be an object.')
  }
  if (!Array.isArray(result.positions)) {
    throw new TypeError('Layout result positions must be an array.')
  }
  validateLayoutBounds(result.bounds)
  const seenKeys = new Set<InternalGraphId>()

  for (const nodePosition of result.positions) {
    validateLayoutNodePosition(nodePosition.position, nodePosition.id)

    if (seenKeys.has(nodePosition.key)) {
      throw new Error(
        `Layout result contains duplicate node key ${JSON.stringify(nodePosition.key)}.`
      )
    }

    seenKeys.add(nodePosition.key)

    const node = store.getNode(nodePosition.id)

    if (!node || node.key !== nodePosition.key) {
      throw new Error(
        `Layout result references unknown node ${JSON.stringify(nodePosition.id)}.`
      )
    }
  }
}

function validateLayoutBounds(bounds: LayoutResult['bounds']): void {
  if (bounds === null) return
  if (typeof bounds !== 'object') {
    throw new TypeError('Layout result bounds must be an object or null.')
  }
  for (const field of [
    'minX',
    'minY',
    'maxX',
    'maxY',
    'width',
    'height'
  ] as const) {
    if (!Number.isFinite(bounds[field])) {
      throw new Error(`Layout result bounds ${field} must be finite.`)
    }
  }
  if (
    bounds.maxX < bounds.minX ||
    bounds.maxY < bounds.minY ||
    bounds.width < 0 ||
    bounds.height < 0 ||
    bounds.width !== bounds.maxX - bounds.minX ||
    bounds.height !== bounds.maxY - bounds.minY
  ) {
    throw new Error('Layout result bounds are inconsistent.')
  }
}

function validateLayoutNodePosition(position: Point, nodeId: GraphId): void {
  if (
    typeof position !== 'object' ||
    position === null ||
    typeof position.x !== 'number' ||
    !Number.isFinite(position.x) ||
    typeof position.y !== 'number' ||
    !Number.isFinite(position.y)
  ) {
    throw new Error(
      `Layout result position for node ${JSON.stringify(nodeId)} must contain finite x and y numbers.`
    )
  }
}

export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
}

function reportUnhandledLifecycleObserverError(error: unknown): void {
  const reporter = (
    globalThis as typeof globalThis & {
      reportError?: (reportedError: unknown) => void
    }
  ).reportError

  if (typeof reporter === 'function') {
    reporter.call(globalThis, error)
    return
  }

  queueMicrotask(() => {
    throw error
  })
}

function throwDestroyErrors(errors: readonly unknown[]): void {
  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, 'GraphEngine destroy failed.')
  }
}

function createRenderLabels<NodeData, EdgeData>(
  nodes: readonly RenderNode<NodeData>[],
  edges: readonly RenderEdge<EdgeData>[],
  theme: ResolvedTheme,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet
): readonly RenderLabel[] {
  const labels: RenderLabel[] = []

  for (const node of nodes) {
    if (node.label === undefined || !node.style.visible) {
      continue
    }

    const style = resolveLabelStyle({
      ownerType: 'node',
      ownerId: node.id,
      theme,
      attributes: node.attributes,
      interaction,
      interactionStyles
    })

    if (!style.visible) {
      continue
    }

    labels.push({
      id: `node:${node.key}:label`,
      ownerType: 'node',
      ownerId: node.id,
      ownerKey: node.key,
      text: node.label,
      position: node.position,
      style
    })
  }

  for (const edge of edges) {
    if (edge.label === undefined || !edge.style.visible) {
      continue
    }

    const style = resolveLabelStyle({
      ownerType: 'edge',
      ownerId: edge.id,
      theme,
      attributes: edge.attributes,
      interaction,
      interactionStyles
    })

    if (!style.visible) {
      continue
    }

    labels.push({
      id: `edge:${edge.key}:label`,
      ownerType: 'edge',
      ownerId: edge.id,
      ownerKey: edge.key,
      text: edge.label,
      position: {
        x: (edge.sourcePoint.x + edge.targetPoint.x) / 2,
        y: (edge.sourcePoint.y + edge.targetPoint.y) / 2
      },
      style
    })
  }

  return labels
}
