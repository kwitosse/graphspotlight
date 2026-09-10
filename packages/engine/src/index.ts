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
  type GraphLayout,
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
}

export interface GraphEngineLayoutApplication {
  readonly result: LayoutResult
  readonly appliedNodeCount: number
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
  private readonly theme: ResolvedTheme
  private readonly interactionStyles: ResolvedInteractionStyleSet
  private viewport: ViewportState
  private interaction: InteractionRenderState
  private readonly cleanups = new Set<Unsubscribe>()
  private pendingRender: GraphEngineRenderHandle | null = null
  private resizeObserver: GraphEngineResizeObserver | null = null
  private renderSuppressionDepth = 0
  private layoutRunSequence = 0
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
    this.resizeObserverFactory =
      options.resizeObserverFactory === undefined
        ? createDefaultResizeObserver
        : options.resizeObserverFactory

    if (options.store && options.graph) {
      this.store.loadGraph(options.graph)
    }

    this.trackCleanup(
      this.store.on('graph:changed', () => {
        if (this.destroyed || this.renderSuppressionDepth > 0) {
          return
        }

        this.scheduleRenderIfMounted()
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
    this.resize(readContainerSize(container, this.viewport))
    this.observeContainer(container)
    this.invalidateRender()
  }

  unmount(): void {
    if (!this.mounted) {
      return
    }

    this.cancelPendingRender()
    this.disconnectResizeObserver()
    this.renderer?.unmount()
    this.mounted = false
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    for (const cleanup of [...this.cleanups]) {
      cleanup()
    }
    this.cleanups.clear()

    this.unmount()
    this.cancelPendingRender()
    this.disconnectResizeObserver()
    this.renderer?.destroy?.()
    this.destroyed = true
  }

  loadGraph(graph: RawGraph<NodeData, EdgeData>): GraphMutationResult {
    this.assertActive()

    return this.store.loadGraph(graph)
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return this.store.snapshot()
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

    this.scheduleRenderIfMounted()

    return this.viewport
  }

  setInteractionState(
    interaction: InteractionRenderStateInput
  ): InteractionRenderState {
    this.assertActive()

    this.interaction = mergeInteractionRenderState(interaction)
    this.scheduleRenderIfMounted()

    return this.interaction
  }

  resize(size: ViewportSize): ViewportState {
    this.assertActive()

    this.viewport = updateViewport(this.viewport, size)
    this.renderer?.resize({
      width: this.viewport.width,
      height: this.viewport.height
    })
    this.scheduleRenderIfMounted()

    return this.viewport
  }

  invalidateRender(): void {
    this.assertActive()
    this.scheduleRenderIfMounted()
  }

  render(): void {
    this.assertActive()

    this.cancelPendingRender()
    this.renderNow()
  }

  private renderNow(): void {
    this.renderer?.render(this.createRenderSnapshot())
  }

  applyLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutOptions = {}
  ): GraphEngineLayoutApplication {
    this.assertActive()
    validateLayoutResultForStore(result, this.store)
    const nextViewport = fitViewportAfterLayout(this.viewport, result, options)

    this.renderSuppressionDepth += 1
    try {
      this.store.updateNodePositions(result.positions)
      this.viewport = nextViewport
    } finally {
      this.renderSuppressionDepth -= 1
    }

    this.scheduleRenderIfMounted()

    return Object.freeze({
      result,
      appliedNodeCount: result.positions.length,
      bounds: result.bounds,
      viewport: this.viewport
    })
  }

  async runLayout(
    options: GraphEngineLayoutOptions = {}
  ): Promise<GraphEngineLayoutRun | null> {
    this.assertActive()

    if (!this.layout) {
      return null
    }

    const runId = (this.layoutRunSequence += 1)
    const snapshot = this.snapshot()
    const snapshotVersion = snapshot.version
    const result = await this.layout.run(snapshot)

    this.assertActive()

    if (runId !== this.layoutRunSequence) {
      throw new Error('Layout run was superseded by a newer layout run.')
    }

    if (this.snapshot().version !== snapshotVersion) {
      throw new Error('Layout run was superseded by a graph change.')
    }

    const application = this.applyLayoutResult(result, options)

    return Object.freeze({
      ...application,
      layoutName: this.layout.name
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

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('GraphEngine has been destroyed.')
    }
  }

  private scheduleRenderIfMounted(): void {
    if (
      this.destroyed ||
      !this.mounted ||
      this.renderer === undefined ||
      this.renderSuppressionDepth > 0 ||
      this.pendingRender !== null
    ) {
      return
    }

    this.pendingRender = this.renderScheduler.schedule(() => {
      this.pendingRender = null

      if (this.destroyed || !this.mounted) {
        return
      }

      this.renderNow()
    })
  }

  private cancelPendingRender(): void {
    if (this.pendingRender === null) {
      return
    }

    this.renderScheduler.cancel(this.pendingRender)
    this.pendingRender = null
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
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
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
  if (options.fitToView === undefined || options.fitToView === false) {
    return viewport
  }

  const fitOptions = options.fitToView === true ? undefined : options.fitToView

  return fitBounds(viewport, result.bounds, fitOptions)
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
