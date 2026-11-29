import {
  type GraphEngineOptions,
  type GraphEngineFitOptions,
  type GraphEngineLayoutOptions,
  type GraphEngineLayoutAnimationOptions,
  type GraphEngineLayoutApplication,
  type GraphEngineLayoutRun,
  GraphLayoutOwnershipError,
  type GraphEngineLayout,
  type GraphEngineScopedLayoutOptions,
  type GraphEngineLayoutHandle,
  type GraphEngineRenderHandle,
  type GraphEngineRenderScheduler
} from './engine-options.js'
import {
  type GraphEventTarget,
  type GraphStore,
  createGraphStore,
  type RawGraph,
  type GraphMutationResult,
  type GraphSnapshot,
  type NodePositionUpdate,
  type GraphId,
  type Point,
  type Unsubscribe,
  type GraphEvent,
  type InternalGraphId
} from '@graphspotlight/core'
import {
  normalizeDisplayDetailOptions,
  createViewportConstraints,
  createViewport,
  resolveRenderTheme,
  mergeInteractionRenderState,
  resolveInteractionStyles,
  type ScreenPoint,
  type ViewportState,
  type InteractionRenderState,
  type DisplayDetailOptions,
  type ViewportPartial,
  setViewport as updateViewport,
  type ViewportConstraints,
  constrainViewportToBounds,
  type WorldRectangle,
  type FitBoundsOptions,
  fitWorldRectangle,
  fitBounds,
  type SceneExtentItem,
  fitSceneExtents,
  type InteractionRenderStateInput,
  type ViewportSize,
  type GraphRegionLimits,
  type GraphRegionCaptureStart,
  resolveGraphRegionLimits,
  type GraphRegionNode,
  type GraphRegionEdge,
  worldToScreen,
  type GraphNodeDragGroupOptions,
  type GraphNodeDragGroupStart,
  type GraphRendererFrameCapability,
  type GraphRenderFrame,
  type RenderSnapshot,
  resolveNodeStyle,
  resolveEdgeStyle,
  DEFAULT_INTERACTION_RENDER_STATE,
  resolveDisplayDetail,
  freezeRenderSnapshot,
  type WorldPoint,
  type RenderNode,
  type RenderEdge,
  type ResolvedInteractionStyleSet,
  type PickResult,
  type RenderLabel,
  type ResolvedTheme,
  resolveLabelStyle
} from '@graphspotlight/renderer'
import {
  normalizeAdditionalLabels,
  type AdditionalLabel,
  type AdditionalLabelReportEntry,
  additionalLabelReport
} from './additional-labels.js'
import {
  normalizeStyleRules,
  GraphStyleEvaluationError,
  type ResolvedGraphStyleRules,
  type GraphStyleRules,
  EMPTY_EVALUATED_STYLES,
  equalStyleGeometry,
  type EvaluatedStyles,
  evaluateStyleRules
} from './style-rules.js'
import {
  createDefaultResizeObserver,
  trackCleanup,
  mount,
  unmount,
  destroy,
  assertActive,
  hasViewportSizeChanged,
  emitLifecycle,
  finishPendingDestroyLifecycle,
  onLifecycle,
  onAnyLifecycle,
  reportLifecycleObserverError
} from './engine-lifecycle.js'
import {
  GraphViewRuntime,
  type GraphViewSnapshot,
  type GraphViewState,
  type GraphViewFilter,
  type GraphViewRefreshResult,
  type GraphViewPickResult,
  type GraphViewRefreshReason,
  type GraphViewIdentity,
  type ViewNodeProvenance,
  type ViewEdgeProvenance
} from './view.js'
import {
  type GraphDiagnosticsReadOptions,
  type GraphEngineDiagnostics,
  type GraphRendererDiagnostics,
  readRendererDiagnostics
} from './diagnostics.js'
import { graphExtensionCounts } from './extensions.js'
import type { GraphViewGrouping } from './grouped-view.js'
import type { GraphViewProjection } from './projection.js'
import type { GraphViewEdgeAggregation } from './edge-aggregation.js'
import type {
  GraphNodeMeasurement,
  GraphNodeMeasurementOptions,
  GraphNodeMeasurementClearOptions
} from './node-measurements.js'
import {
  type CreateLayoutGeometryOptions,
  createBaseLayoutGeometry,
  validateGeometryForSnapshot,
  rebaseLayoutGeometry,
  hasCompleteNodeGeometry,
  layoutProvenanceEquals
} from './layout-geometry.js'
import {
  type LayoutGeometrySnapshot,
  freezeLayoutGeometrySnapshot,
  type LayoutResult,
  type SimulationSource,
  type LayoutNodePosition,
  type LayoutRunContext,
  type LayoutOutputRequest,
  type LayoutCapabilities
} from '@graphspotlight/layouts'
import {
  type LocalArtifactRepairOptions,
  LocalArtifactRepair
} from './local-artifact-repair.js'
import {
  type GraphLayoutArtifacts,
  validateLayoutArtifacts,
  applyArtifactUpdates,
  EMPTY_LAYOUT_ARTIFACTS
} from './layout-artifacts.js'
import {
  type GraphEdgeAnchorResolver,
  resolveEdgeAnchors
} from './edge-anchors.js'
import {
  type GraphAnimationHandle,
  type GraphAnimationOptions,
  createAnimationController
} from './animation.js'
import {
  type GraphSimulationOptions,
  type GraphSimulationHandle,
  type SimulationController,
  createSimulationController,
  type GraphSimulationProgress,
  type GraphSimulationResult
} from './simulation.js'
import { createRegionContext } from './region-context.js'
import { dragGroupLimits, createNodeDragGroup } from './node-drag-group.js'
import {
  type GraphLayoutPreviewHandle,
  createLayoutPreviewGate,
  type LayoutPreviewGate
} from './layout-preview.js'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleListener,
  GraphEngineRenderReason,
  GraphEngineRenderMode
} from './lifecycle.js'
import { projectGroupedInteraction } from './semantic-interaction.js'
import { EngineState } from './engine-state.js'

export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
}

interface ScopedLayoutRequest {
  readonly runId: number
  cancelled: boolean
  run?: ActiveLayoutRun
  preview?: LayoutPreviewGate
}

export interface PendingRender {
  handle: GraphEngineRenderHandle | null
  assigned: boolean
  readonly allowFrame: boolean
  readonly reasons: Set<GraphEngineRenderReason>
}

export interface ActiveLayoutRun {
  readonly positionOwner: number
  applyingResult?: LayoutResult
  commitEntered?: boolean
  readonly runId: number
  readonly layoutName: string
  readonly snapshotVersion: number
  readonly view?: GraphViewIdentity
  readonly geometryGeneration: number
  readonly cancellation: Promise<never>
  readonly rejectCancellation: (error: Error) => void
  terminal: boolean
  preview?: LayoutPreviewGate
  abortController?: AbortController
}

/** Region coordinates belong to one exact CSS viewport. */
function sameRegionViewport(a: ViewportState, b: ViewportState): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.zoom === b.zoom &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y
  )
}

function regionInteractionChanged(
  a: InteractionRenderState,
  b: InteractionRenderState,
  styles: ResolvedInteractionStyleSet
): boolean {
  const ids = (left: readonly GraphId[], right: readonly GraphId[]) =>
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  if (
    !ids(a.selectedNodeIds, b.selectedNodeIds) ||
    !ids(a.selectedEdgeIds, b.selectedEdgeIds) ||
    a.draggingNodeId !== b.draggingNodeId
  )
    return true
  const affects = (
    style: ResolvedInteractionStyleSet[keyof ResolvedInteractionStyleSet]
  ) =>
    style.node?.visible !== undefined ||
    style.node?.opacity !== undefined ||
    style.edge?.visible !== undefined ||
    style.edge?.opacity !== undefined
  return (
    ((a.hoveredNodeId !== b.hoveredNodeId ||
      a.hoveredEdgeId !== b.hoveredEdgeId) &&
      affects(styles.hover)) ||
    ((a.focusedNodeId !== b.focusedNodeId ||
      a.focusedEdgeId !== b.focusedEdgeId) &&
      affects(styles.focus)) ||
    ((!ids(a.highlightedNodeIds, b.highlightedNodeIds) ||
      !ids(a.highlightedEdgeIds, b.highlightedEdgeIds)) &&
      (affects(styles.highlight) || affects(styles.dimmed)))
  )
}

function simulationGeometryToken(snapshot: RenderSnapshot): string {
  return JSON.stringify([
    snapshot.nodes.map((node) => [
      node.key,
      node.radius,
      node.size.width,
      node.size.height,
      node.style.shape,
      node.style.visible
    ]),
    snapshot.labels.map((label) => [
      label.id,
      label.style.fontFamily,
      label.style.fontSize,
      label.style.fontWeight,
      label.style.maxWidth,
      label.style.maxLines,
      label.style.lineHeight,
      label.style.ellipsis,
      label.style.direction,
      label.style.backgroundPadding,
      label.style.visible
    ])
  ])
}

export interface RenderSnapshotCache<NodeData, EdgeData> {
  readonly view: GraphViewSnapshot<NodeData, EdgeData>
  readonly viewport: ViewportState
  readonly interaction: InteractionRenderState
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
}

function projectInteraction<NodeData, EdgeData>(
  interaction: InteractionRenderState,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): InteractionRenderState {
  if (snapshot.view === undefined) {
    return interaction
  }
  if (
    snapshot.provenance.nodes.some((provenance) => provenance.kind === 'group')
  )
    return projectGroupedInteraction(interaction, snapshot)
  const nodeIds = new Set(snapshot.nodes.map((node) => node.id))
  const edgeIds = new Set(snapshot.edges.map((edge) => edge.id))
  return Object.freeze({
    hoveredNodeId:
      interaction.hoveredNodeId !== null &&
      nodeIds.has(interaction.hoveredNodeId)
        ? interaction.hoveredNodeId
        : null,
    hoveredEdgeId:
      interaction.hoveredEdgeId !== null &&
      edgeIds.has(interaction.hoveredEdgeId)
        ? interaction.hoveredEdgeId
        : null,
    selectedNodeIds: Object.freeze(
      interaction.selectedNodeIds.filter((id) => nodeIds.has(id))
    ),
    selectedEdgeIds: Object.freeze(
      interaction.selectedEdgeIds.filter((id) => edgeIds.has(id))
    ),
    focusedNodeId:
      interaction.focusedNodeId !== null &&
      nodeIds.has(interaction.focusedNodeId)
        ? interaction.focusedNodeId
        : null,
    focusedEdgeId:
      interaction.focusedEdgeId !== null &&
      edgeIds.has(interaction.focusedEdgeId)
        ? interaction.focusedEdgeId
        : null,
    highlightedNodeIds: Object.freeze(
      interaction.highlightedNodeIds.filter((id) => nodeIds.has(id))
    ),
    highlightedEdgeIds: Object.freeze(
      interaction.highlightedEdgeIds.filter((id) => edgeIds.has(id))
    ),
    draggingNodeId:
      interaction.draggingNodeId !== null &&
      nodeIds.has(interaction.draggingNodeId)
        ? interaction.draggingNodeId
        : null
  })
}

function addPickProvenance<NodeData, EdgeData>(
  picked: PickResult<NodeData, EdgeData> | null,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): GraphViewPickResult<NodeData, EdgeData> | null {
  if (picked?.type === 'node') {
    const provenance = snapshot.provenance.nodes.find(
      (item) => item.visibleKey === picked.node.key
    )
    if (provenance === undefined) return null
    return Object.freeze({ ...picked, provenance })
  }
  if (picked?.type === 'edge') {
    const provenance = snapshot.provenance.edges.find(
      (item) => item.visibleKey === picked.edge.key
    )
    if (provenance === undefined) return null
    return Object.freeze({ ...picked, provenance })
  }
  return picked
}

function sameViewIdentity(
  first: GraphViewIdentity | undefined,
  second: GraphViewIdentity | undefined
): boolean {
  return (
    first === second ||
    (first !== undefined &&
      second !== undefined &&
      first.id === second.id &&
      first.version === second.version)
  )
}

function currentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>
): GraphViewIdentity | undefined {
  return state.status === 'current'
    ? state.snapshot.view
    : state.lastCommittedSnapshot.view
}

function isCurrentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>,
  expected: GraphViewIdentity | undefined
): boolean {
  return (
    state.status === 'current' &&
    sameViewIdentity(state.snapshot.view, expected)
  )
}

function validateFitOptions(options: GraphEngineFitOptions): void {
  if (
    options.extent !== undefined &&
    options.extent !== 'positions' &&
    options.extent !== 'rendered'
  )
    throw new TypeError('Fit extent must be "positions" or "rendered".')
}

/** Conservative screen-pixel block of a node label hung below its node. */
function estimateNodeLabelBlock(
  label: RenderLabel,
  nodeStrokeWidth: number
): {
  width: number
  height: number
} {
  const style = label.style
  const lineHeight = style.lineHeight ?? style.fontSize * 1.25
  // Engine has no text metrics; 0.6em per character covers common UI fonts.
  const natural = Array.from(label.text).length * style.fontSize * 0.6
  const lines =
    style.maxWidth !== undefined && natural > style.maxWidth
      ? Math.min(
          Math.ceil(natural / style.maxWidth),
          style.maxLines ?? Infinity
        )
      : 1
  const width = Math.min(natural, style.maxWidth ?? natural)
  const background = (style.backgroundPadding ?? 0) * 2
  const offsetY = Math.max(0, label.screenOffset?.y ?? 0)
  // Gap below the body covers the Canvas label anchor before and after VIS-04
  // (#354): half the node outline plus max(5, 0.4em), which is never smaller
  // than the earlier max(4, 0.25em). The halo uses VIS-04's default width,
  // max(3, fontSize / 3). A larger renderer `nodeGap` is not visible here.
  const gap =
    Math.max(0, nodeStrokeWidth) / 2 + Math.max(5, style.fontSize * 0.4)
  const halo = Math.max(3, style.fontSize / 3)
  return {
    width: width + background + halo + 2 * Math.abs(label.screenOffset?.x ?? 0),
    height: gap + lines * lineHeight + background + halo + offsetY
  }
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
  }
  if (output.labelPlacements === 'required') {
    if (capabilities?.labelPlacements !== true) {
      throw new Error(
        `Layout ${JSON.stringify(layoutName)} does not support required label placements.`
      )
    }
  }
}

function validateRequestedArtifactUpdates(
  result: LayoutResult,
  capabilities: LayoutCapabilities | undefined,
  output: Readonly<Required<LayoutOutputRequest>>
): void {
  for (const field of ['edgeRoutes', 'labelPlacements'] as const) {
    const supported =
      capabilities?.[field] === true && output[field] !== 'ignore'
    if (result[field] !== undefined && !supported) {
      throw new Error(`Layout returned ignored or unsupported ${field}.`)
    }
    if (supported && result[field] === undefined) {
      throw new Error(`Layout omitted requested ${field}.`)
    }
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

function validateLayoutResultForView<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): void {
  if (typeof result !== 'object' || result === null) {
    throw new TypeError('Layout result must be an object.')
  }
  if (!Array.isArray(result.positions)) {
    throw new TypeError('Layout result positions must be an array.')
  }
  validateLayoutBounds(result.bounds)
  const seenKeys = new Set<InternalGraphId>()
  const nodesByKey = new Map(snapshot.nodes.map((node) => [node.key, node]))

  for (const nodePosition of result.positions) {
    validateLayoutNodePosition(nodePosition.position, nodePosition.id)

    if (seenKeys.has(nodePosition.key)) {
      throw new Error(
        `Layout result contains duplicate node key ${JSON.stringify(nodePosition.key)}.`
      )
    }

    seenKeys.add(nodePosition.key)

    const node = nodesByKey.get(nodePosition.key)

    if (!node || node.key !== nodePosition.key || node.id !== nodePosition.id) {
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

function createRenderLabels<NodeData, EdgeData>(
  nodes: readonly RenderNode<NodeData>[],
  edges: readonly RenderEdge<EdgeData>[],
  theme: ResolvedTheme,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet,
  styles: EvaluatedStyles,
  additionalLabels: readonly AdditionalLabel[]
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
      baseStyle: styles.nodes.get(node.key)?.label,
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
      baseStyle: styles.edges.get(edge.key)?.label,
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

  if (additionalLabels.length > 0) {
    const nodeOwners = new Map(nodes.map((node) => [node.id, node]))
    const edgeOwners = new Map(edges.map((edge) => [edge.id, edge]))
    for (const label of additionalLabels) {
      const owner =
        label.ownerType === 'node'
          ? nodeOwners.get(label.ownerId)
          : edgeOwners.get(label.ownerId)
      if (!owner || !owner.style.visible) continue
      const base =
        label.ownerType === 'node'
          ? styles.nodes.get(owner.key)?.label
          : styles.edges.get(owner.key)?.label
      const style = resolveLabelStyle({
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        theme,
        baseStyle: base,
        style: label.style,
        attributes: owner.attributes,
        interaction,
        interactionStyles
      })
      if (!style.visible) continue
      const position =
        'position' in owner
          ? owner.position
          : {
              x: (owner.sourcePoint.x + owner.targetPoint.x) / 2,
              y: (owner.sourcePoint.y + owner.targetPoint.y) / 2
            }
      labels.push({
        id: label.id,
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        ownerKey: owner.key,
        text: label.text,
        position,
        style,
        ...(label.pathAnchor === undefined
          ? {
              screenOffset: label.screenOffset ?? Object.freeze({ x: 0, y: 0 })
            }
          : { pathAnchor: label.pathAnchor })
      })
    }
  }
  return labels
}

// View snapshots with unchanged topology share their provenance object, so
// position-only refreshes reuse the membership instead of rescanning it.
const syntheticMembershipCache = new WeakMap<
  GraphViewSnapshot['provenance'],
  ReadonlyMap<string, string>
>()

function collectSyntheticMembership(
  provenance: GraphViewSnapshot['provenance']
): ReadonlyMap<string, string> {
  const cached = syntheticMembershipCache.get(provenance)
  if (cached !== undefined) return cached
  const membership = new Map<string, string>()
  for (const entries of [provenance.nodes, provenance.edges]) {
    for (const entry of entries) {
      if (entry.kind !== 'source')
        membership.set(entry.visibleKey, syntheticMembership(entry))
    }
  }
  syntheticMembershipCache.set(provenance, membership)
  return membership
}

function syntheticMembership(
  provenance: ViewNodeProvenance | ViewEdgeProvenance
): string {
  // Metric refreshes change geometry/view identity, not the selected member set.
  return provenance.kind === 'aggregate' && provenance.aggregation !== undefined
    ? JSON.stringify({
        kind: provenance.kind,
        visibleKey: provenance.visibleKey,
        sourceNodeKeys: provenance.sourceNodeKeys,
        sourceEdgeKeys: provenance.sourceEdgeKeys
      })
    : JSON.stringify(provenance)
}

export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly state = new EngineState(this)

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.state.resizeRenderer = this.resizeRenderer.bind(this)
    this.state.scheduleRenderIfMounted = this.scheduleRenderIfMounted.bind(this)
    this.state.invalidateRegion = this.invalidateRegion.bind(this)
    this.state.cancelLayoutPreviews = this.cancelLayoutPreviews.bind(this)
    this.state.cancelPendingRender = this.cancelPendingRender.bind(this)
    this.state.cancelActiveLayoutRuns = this.cancelActiveLayoutRuns.bind(this)
    this.state.displayDetail = normalizeDisplayDetailOptions(
      options.displayDetail
    )
    this.store = options.store ?? createGraphStore(options.graph)
    this.state.renderer = options.renderer
    this.state.layout = options.layout
    this.state.viewportConstraints =
      options.viewportConstraints === undefined
        ? undefined
        : createViewportConstraints(options.viewportConstraints)
    this.state.viewport = this.constrainCamera(
      options.viewport ?? createViewport()
    )
    this.state.theme = resolveRenderTheme(options.theme)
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
    this.state.interactionStyles = resolveInteractionStyles(
      options.interactionStyles
    )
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

    this.state.viewRuntime = new GraphViewRuntime(this.store.snapshot(), {
      viewId: options.viewId,
      filters: options.viewFilters,
      grouping: options.viewGroups,
      projection: options.viewProjection,
      edgeAggregation: options.viewEdgeAggregation
    })
    this.state.syntheticInteractionMembership = collectSyntheticMembership(
      this.state.viewRuntime.snapshot().provenance
    )

    trackCleanup(
      this.state,
      this.store.on('graph:batch-applied', (event) => {
        if (event.reasons.includes('position:update'))
          this.state.positionOwnerSequence++
      })
    )
    trackCleanup(
      this.state,
      this.store.on('graph:changed', (event) => {
        if (this.state.destroyed) {
          return
        }
        if (
          event.reason === 'position:update' &&
          event.version !== this.state.expectedLayoutPositionVersion &&
          event.version !== this.state.expectedDragPositionVersion
        )
          this.state.positionOwnerSequence++
        const dragErrors: unknown[] = []
        try {
          this.invalidateRegion('source-changed')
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
            event.reason !== 'position:update' ||
            event.version !== this.state.simulationCommit?.expected
          )
            this.state.simulation?.cancel('source-changed')
          this.state.animation?.cancel()
          if (
            (event.reason === 'load' || event.reason === 'clear') &&
            this.state.nodeMeasurements.clear()
          )
            this.invalidateNodeMeasurementGeometry()

          this.invalidateActiveLayoutsForGraphChange()
          if (this.state.destroyed) {
            return
          }
          if (event.version !== this.state.expectedLayoutPositionVersion) {
            this.invalidateLayoutGeometry()
          }
          if (
            this.state.viewRuntime.noteSourceChangeDuringEvaluation(
              this.store.getVersion()
            )
          ) {
            return
          }

          const result = this.state.viewRuntime.refresh(this.store.snapshot())
          this.finishViewRefresh('source', result)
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

  loadGraph(graph: RawGraph<NodeData, EdgeData>): GraphMutationResult {
    assertActive(this.state)

    return this.store.loadGraph(graph)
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
    const requested = options.rendererReports ?? false
    if (typeof requested !== 'boolean')
      throw new TypeError('rendererReports must be boolean')
    const read = () => {
      const source = this.state.destroyed ? null : this.store.snapshot()
      const state = this.state.destroyed
        ? null
        : this.state.viewRuntime.getState()
      const view =
        state === null
          ? null
          : state.status === 'current'
            ? state.snapshot
            : state.lastCommittedSnapshot
      return {
        source:
          source === null
            ? null
            : Object.freeze({
                version: source.version,
                nodeCount: source.nodes.length,
                edgeCount: source.edges.length
              }),
        view:
          view === null || state === null
            ? null
            : Object.freeze({
                status: state.status,
                sourceVersion: view.sourceVersion,
                viewVersion: view.view?.version ?? null,
                nodeCount: view.nodes.length,
                edgeCount: view.edges.length
              }),
        runtime: Object.freeze({
          mounted: this.state.mounted,
          destroyed: this.state.destroyed,
          rendering: this.state.rendering,
          renderPending: this.state.pendingRender !== null,
          activeLayouts: this.state.activeLayoutRuns.size,
          animation: this.state.animation !== null,
          simulation: this.state.simulation?.getStatus() ?? null,
          motionOwners: this.state.motionOwners.size
        }),
        extensions: graphExtensionCounts(this)
      }
    }
    let state = read()
    let renderer: GraphRendererDiagnostics = Object.freeze({
      status: 'not-requested'
    })
    if (requested) {
      if (this.state.destroyed)
        renderer = Object.freeze({ status: 'destroyed' })
      else if (this.state.inspectingDiagnostics)
        renderer = Object.freeze({ status: 'reentrant' })
      else {
        this.state.inspectingDiagnostics = true
        try {
          const before = JSON.stringify(state)
          renderer = readRendererDiagnostics(
            this.state.renderer,
            () => !this.state.destroyed && before === JSON.stringify(read())
          )
          state = read()
          if (before !== JSON.stringify(state))
            renderer = Object.freeze({ status: 'superseded' })
        } finally {
          this.state.inspectingDiagnostics = false
        }
      }
    }
    return Object.freeze({ ...state, renderer })
  }

  setViewFilters(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    this.state.animation?.cancel()
    const previousView = currentViewIdentity(this.state.viewRuntime.getState())
    const result = this.state.viewRuntime.setFilters(
      this.store.snapshot(),
      filters
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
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
    assertActive(this.state)
    const previous = currentViewIdentity(this.state.viewRuntime.getState())
    const result = this.state.viewRuntime.setConfiguration(
      this.store.snapshot(),
      filters,
      grouping,
      projection,
      edgeAggregation
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previous, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setViewProjection(
    projection: GraphViewProjection | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    const previous = currentViewIdentity(this.state.viewRuntime.getState())
    const result = this.state.viewRuntime.setProjection(
      this.store.snapshot(),
      projection
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previous, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
      this.state.animation?.cancel()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setViewEdgeAggregation(
    aggregation: GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    const previous = currentViewIdentity(this.state.viewRuntime.getState()),
      result = this.state.viewRuntime.setEdgeAggregation(
        this.store.snapshot(),
        aggregation
      )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previous, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
      this.state.animation?.cancel()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setSyntheticNodePositions(
    updates: readonly NodePositionUpdate[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    const result = this.state.viewRuntime.setSyntheticPositions(
      this.store.snapshot(),
      updates
    )
    if (result.ok) {
      this.invalidateLayoutGeometry()
      this.state.renderSnapshotCache = null
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('source', result)
    return result
  }

  setViewGroups(
    grouping: GraphViewGrouping | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    this.state.animation?.cancel()
    const previous = this.state.viewRuntime.getState()
    const snapshot =
      previous.status === 'current'
        ? previous.snapshot
        : previous.lastCommittedSnapshot
    const result = this.state.viewRuntime.setGrouping(
      this.store.snapshot(),
      grouping
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(snapshot.view, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  updateViewFilter(
    id: string,
    replacement: GraphViewFilter<NodeData, EdgeData>
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    this.state.animation?.cancel()
    const previousView = currentViewIdentity(this.state.viewRuntime.getState())
    const result = this.state.viewRuntime.updateFilter(
      this.store.snapshot(),
      id,
      replacement
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setViewFilterEnabled(
    id: string,
    enabled: boolean
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    this.state.animation?.cancel()
    const previousView = currentViewIdentity(this.state.viewRuntime.getState())
    const result = this.state.viewRuntime.setFilterEnabled(
      this.store.snapshot(),
      id,
      enabled
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  refreshView(): GraphViewRefreshResult<NodeData, EdgeData> {
    assertActive(this.state)
    this.state.animation?.cancel()
    const previousView = currentViewIdentity(this.state.viewRuntime.getState())
    const result = this.state.viewRuntime.refresh(this.store.snapshot())
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('refresh', result)
    return result
  }

  pick(point: ScreenPoint): GraphViewPickResult<NodeData, EdgeData> | null {
    assertActive(this.state)
    if (
      this.state.renderer === undefined ||
      this.getViewState().status === 'stale'
    ) {
      return null
    }

    const snapshot = this.viewSnapshot()
    try {
      const picked = this.state.renderer.pick(
        point,
        this.createRenderSnapshot(snapshot)
      )
      return addPickProvenance(picked, snapshot)
    } catch (error) {
      if (
        error instanceof GraphStyleEvaluationError &&
        !this.state.evaluatingStyles
      )
        return null
      throw error
    }
  }

  getStyleRules(): ResolvedGraphStyleRules<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.styleRules
  }

  /** Preflight a complete ordered rule configuration before publishing it. */
  setStyleRules(rules: GraphStyleRules<NodeData, EdgeData>): void {
    assertActive(this.state)
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot replace or refresh rules reentrantly.'
      )
    const config = normalizeStyleRules(rules)
    const snapshot = this.viewSnapshot()
    const previous =
      this.state.styleEvaluation?.view === snapshot &&
      !(this.state.styleEvaluation.result instanceof GraphStyleEvaluationError)
        ? this.state.styleEvaluation.result
        : this.state.styleRules.nodes.length === 0 &&
            this.state.styleRules.edges.length === 0
          ? EMPTY_EVALUATED_STYLES
          : null
    const result = this.evaluateStyles(snapshot, config)
    const sameGeometry =
      previous !== null &&
      equalStyleGeometry(snapshot, this.state.theme, previous, result)
    this.state.styleRules = config
    this.state.styleEvaluation = { view: snapshot, rules: config, result }
    this.state.renderSnapshotCache = null
    if (!sameGeometry) {
      this.state.styleGeometryRevision += 1
      this.invalidateLayoutGeometry()
      this.invalidateActiveLayoutsForGeometryChange()
    }
    this.publishWithRegionInvalidation('styles-changed', () => {
      this.scheduleRenderIfMounted('manual')
      this.state.nodeDragGroup?.end('styles-changed')
    })
  }

  /** Reevaluate pure rules after application-owned captured state changes. */
  refreshStyles(): void {
    this.setStyleRules(this.state.styleRules)
  }

  /** Inspect immutable runtime body measurements without source graph writes. */
  getNodeMeasurements(): readonly GraphNodeMeasurement[] {
    return this.state.nodeMeasurements.snapshot()
  }

  updateNodeMeasurements(
    updates: readonly GraphNodeMeasurement[],
    options: GraphNodeMeasurementOptions = {}
  ): boolean {
    assertActive(this.state)
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style callbacks cannot mutate node measurements.'
      )
    const state = this.state.viewRuntime.getState()
    if (state.status === 'stale') return false
    if (
      options.expectedSourceVersion !== undefined &&
      options.expectedSourceVersion !== this.snapshot().version
    )
      return false
    if (
      options.expectedView !== undefined &&
      !sameViewIdentity(state.snapshot.view, options.expectedView ?? undefined)
    )
      return false
    const valid = (key: string, id: GraphId) =>
      this.store.getNode(id)?.id ??
      state.snapshot.nodes.find((node) => node.key === key)?.id
    const result = this.state.nodeMeasurements.update(updates, valid, options)
    if (result.changed) this.invalidateNodeMeasurementGeometry()
    return result.accepted
  }

  clearNodeMeasurements(
    ids?: readonly GraphId[],
    options: GraphNodeMeasurementClearOptions = {}
  ): number {
    if (this.state.destroyed) return 0
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style callbacks cannot clear node measurements.'
      )
    const count = this.state.nodeMeasurements.clear(ids, options)
    if (count) this.invalidateNodeMeasurementGeometry()
    return count
  }

  getAdditionalLabels(): readonly AdditionalLabel[] {
    assertActive(this.state)
    return this.state.additionalLabels
  }

  getAdditionalLabelReport(): readonly AdditionalLabelReportEntry[] {
    assertActive(this.state)
    return additionalLabelReport(
      this.state.additionalLabels,
      this.snapshot(),
      this.viewSnapshot()
    )
  }

  /** Atomic presentation replacement; source data/version remain unchanged. */
  setAdditionalLabels(labels: readonly AdditionalLabel[]): void {
    assertActive(this.state)
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot replace additional labels reentrantly.'
      )
    const config = normalizeAdditionalLabels(labels)
    this.state.additionalLabels = config
    this.state.styleGeometryRevision += 1
    this.state.renderSnapshotCache = null
    const generation = this.state.layoutGeometryGeneration
    this.invalidateLayoutGeometry()
    if (this.state.layoutGeometryGeneration === generation)
      this.state.layoutGeometryGeneration += 1
    this.invalidateActiveLayoutsForGeometryChange()
    this.scheduleRenderIfMounted('manual')
  }

  /** Build stable fill measurements, including runtime rectangle overrides. */
  createLayoutGeometry(
    options: CreateLayoutGeometryOptions = {}
  ): LayoutGeometrySnapshot {
    assertActive(this.state)
    const snapshot = this.viewSnapshot()
    const styles = this.getEvaluatedStyles(snapshot)
    const geometry = createBaseLayoutGeometry(
      snapshot.view === undefined ? this.snapshot() : snapshot,
      this.state.theme,
      {
        ...options,
        styleRevision:
          options.styleRevision ?? this.state.styleGeometryRevision,
        metricsRevision:
          options.metricsRevision === undefined
            ? this.state.nodeMeasurements.revision
            : this.state.nodeMeasurements.revision === 0
              ? options.metricsRevision
              : JSON.stringify([
                  options.metricsRevision,
                  this.state.nodeMeasurements.revision
                ])
      },
      snapshot.view,
      (key) => styles.nodes.get(key)?.node,
      (key) => this.state.nodeMeasurements.get(key)
    )
    if (!options.measureLabels) return geometry
    const generation = this.state.layoutGeometryGeneration
    const measured = freezeLayoutGeometrySnapshot({
      ...geometry,
      labels: this.createArtifactRepairSnapshot().labels.map((label) => ({
        id: String(label.id),
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        ownerKey: label.ownerKey,
        size: options.measureLabels!(label),
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      }))
    })
    const current = this.createLayoutGeometry({
      ...options,
      measureLabels: undefined
    })
    if (
      generation !== this.state.layoutGeometryGeneration ||
      JSON.stringify(current.provenance) !== JSON.stringify(geometry.provenance)
    )
      throw new Error('Label measurement was superseded reentrantly.')
    return measured
  }

  /** Explicit position-free repair, executed through the ordinary scoped layout path. */
  createLocalArtifactRepair(
    options: LocalArtifactRepairOptions = {}
  ): LocalArtifactRepair<NodeData, EdgeData> {
    assertActive(this.state)
    return new LocalArtifactRepair(
      () => this.createArtifactRepairSnapshot(),
      options
    )
  }

  /** Install caller-owned layout measurements for the current graph version. */
  setLayoutGeometry(geometry: LayoutGeometrySnapshot | null): void {
    assertActive(this.state)
    this.state.animation?.cancel()
    const viewSnapshot = this.viewSnapshot()
    const snapshot =
      viewSnapshot.view === undefined ? this.snapshot() : viewSnapshot
    const nextGeometry =
      geometry === null
        ? null
        : validateGeometryForSnapshot(
            geometry,
            snapshot,
            viewSnapshot.view,
            this.state.additionalLabels
          )
    if (nextGeometry !== null) {
      const nodes = new Map(nextGeometry.nodes.map((node) => [node.key, node]))
      for (const node of viewSnapshot.nodes) {
        const measurement = this.state.nodeMeasurements.get(node.key)
        const supplied = nodes.get(node.key)
        if (
          measurement &&
          (!supplied ||
            supplied.size.width !== measurement.width ||
            supplied.size.height !== measurement.height)
        )
          throw new Error(
            'Installed geometry must preserve measured node body dimensions.'
          )
      }
    }
    this.state.layoutGeometry = nextGeometry
    this.state.layoutGeometryGeneration += 1
    this.clearLayoutArtifacts()
    this.invalidateActiveLayoutsForGeometryChange()
    this.scheduleRenderIfMounted('layout')
  }

  getLayoutArtifacts(): GraphLayoutArtifacts {
    assertActive(this.state)
    return this.state.layoutArtifacts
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
    assertActive(this.state)
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style callbacks cannot acquire motion.'
      )
    if (typeof reason !== 'string' || reason.trim().length === 0)
      throw new TypeError('Motion reason must be a nonempty string.')
    const owner = {}
    const wasMoving = this.state.motionOwners.size > 0
    this.state.motionOwners.add(owner)
    try {
      if (!wasMoving) this.invalidateMotionDetail()
    } catch (error) {
      // The scheduler can throw before the caller receives its release handle.
      // Roll back only this acquisition: scheduler callbacks can acquire others.
      this.state.motionOwners.delete(owner)
      this.state.renderSnapshotCache = null
      throw error
    }
    return () => {
      if (!this.state.motionOwners.delete(owner) || this.state.destroyed) return
      if (this.state.motionOwners.size === 0) this.invalidateMotionDetail()
    }
  }

  private invalidateMotionDetail(): void {
    this.state.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  setDisplayDetail(options: DisplayDetailOptions): void {
    assertActive(this.state)
    const config = normalizeDisplayDetailOptions(options)
    this.state.displayDetail = config
    this.state.displayDecision = undefined
    this.state.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  setViewport(viewport: ViewportPartial): ViewportState {
    assertActive(this.state)
    this.state.viewportGeneration++
    this.state.animation?.cancel()

    const previousViewport = this.state.viewport
    this.state.viewport = this.constrainCamera(
      updateViewport(this.state.viewport, viewport)
    )
    // Return this publication, not a successor installed by external callbacks.
    const publishedViewport = this.state.viewport
    if (!sameRegionViewport(previousViewport, this.state.viewport))
      this.invalidateRegion('camera-changed')

    if (hasViewportSizeChanged(previousViewport, this.state.viewport)) {
      this.state.renderer?.resize({
        width: this.state.viewport.width,
        height: this.state.viewport.height
      })
    }

    this.scheduleRenderIfMounted('viewport')

    return publishedViewport
  }

  getViewportConstraints(): Readonly<ViewportConstraints> | undefined {
    assertActive(this.state)
    return this.state.viewportConstraints
  }

  setViewportConstraints(
    value: ViewportConstraints | undefined
  ): ViewportState {
    assertActive(this.state)
    const next =
      value === undefined ? undefined : createViewportConstraints(value)
    const viewport = next
      ? constrainViewportToBounds(this.state.viewport, next.panExtent)
      : this.state.viewport
    const owner = ++this.state.viewportGeneration
    this.state.animation?.cancel()
    assertActive(this.state)
    if (owner !== this.state.viewportGeneration)
      throw new Error('Viewport policy replacement was superseded reentrantly.')
    const previousViewport = this.state.viewport
    this.state.viewportConstraints = next
    this.state.viewport = viewport
    if (!sameRegionViewport(previousViewport, this.state.viewport))
      this.invalidateRegion('camera-changed')
    this.scheduleRenderIfMounted('viewport')
    return this.state.viewport
  }

  zoomToRectangle(
    rectangle: WorldRectangle,
    options: FitBoundsOptions = {}
  ): ViewportState {
    assertActive(this.state)
    return this.setViewport(
      fitWorldRectangle(this.state.viewport, rectangle, options)
    )
  }

  /** Frame the current scene; see {@link GraphEngineFitOptions}. */
  fitToView(options: GraphEngineFitOptions = {}): ViewportState {
    assertActive(this.state)
    validateFitOptions(options)
    return this.setViewport(
      this.fitViewport(this.state.viewport, null, options)
    )
  }

  private fitViewport(
    viewport: ViewportState,
    result: LayoutResult | null,
    options: GraphEngineFitOptions
  ): ViewportState {
    if (options.extent !== 'rendered')
      return fitBounds(
        viewport,
        result ? result.bounds : this.viewSnapshot().bounds,
        options
      )
    const positions = new Map(
      result?.positions.map((item) => [item.key, item.position])
    )
    const render = this.createRenderSnapshot()
    const labels = new Map(
      render.labels
        .filter(
          (label) =>
            label.ownerType === 'node' && label.layoutCenter === undefined
        )
        .map((label) => [label.ownerKey, label])
    )
    const items: SceneExtentItem[] = []
    for (const node of render.nodes) {
      if (!node.style.visible) continue
      const label = labels.get(node.key)
      items.push({
        center: positions.get(node.key) ?? node.position,
        halfWidth: node.size.width / 2,
        halfHeight: node.size.height / 2,
        ...(label
          ? {
              labelBelow: estimateNodeLabelBlock(label, node.style.strokeWidth)
            }
          : {})
      })
    }
    if (items.length === 0 && result !== null)
      return fitBounds(viewport, result.bounds, options)
    return fitSceneExtents(viewport, items, options)
  }

  private fitViewportAfterLayout(
    viewport: ViewportState,
    result: LayoutResult,
    options: GraphEngineLayoutOptions
  ): ViewportState {
    if (result.positions.length === 0) return viewport
    if (options.fitToView === undefined || options.fitToView === false)
      return viewport
    const fit = options.fitToView === true ? {} : options.fitToView
    validateFitOptions(fit)
    return this.fitViewport(viewport, result, fit)
  }

  private constrainCamera(viewport: ViewportState): ViewportState {
    return this.state.viewportConstraints
      ? constrainViewportToBounds(
          viewport,
          this.state.viewportConstraints.panExtent
        )
      : viewport
  }

  setInteractionState(
    interaction: InteractionRenderStateInput
  ): InteractionRenderState {
    assertActive(this.state)

    if (
      interaction.draggingNodeId !== undefined &&
      interaction.draggingNodeId !== null &&
      this.state.animation !== null
    ) {
      const view = this.viewSnapshot()
      const positions = view.nodes.flatMap((node) => {
        const position = this.state.animationPositions?.get(node.key)
        return position === undefined
          ? []
          : [{ id: node.id, key: node.key, position }]
      })
      this.state.animation?.cancel()
      if (positions.length > 0)
        this.applyLayoutResult({ positions, bounds: null })
    }

    const previous = this.state.interaction
    const geometryBefore = this.state.simulation
      ? simulationGeometryToken(this.createRenderSnapshot())
      : null
    this.state.interaction = mergeInteractionRenderState(interaction)
    if (
      this.state.interaction.draggingNodeId !== null &&
      this.state.interaction.draggingNodeId !== previous.draggingNodeId &&
      this.state.previewRun === null
    ) {
      this.state.positionOwnerSequence++
      this.cancelActiveLayoutRuns('superseded')
    }
    if (
      geometryBefore !== null &&
      geometryBefore !== simulationGeometryToken(this.createRenderSnapshot())
    )
      this.state.simulation?.cancel('interaction-geometry-changed')
    if (
      previous.draggingNodeId !== null &&
      this.state.interaction.draggingNodeId !== previous.draggingNodeId
    )
      this.state.simulation?.endDrag()
    const publish = () => {
      this.scheduleRenderIfMounted('interaction')
      this.state.nodeDragGroup?.isCurrent()
    }
    if (
      this.state.regionScope !== null &&
      regionInteractionChanged(
        previous,
        this.state.interaction,
        this.state.interactionStyles
      )
    )
      this.publishWithRegionInvalidation('interaction-changed', publish)
    else publish()

    return this.state.interaction
  }

  resize(size: ViewportSize): ViewportState {
    assertActive(this.state)
    this.state.viewportGeneration++
    this.state.animation?.cancel()

    this.resizeRenderer(size)
    this.scheduleRenderIfMounted('resize')

    return this.state.viewport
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
    this.scheduleRenderIfMounted('manual')
  }

  invalidateRender(): void {
    assertActive(this.state)
    if (this.state.handlingFrameFailure) return
    this.state.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  render(): void {
    assertActive(this.state)
    if (this.state.handlingFrameFailure) return

    if (this.state.rendering) {
      return
    }

    this.state.renderSnapshotCache = null
    const pendingReasons = this.cancelPendingRender()
    this.renderNow('immediate', [...pendingReasons, 'manual'])
  }

  /** Animate visible positions without publishing source changes on each frame. */
  animateLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutAnimationOptions = {}
  ): GraphAnimationHandle {
    assertActive(this.state)
    const target = structuredClone(result)
    validateLayoutResultForView(target, this.viewSnapshot())
    validateLayoutArtifacts(
      target,
      this.viewSnapshot(),
      this.state.layoutGeometry
    )
    validateResultProvenance(target, this.state.layoutGeometry)
    validateGeometryAwareBounds(target, this.viewSnapshot())
    if (options.fromPositions !== undefined)
      validateLayoutResultForView(
        { positions: options.fromPositions, bounds: null },
        this.viewSnapshot()
      )
    const viewport = this.fitViewportAfterLayout(
      this.state.viewport,
      target,
      options
    )
    return this.startAnimation(target, viewport, options)
  }

  /** Animate camera focus/zoom; viewport size and zoom limits stay authoritative. */
  animateViewport(
    target: Pick<ViewportPartial, 'center' | 'zoom'>,
    options: GraphAnimationOptions = {}
  ): GraphAnimationHandle {
    assertActive(this.state)
    return this.startAnimation(
      null,
      updateViewport(this.state.viewport, target),
      options
    )
  }

  private startAnimation(
    target: LayoutResult | null,
    viewport: ViewportState,
    options: GraphEngineLayoutAnimationOptions
  ): GraphAnimationHandle {
    const cameraIntent = ++this.state.viewportGeneration
    viewport = this.constrainCamera(viewport)
    const owner =
      target === null
        ? this.state.positionOwnerSequence
        : ++this.state.positionOwnerSequence
    this.state.simulation?.cancel('animation-started')
    this.state.animation?.cancel()
    if (target !== null) this.cancelActiveLayoutRuns('superseded')
    assertActive(this.state)
    if (
      owner !== this.state.positionOwnerSequence ||
      cameraIntent !== this.state.viewportGeneration
    )
      throw new Error('Animation start was superseded reentrantly.')
    const source = this.viewSnapshot()
    const initialViewport = this.state.viewport
    const starts = new Map(
      source.nodes.map((node) => [node.key, node.position ?? { x: 0, y: 0 }])
    )
    for (const position of options.fromPositions ?? [])
      starts.set(position.key, { ...position.position })
    const interpolate = (a: number, b: number, progress: number): number =>
      a * (1 - progress) + b * progress
    let releaseMotion: (() => void) | undefined
    const hasMovement =
      viewport.zoom !== initialViewport.zoom ||
      viewport.center.x !== initialViewport.center.x ||
      viewport.center.y !== initialViewport.center.y ||
      target?.positions.some((position) => {
        const start = starts.get(position.key)!
        return (
          start.x !== position.position.x || start.y !== position.position.y
        )
      }) === true
    const clear = (schedule = true): void => {
      releaseMotion?.()
      releaseMotion = undefined
      if (this.state.animation !== controller) return
      this.state.animation = null
      this.state.animationPositions = null
      this.state.renderSnapshotCache = null
      this.invalidateRegion('positions-changed')
      if (!this.state.destroyed && schedule)
        this.scheduleRenderIfMounted('layout')
    }
    const controller = createAnimationController(options, {
      frame: (progress) => {
        const state = this.state.viewRuntime.getState()
        if (
          this.state.destroyed ||
          this.state.animation !== controller ||
          cameraIntent !== this.state.viewportGeneration ||
          state.status !== 'current' ||
          state.snapshot.sourceVersion !== source.sourceVersion ||
          !sameViewIdentity(state.snapshot.view, source.view)
        ) {
          controller.cancel()
          return
        }
        if (hasMovement && progress > 0 && progress < 1 && !releaseMotion)
          releaseMotion = this.acquireMotion(
            target === null ? 'camera-animation' : 'layout-animation'
          )
        if (
          this.state.animation !== controller ||
          cameraIntent !== this.state.viewportGeneration
        ) {
          const release = releaseMotion
          releaseMotion = undefined
          try {
            release?.()
          } finally {
            controller.cancel()
          }
          return
        }
        if (target !== null) {
          this.state.animationPositions = new Map(
            target.positions.map((position) => {
              const from = starts.get(position.key)!
              const point = Object.freeze({
                x: interpolate(from.x, position.position.x, progress),
                y: interpolate(from.y, position.position.y, progress)
              })
              validateLayoutNodePosition(point, position.id)
              return [position.key, point]
            })
          )
        }
        this.state.viewport = this.constrainCamera(
          updateViewport(this.state.viewport, {
            center: {
              x: interpolate(
                initialViewport.center.x,
                viewport.center.x,
                progress
              ),
              y: interpolate(
                initialViewport.center.y,
                viewport.center.y,
                progress
              )
            },
            zoom: interpolate(initialViewport.zoom, viewport.zoom, progress)
          })
        )
        this.state.renderSnapshotCache = null
        this.invalidateRegion('position-frame')
        if (this.state.mounted) this.render()
      },
      complete: () => {
        clear(false)
        if (target !== null) this.applyLayoutResult(target)
      },
      cancel: () => clear()
    })
    this.state.animation = controller
    controller.start()
    return controller
  }

  /** Start an explicit, version-guarded simulation transaction. Core stays canonical until commit. */
  startSimulation(
    source: SimulationSource<NodeData, EdgeData>,
    options: GraphSimulationOptions = {}
  ): GraphSimulationHandle {
    assertActive(this.state)
    if (
      !source ||
      typeof source.name !== 'string' ||
      typeof source.createSession !== 'function'
    )
      throw new TypeError('Invalid simulation source.')
    if (options.preview !== undefined && typeof options.preview !== 'boolean')
      throw new TypeError('Simulation preview must be a boolean.')
    const preview = options.preview !== false
    if (preview && (!this.state.mounted || !this.state.renderer))
      throw new Error(
        'Simulation preview requires a mounted renderer; choose preview:false for headless execution.'
      )
    const fixedIds = new Set(
      [
        ...(options.fixedNodeIds ?? []),
        ...(options.controlledNodeIds ?? [])
      ].map((id) => {
        if (
          typeof id !== 'string' &&
          (typeof id !== 'number' || !Number.isFinite(id))
        )
          throw new TypeError(
            'Simulation pin IDs must be strings or finite numbers.'
          )
        return String(id)
      })
    )
    const owner = ++this.state.positionOwnerSequence
    this.state.simulation?.cancel('superseded')
    this.state.animation?.cancel()
    this.cancelActiveLayoutRuns('superseded')
    assertActive(this.state)
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Simulation start was superseded reentrantly.')
    const snapshot = this.viewSnapshot()
    const fixedNodes: LayoutNodePosition[] = snapshot.nodes
      .filter((node) => fixedIds.has(node.key))
      .map((node) => {
        if (node.position === null)
          throw new Error('Fixed simulation nodes require canonical positions.')
        validateLayoutNodePosition(node.position, node.id)
        return Object.freeze({
          id: node.id,
          key: node.key,
          position: node.position
        })
      })
    const locked = new Set(fixedNodes.map((node) => node.key))
    const generation = this.state.layoutGeometryGeneration
    const geometry = this.state.layoutGeometry ?? this.createLayoutGeometry()
    const runId = ++this.state.layoutRunSequence
    const commitState = {
      entered: false,
      expected: null as number | null,
      synthetic: false,
      version: snapshot.sourceVersion
    }
    const readCommit = (): { committed: boolean; appliedVersion?: number } => {
      const sourcePublished =
        commitState.entered &&
        commitState.expected !== null &&
        this.store.getVersion() >= commitState.expected
      const committed = sourcePublished || commitState.synthetic
      return {
        committed,
        ...(committed
          ? {
              appliedVersion: sourcePublished
                ? commitState.expected!
                : commitState.version
            }
          : {})
      }
    }
    let releaseMotion: (() => void) | undefined
    const release = (): void => {
      const owned = releaseMotion
      releaseMotion = undefined
      owned?.()
    }
    const controller: SimulationController = createSimulationController(
      source,
      snapshot,
      { geometry, fixedNodes },
      options,
      {
        valid: () => {
          const state = this.state.viewRuntime.getState()
          return (
            !this.state.destroyed &&
            (!preview || this.state.mounted) &&
            this.state.simulation === controller &&
            this.store.getVersion() === snapshot.sourceVersion &&
            this.state.layoutGeometryGeneration === generation &&
            state.status === 'current' &&
            sameViewIdentity(state.snapshot.view, snapshot.view)
          )
        },
        publish: (frame, moving) => {
          if (!preview) return
          if (moving && !releaseMotion) {
            const acquired = this.acquireMotion('simulation')
            if (this.state.simulation !== controller) {
              acquired()
              return
            }
            releaseMotion = acquired
          }
          if (this.state.simulation !== controller) return
          this.state.simulationPositions = new Map(
            frame.positions.map((node) => [node.key, node.position])
          )
          this.state.renderSnapshotCache = null
          this.invalidateRegion('position-frame')
          if (this.state.mounted) this.render()
        },
        clear: () => {
          if (this.state.simulation !== controller) return
          this.state.simulationPositions = null
          // The shared input controller observes this ownership boundary before
          // accepting another move/up from a pointer held across stop/cancel.
          if (this.state.interaction.draggingNodeId !== null)
            this.state.interaction = mergeInteractionRenderState({
              ...this.state.interaction,
              draggingNodeId: null
            })
          this.state.renderSnapshotCache = null
          this.invalidateRegion('positions-changed')
          if (!this.state.destroyed) this.scheduleRenderIfMounted('layout')
        },
        releaseMotion: release,
        commitState: readCommit,
        commit: (frame) => {
          const result: LayoutResult = {
            positions: frame.positions.filter((node) => !locked.has(node.key)),
            bounds: null
          }
          this.state.simulationCommit = commitState
          this.state.simulationApplyingResult = result
          try {
            this.applyLayoutResult(result)
          } catch (error) {
            // Core observers run after publication and can prevent graph:changed.
            // Refresh from actual state; never restore the captured source snapshot.
            if (
              !this.state.destroyed &&
              this.viewSnapshot().sourceVersion !== this.store.getVersion()
            ) {
              this.state.layoutGeometry = null
              this.state.layoutGeometryGeneration++
              this.clearLayoutArtifacts()
              const refreshed = this.state.viewRuntime.refresh(
                this.store.snapshot()
              )
              this.finishViewRefresh('source', refreshed)
            }
            throw error
          } finally {
            if (this.state.simulationCommit === commitState)
              this.state.simulationCommit = null
            if (this.state.simulationApplyingResult === result)
              this.state.simulationApplyingResult = null
          }
        },
        event: (type, value) => {
          const base = {
            runId,
            simulationName: source.name,
            snapshotVersion: snapshot.sourceVersion
          }
          if (type === 'started')
            emitLifecycle(this.state, { type: 'simulation:started', ...base })
          else if (type === 'progress')
            emitLifecycle(this.state, {
              type: 'simulation:progress',
              ...base,
              progress: value as GraphSimulationProgress
            })
          else {
            if (this.state.simulation === controller)
              this.state.simulation = null
            this.state.nodeDragGroup?.isCurrent()
            emitLifecycle(this.state, {
              type: 'simulation:terminal',
              ...base,
              result: value as GraphSimulationResult
            })
          }
        }
      }
    )
    this.state.simulationPreview = preview
    this.state.simulation = controller
    controller.start()
    return controller
  }

  /** Bounded CSS-center capture for the shared optional region-selection controller. */
  captureRegionSelection(
    options: { readonly limits?: GraphRegionLimits } = {}
  ): GraphRegionCaptureStart {
    assertActive(this.state)
    if (this.state.regionBlocked) return { ok: false, reason: 'unmounted' }
    const limits = resolveGraphRegionLimits(options.limits),
      owner = ++this.state.regionOwner
    this.state.regionScope?.end('replaced')
    if (this.state.regionOwner !== owner)
      return { ok: false, reason: 'superseded' }
    const generation = this.state.regionGeneration,
      sourceVersion = this.store.getVersion(),
      viewRevision = this.state.nodeDragViewRevision,
      viewport = this.state.viewport
    if (
      viewport.width <= 0 ||
      viewport.height <= 0 ||
      viewport.width > limits.maxSurfaceDimension ||
      viewport.height > limits.maxSurfaceDimension
    )
      return { ok: false, reason: 'surface-budget' }
    if (
      this.state.interaction.selectedNodeIds.length +
        this.state.interaction.selectedEdgeIds.length >
      limits.maxSelectionIds
    )
      return { ok: false, reason: 'selection-budget' }
    const state = this.state.viewRuntime.getState()
    if (
      state.status !== 'current' ||
      state.snapshot.sourceVersion !== sourceVersion
    )
      return { ok: false, reason: 'stale-view' }
    const view = this.viewSnapshot()
    if (
      view.nodes.length > limits.maxNodes ||
      view.edges.length > limits.maxEdges
    )
      return { ok: false, reason: 'capture-budget' }
    const snapshot = this.createRenderSnapshot()
    const nodes: GraphRegionNode[] = [],
      edges: GraphRegionEdge[] = [],
      keys = new Set<string>(),
      omissions: Record<string, number> = {}
    const omit = (reason: string) => {
      omissions[reason] = (omissions[reason] ?? 0) + 1
    }
    for (const [index, node] of snapshot.nodes.entries()) {
      if (!node.style.visible || node.style.opacity <= 0) {
        omit('hidden-node')
        continue
      }
      const point = worldToScreen(viewport, node.position)
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        omit('unprojectable-node')
        continue
      }
      if (
        point.x < 0 ||
        point.y < 0 ||
        point.x > viewport.width ||
        point.y > viewport.height
      ) {
        omit('outside-surface-node')
        continue
      }
      keys.add(node.key)
      nodes.push(
        Object.freeze({
          id: node.id,
          key: node.key,
          point: Object.freeze({ ...point }),
          kind:
            view.provenance.nodes[index]?.kind === 'source'
              ? 'source'
              : 'synthetic'
        })
      )
    }
    for (const [index, edge] of snapshot.edges.entries()) {
      if (
        !edge.style.visible ||
        edge.style.opacity <= 0 ||
        !keys.has(edge.sourceKey) ||
        !keys.has(edge.targetKey)
      ) {
        omit('ineligible-edge')
        continue
      }
      edges.push(
        Object.freeze({
          id: edge.id,
          key: edge.key,
          sourceKey: edge.sourceKey,
          targetKey: edge.targetKey,
          kind:
            view.provenance.edges[index]?.kind === 'source'
              ? 'source'
              : 'synthetic'
        })
      )
    }
    const viewId = view.view?.id,
      viewVersion = view.view?.version
    const valid = () =>
      !this.state.destroyed &&
      this.state.regionOwner === owner &&
      this.state.regionGeneration === generation &&
      this.store.getVersion() === sourceVersion &&
      this.state.nodeDragViewRevision === viewRevision &&
      sameRegionViewport(viewport, this.state.viewport) &&
      this.state.viewRuntime.getState().status === 'current' &&
      this.state.viewRuntime.snapshot().view?.id === viewId &&
      this.state.viewRuntime.snapshot().view?.version === viewVersion
    if (!valid()) return { ok: false, reason: 'owner-changed' }
    const context = createRegionContext(
      Object.freeze({
        viewport,
        selection: Object.freeze({
          selectedNodeIds: Object.freeze([
            ...this.state.interaction.selectedNodeIds
          ]),
          selectedEdgeIds: Object.freeze([
            ...this.state.interaction.selectedEdgeIds
          ])
        }),
        nodes: Object.freeze(nodes),
        edges: Object.freeze(edges),
        omissions: Object.freeze(omissions)
      }),
      {
        valid,
        release: (context) => {
          if (this.state.regionScope === context) this.state.regionScope = null
        }
      }
    )
    this.state.regionScope = context
    return { ok: true, context }
  }

  private invalidateRegion(reason: string): void {
    this.state.regionGeneration++
    this.state.regionScope?.end(reason)
  }

  private publishWithRegionInvalidation(
    reason: string,
    publish: () => void
  ): void {
    const previous = this.state.regionScope
    this.state.regionGeneration++
    const errors: unknown[] = []
    try {
      publish()
    } catch (error) {
      errors.push(error)
    }
    try {
      previous?.end(reason)
    } catch (error) {
      errors.push(error)
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1)
      throw new AggregateError(errors, 'Region publication cleanup failed.')
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  startNodeDragGroup(
    options: GraphNodeDragGroupOptions
  ): GraphNodeDragGroupStart {
    assertActive(this.state)
    options = { ...options }

    dragGroupLimits(options)
    if (this.state.simulation && !this.state.simulationPreview)
      return { ok: false, reason: 'simulation-preview-disabled' }
    const owner = ++this.state.nodeDragSequence
    this.state.nodeDragGroup?.end('replaced')
    const simulation = this.state.simulation,
      styles = this.state.styleRules,
      viewRevision = this.state.nodeDragViewRevision
    let frozen = false,
      positionOwner = this.state.positionOwnerSequence
    const valid = () =>
      !this.state.destroyed &&
      this.state.nodeDragSequence === owner &&
      this.state.simulation === simulation &&
      this.state.styleRules === styles &&
      this.state.nodeDragViewRevision === viewRevision &&
      this.state.positionOwnerSequence === positionOwner &&
      (!frozen ||
        (this.state.interaction.draggingNodeId !== null &&
          String(this.state.interaction.draggingNodeId) ===
            String(options.anchorId)))
    const result = createNodeDragGroup(
      {
        snapshot: () => this.createRenderSnapshot(),
        sourceVersion: () => this.store.getVersion(),
        sourceKey: (key, index) => {
          const provenance = this.viewSnapshot().provenance.nodes[index]
          return (
            provenance?.kind === 'source' &&
            provenance.visibleKey === key &&
            this.store.getNode(key) !== undefined
          )
        },
        canDrag: (id) => this.canDragNode(id),
        selection: () => this.state.interaction.selectedNodeIds,
        valid,
        freeze: (anchor) => {
          this.setInteractionState({
            ...this.state.interaction,
            draggingNodeId: anchor
          })
          frozen = true
          positionOwner = this.state.positionOwnerSequence
        },
        acquire: (session) => {
          if (!valid()) return false
          this.state.nodeDragGroup = session
          return true
        },
        release: (session) => {
          if (this.state.nodeDragGroup !== session) return
          this.state.nodeDragGroup = null
          if (this.state.simulation === simulation) simulation?.endDrag()
          if (
            this.state.interaction.draggingNodeId !== null &&
            String(this.state.interaction.draggingNodeId) ===
              String(options.anchorId)
          )
            this.setInteractionState({
              ...this.state.interaction,
              draggingNodeId: null
            })
        },
        publish: (members) => {
          if (!valid()) throw new Error('Drag group position owner changed.')
          if (simulation)
            return simulation.dragMany(
              members.map((member) => ({
                id: member.id,
                key: member.key,
                position: member.position
              }))
            )
          const previousExpectedDrag = this.state.expectedDragPositionVersion
          this.state.expectedDragPositionVersion = this.store.getVersion() + 1
          try {
            this.store.updateNodePositions(
              members.map((member) => ({
                id: member.id,
                position: member.position
              }))
            )
          } finally {
            this.state.expectedDragPositionVersion = previousExpectedDrag
          }
          return true
        }
      },
      options
    )
    if (
      !result.ok &&
      frozen &&
      this.state.nodeDragSequence === owner &&
      this.state.nodeDragGroup === null &&
      this.state.interaction.draggingNodeId !== null &&
      String(this.state.interaction.draggingNodeId) === String(options.anchorId)
    )
      this.setInteractionState({
        ...this.state.interaction,
        draggingNodeId: null
      })
    return result
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  canDragNode(id: GraphId): boolean {
    return this.state.simulation?.canDrag(id) ?? true
  }

  /** Shared input host writes preview while a simulation owns the position transaction. */
  updateNodePosition(id: GraphId, position: Point): void {
    assertActive(this.state)
    if (this.state.simulation) this.state.simulation.drag(id, position)
    else this.store.updateNodePosition(id, position)
  }

  applyLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutOptions = {}
  ): GraphEngineLayoutApplication {
    assertActive(this.state)
    this.cancelLayoutPreviews('superseded')
    const ownSimulationCommit =
      this.state.simulationCommit !== null &&
      this.state.simulationApplyingResult === result
    const ownLayout =
      this.state.publishingLayoutRun?.applyingResult === result
        ? this.state.publishingLayoutRun
        : null
    if (ownLayout) delete ownLayout.applyingResult
    this.state.simulationApplyingResult = null
    const owner =
      ownSimulationCommit || ownLayout !== null
        ? this.state.positionOwnerSequence
        : ++this.state.positionOwnerSequence
    if (ownLayout && (ownLayout.terminal || ownLayout.positionOwner !== owner))
      throw new Error('Layout publication lost position ownership.')
    if (!ownSimulationCommit) this.state.simulation?.cancel('layout-applied')
    this.state.animation?.cancel()
    assertActive(this.state)
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Layout application was superseded reentrantly.')
    const snapshotBefore = this.viewSnapshot()
    const geometryBefore = this.state.layoutGeometry
    const geometryGeneration = this.state.layoutGeometryGeneration
    validateLayoutResultForView(result, snapshotBefore)
    const artifactUpdates = validateLayoutArtifacts(
      result,
      snapshotBefore,
      geometryBefore
    )
    validateResultProvenance(result, geometryBefore)
    validateGeometryAwareBounds(result, snapshotBefore)
    const nextViewport = this.fitViewportAfterLayout(
      this.state.viewport,
      result,
      options
    )

    let appliedVersion = snapshotBefore.version
    const previousExpectedPositionVersion =
      this.state.expectedLayoutPositionVersion
    this.publishWithRegionInvalidation('layout-published', () => {
      this.state.renderSuppressionDepth += 1
      this.state.viewportGeneration++
      this.state.viewport = this.constrainCamera(nextViewport)
      if (result.positions.length > 0) this.clearLayoutArtifacts()
      try {
        const syntheticKeys = new Set(
          snapshotBefore.provenance.nodes
            .filter((p) => p.kind === 'group')
            .map((p) => p.visibleKey)
        )
        const sourcePositions = result.positions.filter(
          (p) => !syntheticKeys.has(String(p.id))
        )
        const syntheticPositions = result.positions.filter((p) =>
          syntheticKeys.has(String(p.id))
        )
        this.state.expectedLayoutPositionVersion =
          sourcePositions.length === 0 ? null : snapshotBefore.version + 1
        if (ownSimulationCommit && this.state.simulationCommit !== null) {
          this.state.simulationCommit.expected =
            this.state.expectedLayoutPositionVersion
          this.state.simulationCommit.version = snapshotBefore.version
        }
        this.state.viewRuntime.applySyntheticPositions(syntheticPositions)
        if (ownSimulationCommit && this.state.simulationCommit !== null) {
          this.state.simulationCommit.synthetic = syntheticPositions.length > 0
          this.state.simulationCommit.entered = sourcePositions.length > 0
        }
        if (owner !== this.state.positionOwnerSequence || ownLayout?.terminal)
          throw new Error('Layout publication was superseded before commit.')
        if (ownLayout) ownLayout.commitEntered = true
        appliedVersion = this.store.updateNodePositions(sourcePositions).version
        if (sourcePositions.length === 0 && syntheticPositions.length > 0) {
          const refreshed = this.state.viewRuntime.refresh(
            this.store.snapshot()
          )
          this.finishViewRefresh('source', refreshed)
        }

        if (
          geometryBefore !== null &&
          owner === this.state.positionOwnerSequence &&
          !this.state.destroyed &&
          this.snapshot().version === appliedVersion &&
          this.state.layoutGeometryGeneration === geometryGeneration &&
          this.state.layoutGeometry === geometryBefore &&
          isCurrentViewIdentity(
            this.state.viewRuntime.getState(),
            snapshotBefore.view
          )
        ) {
          this.state.layoutGeometry =
            result.positions.length > 0
              ? rebaseLayoutGeometry(geometryBefore, appliedVersion)
              : geometryBefore
          this.state.layoutArtifacts = applyArtifactUpdates(
            this.state.layoutArtifacts,
            artifactUpdates,
            this.state.layoutGeometry.provenance
          )
          this.state.renderSnapshotCache = null
        } else if (
          geometryBefore !== null &&
          owner === this.state.positionOwnerSequence &&
          this.state.layoutGeometry === geometryBefore &&
          !isCurrentViewIdentity(
            this.state.viewRuntime.getState(),
            snapshotBefore.view
          )
        ) {
          this.invalidateLayoutGeometry()
        }
      } finally {
        this.state.expectedLayoutPositionVersion =
          previousExpectedPositionVersion
        this.state.renderSuppressionDepth -= 1
        if (this.state.renderSuppressionDepth === 0)
          this.flushDeferredRenderReasons()
      }

      this.scheduleRenderIfMounted('layout')
    })

    return Object.freeze({
      result,
      appliedNodeCount: result.positions.length,
      appliedVersion,
      bounds: result.bounds,
      viewport: this.state.viewport
    })
  }

  async runLayout(
    options: GraphEngineLayoutOptions = {}
  ): Promise<GraphEngineLayoutRun | null> {
    return this.executeLayout(this.state.layout, options)
  }

  /** Scalar ownership stamp; also safe to inspect after destruction. */
  getPositionRevision(): number {
    return this.state.positionOwnerSequence
  }

  /** Cancel only this Engine's current jobs; canonical publications remain. */
  cancelPositionWork(): number {
    assertActive(this.state)
    this.state.positionWorkCancellation++
    const owner = ++this.state.positionOwnerSequence
    const layoutIntent = this.state.layoutRequestIntent
    const runs = [...this.state.activeLayoutRuns.values()]
    const simulation = this.state.simulation
    const animation = this.state.animation
    const errors: unknown[] = []
    const attempt = (cleanup: () => void) => {
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    }
    // Capture before callbacks: a reentrant successor never joins this cleanup.
    for (const run of runs) {
      if (!run.commitEntered)
        attempt(() => this.cancelLayoutRun(run, 'cancelled'))
    }
    attempt(() => simulation?.cancel('superseded'))
    attempt(() => animation?.cancel())
    if (errors.length)
      throw new AggregateError(errors, 'Position work cancellation failed.')
    assertActive(this.state)
    if (this.state.positionOwnerSequence !== owner)
      throw new GraphLayoutOwnershipError(
        owner,
        this.state.positionOwnerSequence
      )
    if (this.state.layoutRequestIntent !== layoutIntent)
      throw new Error(
        'Position work cancellation was superseded by a newer layout request.'
      )
    return owner
  }

  /** Compute and hold a position-only presentation until explicit Apply/Discard. */
  startLayoutPreview(
    layout: GraphEngineLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {}
  ): GraphLayoutPreviewHandle {
    const preview = createLayoutPreviewGate()
    const job = this.startScopedLayout(layout, options, preview)
    void job.finished.catch((error: unknown) => {
      preview.terminate(
        'error',
        error instanceof Error ? error.message : 'Layout preview failed.'
      )
    })
    return preview.handle(job.runId, job.finished, job.cancel)
  }

  startLayout(
    layout: GraphEngineLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {}
  ): GraphEngineLayoutHandle {
    return this.startScopedLayout(layout, options)
  }

  private startScopedLayout(
    layout: GraphEngineLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {},
    preview?: LayoutPreviewGate
  ): GraphEngineLayoutHandle {
    assertActive(this.state)
    if (
      !layout ||
      typeof layout.name !== 'string' ||
      !layout.name.trim() ||
      typeof layout.run !== 'function'
    )
      throw new TypeError('Expected a named GraphLayout with run().')
    if (!options || typeof options !== 'object' || Array.isArray(options))
      throw new TypeError('Scoped layout options must be an object.')
    options = { ...options }
    const fit = options.fitToView
    if (
      fit !== undefined &&
      typeof fit !== 'boolean' &&
      (!fit || typeof fit !== 'object' || Array.isArray(fit))
    )
      throw new TypeError('fitToView must be boolean or fit options.')
    if (fit && fit !== true) validateFitOptions(fit)
    if (fit) fitBounds(this.state.viewport, null, fit === true ? {} : fit)
    options = {
      ...options,
      output: normalizeLayoutOutputRequest(options.output)
    }
    if (options.measureNodes !== undefined) {
      const value = options.measureNodes
      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.keys(value).some((key) => key !== 'padding')
      )
        throw new TypeError('measureNodes accepts only node padding.')
      const padding = value.padding
      if (padding !== undefined) {
        const values =
          typeof padding === 'number'
            ? [padding]
            : padding && typeof padding === 'object' && !Array.isArray(padding)
              ? [padding.top, padding.right, padding.bottom, padding.left]
              : []
        if (
          values.length === 0 ||
          values.some(
            (value) =>
              typeof value !== 'number' || !Number.isFinite(value) || value < 0
          )
        )
          throw new TypeError('Node padding must be finite and nonnegative.')
      }
      options = {
        ...options,
        measureNodes: {
          ...(padding === undefined
            ? {}
            : {
                padding: typeof padding === 'number' ? padding : { ...padding }
              })
        }
      }
    }
    const expected = options.expectedPositionRevision
    if (
      expected !== undefined &&
      (!Number.isSafeInteger(expected) || expected < 0)
    )
      throw new TypeError(
        'expectedPositionRevision must be a nonnegative safe integer.'
      )
    validateArtifactRequestSupport(
      layout.name,
      layout.capabilities,
      normalizeLayoutOutputRequest(options.output)
    )
    if (expected !== undefined && expected !== this.state.positionOwnerSequence)
      throw new GraphLayoutOwnershipError(
        expected,
        this.state.positionOwnerSequence
      )
    const request: ScopedLayoutRequest = {
      runId: ++this.state.layoutRunSequence,
      cancelled: false,
      ...(preview ? { preview } : {})
    }
    const binding: { engine: GraphEngine<NodeData, EdgeData> | null } = {
      engine: this
    }
    const finished = this.executeLayout(layout, options, request)
      .then((result) => {
        if (result === null) throw new Error('Scoped layout requires a layout.')
        return result
      })
      .finally(() => {
        binding.engine = null
        delete request.run
      })
    void finished.catch(() => undefined)
    return Object.freeze({
      runId: request.runId,
      finished,
      cancel() {
        if (binding.engine === null || request.cancelled) return
        request.cancelled = true
        const run = request.run
        if (!run || run.terminal) return
        if (run.commitEntered) {
          // The atomic source publication cannot be rolled back. Retire only
          // remaining own geometry/artifact work; do not cancel a successor.
          if (binding.engine.state.positionOwnerSequence === run.positionOwner)
            binding.engine.state.positionOwnerSequence++
        } else binding.engine.cancelLayoutRun(run, 'cancelled')
      }
    })
  }

  private async executeLayout(
    layout: GraphEngineLayout<NodeData, EdgeData> | undefined,
    options: GraphEngineScopedLayoutOptions,
    request?: ScopedLayoutRequest
  ): Promise<GraphEngineLayoutRun | null> {
    this.state.layoutRequestIntent++
    const cancellation = this.state.positionWorkCancellation
    if (this.state.dispatchingLifecycle) {
      await Promise.resolve()
    }
    assertActive(this.state)
    if (cancellation !== this.state.positionWorkCancellation)
      throw new Error('Layout run was cancelled before execution.')
    if (request?.cancelled)
      throw new Error('Layout run was cancelled before execution.')
    if (request && request.runId !== this.state.layoutRunSequence)
      throw new Error('Layout run was superseded before execution.')
    if (
      options.expectedPositionRevision !== undefined &&
      options.expectedPositionRevision !== this.state.positionOwnerSequence
    )
      throw new GraphLayoutOwnershipError(
        options.expectedPositionRevision,
        this.state.positionOwnerSequence
      )
    const owner = ++this.state.positionOwnerSequence
    this.state.simulation?.cancel('layout-started')
    this.state.animation?.cancel()
    assertActive(this.state)
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Layout start was superseded reentrantly.')

    if (!layout) {
      return null
    }

    const runId = request?.runId ?? (this.state.layoutRunSequence += 1)
    if (request) {
      this.cancelLayoutRunsBefore(runId)
      if (owner !== this.state.positionOwnerSequence)
        throw new Error('Layout start was superseded reentrantly.')
    }
    const snapshot = this.viewSnapshot()
    const snapshotVersion = snapshot.sourceVersion
    const output = { ...normalizeLayoutOutputRequest(options.output) }
    const capabilities = layout.capabilities
    validateArtifactRequestSupport(layout.name, capabilities, output)
    const nodeGeometryCapability = capabilities?.nodeGeometry ?? 'ignored'
    const wantsArtifacts =
      (output.edgeRoutes !== 'ignore' && capabilities?.edgeRoutes === true) ||
      (output.labelPlacements !== 'ignore' &&
        capabilities?.labelPlacements === true)
    if (options.measureNodes !== undefined) {
      const before = this.state.layoutGeometryGeneration
      const measured = this.createLayoutGeometry(options.measureNodes)
      if (
        owner !== this.state.positionOwnerSequence ||
        snapshotVersion !== this.store.getVersion() ||
        before !== this.state.layoutGeometryGeneration ||
        !isCurrentViewIdentity(this.state.viewRuntime.getState(), snapshot.view)
      )
        throw new Error('Layout measurement was superseded reentrantly.')
      this.setLayoutGeometry(measured)
      if (owner !== this.state.positionOwnerSequence)
        throw new Error(
          'Layout measurement installation was superseded reentrantly.'
        )
    }
    if (
      this.state.nodeMeasurements.size &&
      this.state.layoutGeometry === null &&
      (nodeGeometryCapability !== 'ignored' || wantsArtifacts)
    )
      this.setLayoutGeometry(this.createLayoutGeometry())
    const geometry =
      nodeGeometryCapability === 'ignored' && !wantsArtifacts
        ? undefined
        : this.state.layoutGeometry
    for (const field of ['edgeRoutes', 'labelPlacements'] as const) {
      if (
        output[field] !== 'ignore' &&
        (geometry === undefined || geometry === null)
      ) {
        if (output[field] === 'required')
          throw new Error('Required layout artifacts need installed geometry.')
        output[field] = 'ignore'
      }
    }
    if (
      nodeGeometryCapability === 'required' &&
      (geometry === undefined ||
        geometry === null ||
        !hasCompleteNodeGeometry(geometry, snapshot))
    ) {
      throw new Error(
        `Layout ${JSON.stringify(layout.name)} requires geometry for every active node.`
      )
    }
    const abortController =
      capabilities?.abortSignal === true ? new AbortController() : undefined
    const context: LayoutRunContext = Object.freeze(
      abortController === undefined
        ? {
            ...(geometry === undefined || geometry === null
              ? {}
              : { geometry }),
            output: Object.freeze(output)
          }
        : {
            ...(geometry === undefined || geometry === null
              ? {}
              : { geometry }),
            output: Object.freeze(output),
            signal: abortController.signal
          }
    )
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Layout preparation was superseded reentrantly.')
    const geometryGeneration = this.state.layoutGeometryGeneration
    const run = this.createActiveLayoutRun(
      runId,
      layout.name,
      snapshotVersion,
      geometryGeneration,
      snapshot.view,
      abortController
    )
    if (request) request.run = run
    if (request?.preview) run.preview = request.preview
    this.state.activeLayoutRuns.set(runId, run)
    try {
      emitLifecycle(this.state, {
        type: 'layout:started',
        runId,
        layoutName: run.layoutName,
        snapshotVersion
      })
      this.cancelLayoutRunsBefore(runId)
    } catch (error) {
      try {
        this.finishLayoutError(run, error)
      } catch {
        /* Preserve the original observer failure after ownership cleanup. */
      }
      throw error
    }

    if (!run.terminal && abortController !== undefined) {
      const current = this.state.viewRuntime.getState()
      if (snapshotVersion !== this.store.getVersion()) this.staleLayoutRun(run)
      else if (
        current.status === 'stale' ||
        !sameViewIdentity(current.snapshot.view, snapshot.view)
      )
        this.staleLayoutRun(run, this.store.getVersion(), 'view-changed')
      else if (this.state.layoutGeometryGeneration !== geometryGeneration)
        this.staleLayoutRun(run, this.store.getVersion(), 'geometry-changed')
    }

    if (run.terminal) {
      return run.cancellation
    }

    let layoutPromise: Promise<LayoutResult>
    try {
      layoutPromise = Promise.resolve(layout.run(snapshot, context))
    } catch (error) {
      this.finishLayoutError(run, error)
      throw error
    }

    try {
      let result = await Promise.race([layoutPromise, run.cancellation])
      if (!run.terminal && owner !== this.state.positionOwnerSequence)
        this.cancelLayoutRun(run, 'superseded')

      if (run.terminal) {
        return run.cancellation
      }

      if (this.state.destroyed) {
        this.cancelLayoutRun(run, 'destroyed')
        return run.cancellation
      }

      if (this.snapshot().version !== snapshotVersion) {
        this.staleLayoutRun(run)
        return run.cancellation
      }
      if (this.state.layoutGeometryGeneration !== geometryGeneration) {
        throw new Error(
          'Layout run was superseded by a layout geometry change.'
        )
      }

      if (geometry !== undefined && geometry !== null) {
        if (result.provenance === undefined) {
          throw new Error(
            `Layout ${JSON.stringify(layout.name)} must return the supplied geometry provenance.`
          )
        }
        if (!layoutProvenanceEquals(result.provenance, geometry.provenance)) {
          throw new Error(
            `Layout ${JSON.stringify(layout.name)} returned mismatched geometry provenance.`
          )
        }
      }

      const currentView = this.state.viewRuntime.getState()
      if (
        currentView.status === 'stale' ||
        !sameViewIdentity(currentView.snapshot.view, run.view)
      ) {
        this.staleLayoutRun(run, this.snapshot().version, 'view-changed')
        return run.cancellation
      }

      validateRequestedArtifactUpdates(result, capabilities, output)

      let restorePositions: LayoutNodePosition[] | null = null
      if (run.preview) {
        result = structuredClone(result)
        validateLayoutResultForView(result, snapshot)
        validateLayoutArtifacts(result, snapshot, this.state.layoutGeometry)
        validateResultProvenance(result, this.state.layoutGeometry)
        validateGeometryAwareBounds(result, snapshot)
        const previous = new Map(snapshot.nodes.map((node) => [node.key, node]))
        restorePositions = []
        for (const target of result.positions) {
          const node = previous.get(target.key)!
          if (!node.position) {
            restorePositions = null
            break
          }
          restorePositions.push({
            id: node.id,
            key: node.key,
            position: { ...node.position }
          })
        }
        this.state.previewRun = run
        this.state.previewPositions = new Map(
          result.positions.map((p) => [p.key, Object.freeze({ ...p.position })])
        )
        this.state.renderSnapshotCache = null
        this.invalidateRegion('positions-changed')
        if (run.terminal || this.state.positionOwnerSequence !== owner) {
          if (!run.terminal) this.cancelLayoutRun(run, 'superseded')
          return run.cancellation
        }
        run.preview.present(snapshotVersion, result.positions, snapshot.view)
        this.scheduleRenderIfMounted('layout')
        await Promise.race([run.preview.decision, run.cancellation])
        assertActive(this.state)
        if (
          run.terminal ||
          this.state.positionOwnerSequence !== owner ||
          this.store.getVersion() !== snapshotVersion ||
          this.state.layoutGeometryGeneration !== geometryGeneration ||
          !isCurrentViewIdentity(this.state.viewRuntime.getState(), run.view)
        ) {
          if (!run.terminal) this.cancelLayoutRun(run, 'superseded')
          return run.cancellation
        }
      }

      // This is the commit boundary. Core position events occur inside the
      // publication below and describe an already-applied atomic update.
      this.state.activeLayoutRuns.delete(runId)
      this.state.publishingLayoutRun = run
      run.applyingResult = result
      let application: GraphEngineLayoutApplication
      try {
        application = this.applyLayoutResult(result, options)
      } catch (error) {
        this.finishLayoutError(run, error)
        throw error
      } finally {
        delete run.applyingResult
        this.state.publishingLayoutRun = null
      }

      if (run.preview) {
        const restoreOwner = run.positionOwner
        const restoreVersion = application.appliedVersion
        const restoreView = run.view
        const restoreGeometry = geometryGeneration
        const positions = restorePositions
        run.preview.applied(() => {
          assertActive(this.state)
          if (positions === null)
            throw new Error(
              'Cannot restore: a previewed node had no previous position.'
            )
          if (
            this.state.positionOwnerSequence !== restoreOwner ||
            this.store.getVersion() !== restoreVersion ||
            this.state.layoutGeometryGeneration !== restoreGeometry ||
            !isCurrentViewIdentity(
              this.state.viewRuntime.getState(),
              restoreView
            )
          )
            throw new Error(
              'Cannot restore: the source, view, geometry or position owner changed.'
            )
          this.applyLayoutResult({ positions, bounds: null })
        })
      }
      this.finishLayoutTerminal(
        run,
        {
          type: 'layout:completed',
          runId,
          layoutName: run.layoutName,
          snapshotVersion,
          appliedVersion: application.appliedVersion,
          appliedNodeCount: application.appliedNodeCount
        },
        false
      )
      finishPendingDestroyLifecycle(this.state)

      return Object.freeze({
        ...application,
        layoutName: run.layoutName
      })
    } catch (error) {
      if (!run.terminal) {
        this.finishLayoutError(run, error)
      }
      finishPendingDestroyLifecycle(this.state)
      throw error
    }
  }

  onLifecycle<TType extends GraphEngineLifecycleEvent['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEngineLifecycleEvent, { type: TType }>
    ) => void
  ): Unsubscribe {
    return onLifecycle(this.state, type, handler)
  }

  onAnyLifecycle(handler: GraphEngineLifecycleListener): Unsubscribe {
    return onAnyLifecycle(this.state, handler)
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

  private finishViewRefresh(
    reason: GraphViewRefreshReason,
    result: GraphViewRefreshResult<NodeData, EdgeData>
  ): void {
    if (result.ok && !this.isCurrentViewSnapshot(result.snapshot)) {
      this.finishViewRefreshBody(reason, result)
      return
    }
    this.publishWithRegionInvalidation('view-changed', () =>
      this.finishViewRefreshBody(reason, result)
    )
  }

  private finishViewRefreshBody(
    reason: GraphViewRefreshReason,
    result: GraphViewRefreshResult<NodeData, EdgeData>
  ): void {
    if (result.ok) {
      if (this.state.destroyed) return
      const current = this.isCurrentViewSnapshot(result.snapshot)
      if (current && reason !== 'source') this.state.nodeDragViewRevision++
      if (current && this.state.nodeMeasurements.size) {
        const validMeasurementKeys = new Set(
          [...this.snapshot().nodes, ...result.snapshot.nodes].map(
            (node) => node.key
          )
        )
        if (this.state.nodeMeasurements.prune(validMeasurementKeys))
          this.invalidateNodeMeasurementGeometry()
      }
      // Layout terminal observers can publish a newer view or destroy the
      // engine before this refresh reaches its interaction bookkeeping.
      if (this.isCurrentViewSnapshot(result.snapshot))
        this.reconcileSyntheticInteraction(result.snapshot)
      if (this.state.destroyed) return
      if (reason !== 'source' || result.snapshot.view !== undefined) {
        emitLifecycle(this.state, {
          type: 'view:changed',
          reason,
          sourceVersion: result.snapshot.sourceVersion,
          ...(result.snapshot.view === undefined
            ? {}
            : { view: result.snapshot.view }),
          nodeCount: result.snapshot.nodes.length,
          edgeCount: result.snapshot.edges.length
        })
      }
      if (!this.isCurrentViewSnapshot(result.snapshot)) return
      this.scheduleRenderIfMounted(
        result.snapshot.view === undefined ? 'graph' : 'view'
      )
      if (reason !== 'source' && this.isCurrentViewSnapshot(result.snapshot))
        this.state.nodeDragGroup?.end('view-changed')
      return
    }

    if (reason !== 'source') this.state.nodeDragViewRevision++
    emitLifecycle(this.state, {
      type: 'view:error',
      reason,
      attemptedSourceVersion: result.attemptedSourceVersion,
      lastCommittedSourceVersion: result.lastCommittedSnapshot.sourceVersion,
      error: result.error
    })
    if (this.state.destroyed) {
      return
    }
    if (this.state.viewRuntime.getState().status === 'stale') {
      this.cancelPendingRender()
      this.state.deferredRenderReasons.clear()
    }
    if (reason !== 'source') this.state.nodeDragGroup?.end('view-changed')
  }

  private isCurrentViewSnapshot(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>
  ): boolean {
    if (this.state.destroyed) return false
    const state = this.state.viewRuntime.getState()
    return state.status === 'current' && state.snapshot === snapshot
  }

  private reconcileSyntheticInteraction(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>
  ): void {
    const previous = this.state.syntheticInteractionMembership
    const next = collectSyntheticMembership(snapshot.provenance)
    const keep = (id: GraphId | null): boolean =>
      id === null ||
      !previous.has(String(id)) ||
      previous.get(String(id)) === next.get(String(id))
    this.state.syntheticInteractionMembership = next
    if (
      [
        ...this.state.interaction.selectedNodeIds,
        ...this.state.interaction.selectedEdgeIds,
        ...this.state.interaction.highlightedNodeIds,
        ...this.state.interaction.highlightedEdgeIds,
        this.state.interaction.focusedNodeId,
        this.state.interaction.focusedEdgeId,
        this.state.interaction.hoveredNodeId,
        this.state.interaction.hoveredEdgeId,
        this.state.interaction.draggingNodeId
      ].some((id) => !keep(id))
    )
      this.state.interaction = mergeInteractionRenderState({
        ...this.state.interaction,
        selectedNodeIds: this.state.interaction.selectedNodeIds.filter(keep),
        selectedEdgeIds: this.state.interaction.selectedEdgeIds.filter(keep),
        highlightedNodeIds:
          this.state.interaction.highlightedNodeIds.filter(keep),
        highlightedEdgeIds:
          this.state.interaction.highlightedEdgeIds.filter(keep),
        focusedNodeId: keep(this.state.interaction.focusedNodeId)
          ? this.state.interaction.focusedNodeId
          : null,
        focusedEdgeId: keep(this.state.interaction.focusedEdgeId)
          ? this.state.interaction.focusedEdgeId
          : null,
        hoveredNodeId: keep(this.state.interaction.hoveredNodeId)
          ? this.state.interaction.hoveredNodeId
          : null,
        hoveredEdgeId: keep(this.state.interaction.hoveredEdgeId)
          ? this.state.interaction.hoveredEdgeId
          : null,
        draggingNodeId: keep(this.state.interaction.draggingNodeId)
          ? this.state.interaction.draggingNodeId
          : null
      })
  }

  private rendererFrameCapability(): GraphRendererFrameCapability | undefined {
    if (this.state.frameGetterFailed) return undefined
    this.state.frameCandidate = undefined
    let capability: GraphRendererFrameCapability | undefined
    try {
      capability = this.state.renderer?.frame
    } catch (error) {
      this.state.frameGetterFailed = true
      throw error
    }
    this.state.frameCandidate = capability
    if (
      capability === undefined ||
      capability === this.state.failedFrameCapability
    )
      return undefined
    if (
      !capability ||
      typeof capability !== 'object' ||
      typeof capability.needsFrame !== 'function' ||
      typeof capability.onError !== 'function'
    )
      throw new TypeError(
        'Renderer frame capability requires needsFrame and onError methods.'
      )
    return capability
  }

  private failRendererFrame(
    error: unknown,
    capability: GraphRendererFrameCapability | undefined
  ): void {
    if (
      capability !== undefined &&
      this.state.failedFrameCapability === capability
    )
      return
    if (capability !== undefined) this.state.failedFrameCapability = capability
    const previous = this.state.handlingFrameFailure
    this.state.handlingFrameFailure = true
    this.state.deferredRenderReasons.delete('renderer-frame')
    try {
      if (capability && typeof capability.onError === 'function')
        capability.onError(error)
    } catch {
      // Preserve the first scheduling/paint failure if the failure hook throws.
    } finally {
      this.state.handlingFrameFailure = previous
    }
  }

  private scheduleRenderIfMounted(
    reason: GraphEngineRenderReason,
    allowFrame = true
  ): void {
    if (this.state.rendering || this.state.renderSuppressionDepth > 0) {
      this.state.deferredRenderReasons.add(reason)
      if (this.state.handlingFrameFailure || !allowFrame)
        this.state.deferredFrameSuppressed = true
      return
    }

    if (
      this.state.destroyed ||
      !this.state.mounted ||
      this.state.renderer === undefined
    ) {
      return
    }

    if (this.state.pendingRender !== null) {
      this.state.pendingRender.reasons.add(reason)
      return
    }

    const pending: PendingRender = {
      handle: null,
      assigned: false,
      allowFrame: allowFrame && !this.state.handlingFrameFailure,
      reasons: new Set([reason])
    }
    this.state.pendingRender = pending
    let capability: GraphRendererFrameCapability | undefined
    let requesting = true,
      synchronous = false
    try {
      capability = pending.allowFrame
        ? this.rendererFrameCapability()
        : undefined
      pending.handle = this.state.renderScheduler.schedule((timeMs) => {
        if (requesting && capability !== undefined) {
          synchronous = true
          return
        }
        if (this.state.pendingRender !== pending) {
          return
        }

        this.state.pendingRender = null

        if (this.state.destroyed || !this.state.mounted) {
          return
        }

        let frame: GraphRenderFrame | undefined
        try {
          if (pending.allowFrame && capability !== undefined) {
            const time =
              timeMs === undefined
                ? this.state.renderScheduler.now
                  ? this.state.renderScheduler.now()
                  : typeof performance !== 'undefined'
                    ? performance.now()
                    : Date.now()
                : timeMs
            if (typeof time !== 'number' || !Number.isFinite(time))
              throw new TypeError('Renderer frame clock must be finite.')
            frame = Object.freeze({ timeMs: time })
          }
          this.renderNow(
            'scheduled',
            [...pending.reasons],
            frame,
            pending.allowFrame
          )
        } catch (error) {
          this.failRendererFrame(error, capability)
          throw error
        }
      })
      pending.assigned = true
      requesting = false
      if (synchronous) {
        if (this.state.pendingRender === pending)
          this.state.pendingRender = null
        try {
          this.state.renderScheduler.cancel(pending.handle)
        } catch {
          /* The synchronous-callback violation remains the primary failure. */
        }
        throw new TypeError(
          'Renderer frame scheduler callbacks must be asynchronous.'
        )
      }
    } catch (error) {
      requesting = false
      if (this.state.pendingRender === pending) {
        this.state.pendingRender = null
      }
      this.failRendererFrame(error, capability ?? this.state.frameCandidate)
      throw error
    }
    emitLifecycle(this.state, {
      type: 'render:scheduled',
      reason,
      snapshotVersion: this.snapshot().version
    })
  }

  private cancelPendingRender(): readonly GraphEngineRenderReason[] {
    if (this.state.pendingRender === null) {
      return []
    }

    const pending = this.state.pendingRender
    this.state.pendingRender = null
    if (pending.assigned) {
      try {
        this.state.renderScheduler.cancel(
          pending.handle as GraphEngineRenderHandle
        )
      } catch (error) {
        let capability: GraphRendererFrameCapability | undefined
        try {
          capability = this.rendererFrameCapability()
        } catch {
          /* Capability failure cannot replace the original cancellation error. */
        }
        this.failRendererFrame(error, capability)
        throw error
      }
    }

    return [...pending.reasons]
  }

  private renderNow(
    mode: GraphEngineRenderMode,
    reasons: readonly GraphEngineRenderReason[],
    frame?: GraphRenderFrame,
    allowFrame = true
  ): void {
    if (this.state.renderer === undefined) {
      return
    }

    const renderReasons = Object.freeze([...new Set(reasons)])
    const snapshotVersion = this.snapshot().version
    const mountedAtStart = this.state.mounted
    const animationAtStart = this.state.animation
    const simulationAtStart = this.state.simulation
    let capability: GraphRendererFrameCapability | undefined
    this.state.rendering = true
    let frameFailed = false
    try {
      // Preserve the lifecycle boundary that verifies source snapshot access
      // before deriving renderer state.
      this.snapshot()
      const snapshot = this.createRenderSnapshot()
      emitLifecycle(this.state, {
        type: 'render:before',
        mode,
        reasons: renderReasons,
        snapshotVersion
      })

      if (this.state.destroyed || (mountedAtStart && !this.state.mounted)) {
        return
      }
      if (
        animationAtStart !== null &&
        animationAtStart !== this.state.animation
      )
        return
      if (
        simulationAtStart !== null &&
        simulationAtStart !== this.state.simulation
      )
        return

      capability = allowFrame ? this.rendererFrameCapability() : undefined
      if (frame !== undefined && capability !== undefined)
        this.state.renderer.render(snapshot, frame)
      else this.state.renderer.render(snapshot)

      if (this.state.destroyed) {
        return
      }

      emitLifecycle(this.state, {
        type: 'render:after',
        mode,
        reasons: renderReasons,
        snapshotVersion
      })
      if (
        allowFrame &&
        capability !== undefined &&
        this.state.mounted &&
        !this.state.destroyed &&
        this.state.renderer.frame === capability
      ) {
        const demand = capability.needsFrame()
        if (typeof demand !== 'boolean')
          throw new TypeError(
            'Renderer frame demand must return a boolean synchronously.'
          )
        if (demand) {
          if (
            this.state.renderScheduler === defaultRenderScheduler &&
            typeof globalThis.requestAnimationFrame !== 'function'
          )
            throw new Error(
              'Continuous renderer frames require a browser frame clock or an injected scheduler.'
            )
          this.scheduleRenderIfMounted('renderer-frame')
        }
      }
    } catch (error) {
      frameFailed = true
      this.failRendererFrame(error, capability ?? this.state.frameCandidate)
      if (!this.state.destroyed) {
        try {
          emitLifecycle(this.state, {
            type: 'render:error',
            mode,
            reasons: renderReasons,
            snapshotVersion,
            error
          })
        } catch {
          /* Lifecycle observers cannot replace the original frame error. */
        }
      }
      throw error
    } finally {
      this.finishRendererFrame(frameFailed)
    }
  }

  private finishRendererFrame(failed: boolean): void {
    this.state.rendering = false
    if (!failed) {
      this.flushDeferredRenderReasons()
      return
    }
    try {
      this.flushDeferredRenderReasons()
    } catch {
      /* Preserve the first failure after cleaning the owned scheduling slot. */
    }
  }

  private flushDeferredRenderReasons(): void {
    if (this.state.rendering || this.state.renderSuppressionDepth > 0) {
      return
    }

    const deferredReasons = [...this.state.deferredRenderReasons]
    const allowFrame = !this.state.deferredFrameSuppressed
    this.state.deferredFrameSuppressed = false
    this.state.deferredRenderReasons.clear()
    for (const reason of deferredReasons) {
      this.scheduleRenderIfMounted(reason, allowFrame)
    }
  }

  private resizeRenderer(size: ViewportSize): void {
    const previousViewport = this.state.viewport
    this.state.viewportGeneration++
    this.state.viewport = this.constrainCamera(
      updateViewport(this.state.viewport, size)
    )
    if (!sameRegionViewport(previousViewport, this.state.viewport))
      this.invalidateRegion('camera-changed')
    this.state.renderer?.resize({
      width: this.state.viewport.width,
      height: this.state.viewport.height
    })
  }

  private createActiveLayoutRun(
    runId: number,
    layoutName: string,
    snapshotVersion: number,
    geometryGeneration: number,
    view?: GraphViewIdentity,
    abortController?: AbortController
  ): ActiveLayoutRun {
    let rejectCancellation: (error: Error) => void = () => {}
    const cancellation = new Promise<never>((_resolve, reject) => {
      rejectCancellation = reject
    })
    void cancellation.catch(() => undefined)

    const run: ActiveLayoutRun = {
      positionOwner: this.state.positionOwnerSequence,
      runId,
      layoutName,
      snapshotVersion,
      geometryGeneration,
      ...(view === undefined ? {} : { view }),
      cancellation,
      rejectCancellation,
      terminal: false
    }
    if (abortController !== undefined) run.abortController = abortController
    return run
  }

  private cancelLayoutPreviews(reason: 'superseded' | 'cancelled'): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.preview) this.cancelLayoutRun(run, reason)
    }
  }

  private cancelActiveLayoutRuns(reason: 'superseded' | 'destroyed'): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      this.cancelLayoutRun(run, reason)
    }
  }

  private cancelLayoutRunsBefore(runId: number): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.runId < runId) {
        this.cancelLayoutRun(run, 'superseded')
      }
    }
  }

  private cancelLayoutRun(
    run: ActiveLayoutRun,
    reason: 'superseded' | 'destroyed' | 'cancelled'
  ): void {
    if (run.terminal) {
      return
    }

    try {
      this.finishLayoutTerminal(run, {
        type: 'layout:cancelled',
        runId: run.runId,
        layoutName: run.layoutName,
        snapshotVersion: run.snapshotVersion,
        reason
      })
    } finally {
      run.rejectCancellation(
        new Error(
          reason === 'superseded'
            ? 'Layout run was superseded by a newer layout run.'
            : reason === 'cancelled'
              ? 'Layout run was cancelled.'
              : 'GraphEngine has been destroyed.'
        )
      )
    }
  }

  private invalidateActiveLayoutsForGraphChange(): void {
    const currentVersion = this.snapshot().version
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.snapshotVersion !== currentVersion) {
        this.staleLayoutRun(run, currentVersion)
      }
    }
  }

  private invalidateActiveLayoutsForViewChange(): void {
    this.state.simulation?.cancel('view-changed')
    const state = this.state.viewRuntime.getState()
    const currentView =
      state.status === 'current' ? state.snapshot.view : undefined
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (
        state.status === 'stale' ||
        !sameViewIdentity(run.view, currentView)
      ) {
        this.staleLayoutRun(run, this.snapshot().version, 'view-changed')
      }
    }
  }

  private invalidateActiveLayoutsForGeometryChange(): void {
    this.state.simulation?.cancel('geometry-changed')
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.geometryGeneration !== this.state.layoutGeometryGeneration) {
        this.staleLayoutRun(run, this.snapshot().version, 'geometry-changed')
      }
    }
  }

  private clearLayoutArtifacts(): void {
    this.state.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
    this.state.renderSnapshotCache = null
  }

  private invalidateLayoutGeometry(): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.preview)
        this.staleLayoutRun(run, this.store.getVersion(), 'geometry-changed')
    }
    this.state.simulation?.cancel('geometry-changed')
    this.state.animation?.cancel()
    this.clearLayoutArtifacts()
    if (this.state.layoutGeometry === null) return
    this.state.layoutGeometry = null
    this.state.layoutGeometryGeneration += 1
  }

  private invalidateNodeMeasurementGeometry(): void {
    this.state.layoutGeometry = null
    this.state.layoutGeometryGeneration++
    this.clearLayoutArtifacts()
    this.invalidateActiveLayoutsForGeometryChange()
    this.scheduleRenderIfMounted('manual')
  }

  private invalidateGeometryForViewChange(
    previous: GraphViewIdentity | undefined,
    current: GraphViewIdentity | undefined
  ): void {
    if (!sameViewIdentity(previous, current)) {
      this.invalidateLayoutGeometry()
    }
  }

  private staleLayoutRun(
    run: ActiveLayoutRun,
    currentVersion = this.snapshot().version,
    reason:
      'graph-changed' | 'view-changed' | 'geometry-changed' = 'graph-changed'
  ): void {
    if (run.terminal) {
      return
    }

    try {
      this.finishLayoutTerminal(run, {
        type: 'layout:stale',
        runId: run.runId,
        layoutName: run.layoutName,
        snapshotVersion: run.snapshotVersion,
        currentVersion,
        reason
      })
    } finally {
      run.rejectCancellation(
        new Error(
          reason === 'graph-changed'
            ? 'Layout run was superseded by a graph change.'
            : reason === 'view-changed'
              ? 'Layout run was superseded by a graph view change.'
              : 'Layout run was superseded by a layout geometry change.'
        )
      )
    }
  }

  private finishLayoutError(run: ActiveLayoutRun, error: unknown): void {
    if (run.terminal) {
      return
    }

    this.finishLayoutTerminal(run, {
      type: 'layout:error',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      error
    })
  }

  private finishLayoutTerminal(
    run: ActiveLayoutRun,
    event: GraphEngineLifecycleEvent,
    abort = true
  ): void {
    if (run.terminal) return
    run.terminal = true
    this.state.activeLayoutRuns.delete(run.runId)
    const clearPreview = this.state.previewRun === run
    if (clearPreview) {
      this.state.previewRun = null
      this.state.previewPositions = null
      this.state.renderSnapshotCache = null
    }
    if (run.preview && event.type !== 'layout:completed')
      run.preview.terminate(
        event.type === 'layout:error' ? 'error' : 'stale',
        event.type === 'layout:stale'
          ? `Layout preview was superseded: ${event.reason}.`
          : event.type === 'layout:error' && event.error instanceof Error
            ? event.error.message
            : 'Layout preview was retired.'
      )
    const schedulePreview = () => {
      if (clearPreview && !this.state.destroyed)
        this.scheduleRenderIfMounted('layout')
    }
    const controller = run.abortController
    delete run.abortController
    if (controller === undefined || !abort) {
      try {
        emitLifecycle(this.state, event)
      } finally {
        schedulePreview()
      }
      return
    }
    // Claim terminal state and release ownership before app-owned abort listeners.
    // A reentrant destroy must wait for this terminal before engine:destroyed.
    this.state.terminatingLayoutDepth++
    try {
      try {
        controller.abort()
      } catch (error) {
        reportLifecycleObserverError(this.state, error, event)
      } finally {
        emitLifecycle(this.state, event)
      }
    } finally {
      this.state.terminatingLayoutDepth--
      try {
        finishPendingDestroyLifecycle(this.state)
      } finally {
        schedulePreview()
      }
    }
  }

  private evaluateStyles(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>,
    rules: ResolvedGraphStyleRules<NodeData, EdgeData>
  ): EvaluatedStyles {
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError('Style evaluation is reentrant.')
    this.state.evaluatingStyles = true
    const checkCurrent = (): void => {
      if (
        this.state.destroyed ||
        this.store.getVersion() !== snapshot.sourceVersion ||
        this.viewSnapshot() !== snapshot
      )
        throw new GraphStyleEvaluationError(
          'Graph, view or lifecycle changed during style evaluation; callbacks must be pure.'
        )
    }
    try {
      const result = evaluateStyleRules(snapshot, rules, checkCurrent)
      checkCurrent()
      return result
    } finally {
      this.state.evaluatingStyles = false
    }
  }

  private getEvaluatedStyles(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>
  ): EvaluatedStyles {
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot read resolved styles reentrantly.'
      )
    if (
      this.state.styleEvaluation?.view === snapshot &&
      this.state.styleEvaluation.rules === this.state.styleRules
    ) {
      if (
        this.state.styleEvaluation.result instanceof GraphStyleEvaluationError
      )
        throw this.state.styleEvaluation.result
      return this.state.styleEvaluation.result
    }
    try {
      const result = this.evaluateStyles(snapshot, this.state.styleRules)
      this.state.styleEvaluation = {
        view: snapshot,
        rules: this.state.styleRules,
        result
      }
      return result
    } catch (cause) {
      const error =
        cause instanceof GraphStyleEvaluationError
          ? cause
          : new GraphStyleEvaluationError('Style evaluation failed.', {}, cause)
      if (!this.state.destroyed) {
        // An impure callback may already have advanced the source/view. Cache
        // against that resulting view to stop its scheduled render retry from
        // invoking the same callback and creating a mutation/render feedback loop.
        const current = this.state.viewRuntime.getState()
        this.state.styleEvaluation = {
          view: current.status === 'current' ? current.snapshot : snapshot,
          rules: this.state.styleRules,
          result: error
        }
      }
      throw error
    }
  }

  private createArtifactRepairSnapshot(): RenderSnapshot<NodeData, EdgeData> {
    const input = this.viewSnapshot()
    const render = this.createRenderSnapshot(input)
    const styles = this.getEvaluatedStyles(input)
    const nodes = render.nodes.map((node) => ({
      ...node,
      style: resolveNodeStyle({
        id: node.id,
        theme: this.state.theme,
        attributes: node.attributes,
        baseStyle: styles.nodes.get(node.key)?.node
      })
    }))
    const edges = render.edges.map((edge) => ({
      ...edge,
      style: resolveEdgeStyle({
        id: edge.id,
        theme: this.state.theme,
        attributes: edge.attributes,
        baseStyle: styles.edges.get(edge.key)?.edge
      })
    }))
    return {
      ...render,
      nodes,
      edges,
      interaction: render.interaction,
      labels: createRenderLabels(
        nodes,
        edges,
        this.state.theme,
        DEFAULT_INTERACTION_RENDER_STATE,
        this.state.interactionStyles,
        styles,
        this.state.additionalLabels
      )
    }
  }

  private createRenderSnapshot(
    snapshot = this.viewSnapshot()
  ): RenderSnapshot<NodeData, EdgeData> {
    if (this.state.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot read resolved styles reentrantly.'
      )
    this.state.displayDecision = resolveDisplayDetail(
      this.state.displayDetail,
      {
        zoom: this.state.viewport.zoom,
        visibleNodeCount: snapshot.nodes.length,
        visibleEdgeCount: snapshot.edges.length,
        moving: this.state.motionOwners.size > 0
      },
      this.state.displayDecision
    )
    if (
      this.state.renderSnapshotCache?.view === snapshot &&
      this.state.renderSnapshotCache.interaction === this.state.interaction
    ) {
      if (this.state.renderSnapshotCache.viewport !== this.state.viewport) {
        this.state.renderSnapshotCache = {
          ...this.state.renderSnapshotCache,
          viewport: this.state.viewport,
          snapshot: freezeRenderSnapshot({
            ...this.state.renderSnapshotCache.snapshot,
            viewport: this.state.viewport,
            displayDetail: this.state.displayDecision
          })
        }
      }
      return this.state.renderSnapshotCache.snapshot
    }
    const interaction = projectInteraction(this.state.interaction, snapshot)
    const styles = this.getEvaluatedStyles(snapshot)
    const nodePositions = new Map<string, WorldPoint>()
    const renderNodes = new Map<string, RenderNode<NodeData>>()
    const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
      const position =
        this.state.previewPositions?.get(node.key) ??
        this.state.simulationPositions?.get(node.key) ??
        this.state.animationPositions?.get(node.key) ??
        node.position ??
        Object.freeze({ x: 0, y: 0 })
      const style = resolveNodeStyle({
        id: node.id,
        theme: this.state.theme,
        baseStyle: styles.nodes.get(node.key)?.node,
        attributes: node.attributes,
        interaction,
        interactionStyles: this.state.interactionStyles
      })

      nodePositions.set(node.key, position)
      const measurement = this.state.nodeMeasurements.get(node.key)

      const renderNode: RenderNode<NodeData> = Object.freeze({
        id: node.id,
        key: node.key,
        position,
        radius: measurement
          ? Math.max(measurement.width, measurement.height) / 2
          : style.radius,
        ...(measurement ? { boundary: 'rectangle' as const } : {}),
        size: Object.freeze(
          measurement
            ? { width: measurement.width, height: measurement.height }
            : {
                width: style.radius * 2,
                height: style.radius * 2
              }
        ),
        label: node.label,
        data: node.data,
        attributes: node.attributes,
        needsLayout: node.needsLayout,
        style
      })
      renderNodes.set(node.key, renderNode)
      return renderNode
    })
    const routes = new Map(
      this.state.previewPositions === null &&
        this.state.animationPositions === null &&
        this.state.simulationPositions === null
        ? this.state.layoutArtifacts.edgeRoutes?.map((route) => [
            route.key,
            route
          ])
        : []
    )
    const placements = new Map(
      this.state.previewPositions === null &&
        this.state.animationPositions === null &&
        this.state.simulationPositions === null
        ? this.state.layoutArtifacts.labelPlacements?.map((label) => [
            label.id,
            label.center
          ])
        : []
    )
    const edgeProvenance = new Map(
      snapshot.provenance.edges
        .filter((item) => item.kind === 'aggregate')
        .map((item) => [item.visibleKey, item.sourceEdgeKeys])
    )
    const originalEdges = new Map(
      edgeProvenance.size
        ? this.store.snapshot().edges.map((edge) => [edge.key, edge] as const)
        : []
    )
    const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => {
      const style = resolveEdgeStyle({
        id: edge.id,
        theme: this.state.theme,
        baseStyle: styles.edges.get(edge.key)?.edge,
        attributes: edge.attributes,
        interaction,
        interactionStyles: this.state.interactionStyles
      })

      const anchorSource = renderNodes.get(edge.sourceKey)
      const anchorTarget = renderNodes.get(edge.targetKey)
      const anchors: ReturnType<typeof resolveEdgeAnchors> =
        this.state.edgeAnchors === null ||
        edgeProvenance.has(edge.key) ||
        anchorSource === undefined ||
        anchorTarget === undefined
          ? {}
          : resolveEdgeAnchors(this.state.edgeAnchors, {
              edge,
              source: anchorSource,
              target: anchorTarget
            })

      return Object.freeze({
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
        ...(edgeProvenance.has(edge.key)
          ? {
              provenance: Object.freeze({
                sourceEdges: Object.freeze(
                  edgeProvenance.get(edge.key)!.map((key) => {
                    const source = originalEdges.get(key)
                    if (!source)
                      throw new Error(
                        'Visible edge provenance references a missing source edge.'
                      )
                    return Object.freeze({ id: source.id, key: source.key })
                  })
                )
              })
            }
          : {}),
        ...(anchors.waypoints
          ? {
              route: Object.freeze([
                nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
                ...anchors.waypoints,
                nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 }
              ])
            }
          : routes.has(edge.key)
            ? { route: routes.get(edge.key)!.points }
            : {}),
        ...(anchors.sourceAnchor ? { sourceAnchor: anchors.sourceAnchor } : {}),
        ...(anchors.targetAnchor ? { targetAnchor: anchors.targetAnchor } : {}),
        style
      })
    })

    const renderSnapshot = freezeRenderSnapshot<NodeData, EdgeData>({
      displayDetail: this.state.displayDecision,
      viewport: this.state.viewport,
      nodes,
      edges,
      labels: createRenderLabels(
        nodes,
        edges,
        this.state.theme,
        interaction,
        this.state.interactionStyles,
        styles,
        this.state.additionalLabels
      ).map((label) => {
        const layoutCenter = placements.get(String(label.id))
        return layoutCenter === undefined ? label : { ...label, layoutCenter }
      }),
      theme: this.state.theme,
      interaction,
      version: snapshot.sourceVersion,
      sourceVersion: snapshot.sourceVersion,
      ...(snapshot.view === undefined ? {} : { view: snapshot.view })
    })
    this.state.renderSnapshotCache = {
      view: snapshot,
      viewport: this.state.viewport,
      interaction: this.state.interaction,
      snapshot: renderSnapshot
    }
    return renderSnapshot
  }
}
