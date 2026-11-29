import type { EngineState } from './engine-state.js'
import {
  type GraphStyleRules,
  GraphStyleEvaluationError,
  normalizeStyleRules,
  EMPTY_EVALUATED_STYLES,
  equalStyleGeometry,
  type ResolvedGraphStyleRules,
  type EvaluatedStyles,
  evaluateStyleRules
} from './style-rules.js'
import { assertActive, emitLifecycle } from './engine-lifecycle.js'
import {
  invalidateLayoutGeometry,
  invalidateNodeMeasurementGeometry
} from './engine-layout-artifacts.js'
import {
  invalidateActiveLayoutsForGeometryChange,
  sameViewIdentity
} from './engine-layout.js'
import {
  publishWithRegionInvalidation,
  invalidateRegion
} from './engine-position-work.js'
import type {
  GraphNodeMeasurement,
  GraphNodeMeasurementOptions,
  GraphNodeMeasurementClearOptions
} from './node-measurements.js'
import type { GraphId } from '@graphspotlight/core'
import {
  type AdditionalLabelReportEntry,
  additionalLabelReport,
  type AdditionalLabel,
  normalizeAdditionalLabels
} from './additional-labels.js'
import {
  type GraphRendererFrameCapability,
  type GraphRenderFrame,
  type ViewportSize,
  setViewport as updateViewport,
  type RenderSnapshot,
  resolveNodeStyle,
  resolveEdgeStyle,
  DEFAULT_INTERACTION_RENDER_STATE,
  resolveDisplayDetail,
  freezeRenderSnapshot,
  type WorldPoint,
  type RenderNode,
  type RenderEdge,
  type ViewportState,
  type InteractionRenderState,
  type ResolvedTheme,
  type ResolvedInteractionStyleSet,
  type RenderLabel,
  resolveLabelStyle
} from '@graphspotlight/renderer'
import type {
  GraphEngineRenderReason,
  GraphEngineRenderMode
} from './lifecycle.js'
import type {
  GraphEngineRenderHandle,
  GraphEngineRenderScheduler
} from './engine-options.js'
import { sameRegionViewport, constrainCamera } from './engine-camera.js'
import type { GraphViewSnapshot } from './view.js'
import { resolveEdgeAnchors } from './edge-anchors.js'
import { projectGroupedInteraction } from './semantic-interaction.js'

export function setStyleRules<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  rules: GraphStyleRules<NodeData, EdgeData>
): void {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot replace or refresh rules reentrantly.'
    )
  const config = normalizeStyleRules(rules)
  const snapshot = runtime.engine.viewSnapshot()
  const previous =
    runtime.styleEvaluation?.view === snapshot &&
    !(runtime.styleEvaluation.result instanceof GraphStyleEvaluationError)
      ? runtime.styleEvaluation.result
      : runtime.styleRules.nodes.length === 0 &&
          runtime.styleRules.edges.length === 0
        ? EMPTY_EVALUATED_STYLES
        : null
  const result = evaluateStyles(runtime, snapshot, config)
  const sameGeometry =
    previous !== null &&
    equalStyleGeometry(snapshot, runtime.theme, previous, result)
  runtime.styleRules = config
  runtime.styleEvaluation = { view: snapshot, rules: config, result }
  runtime.renderSnapshotCache = null
  if (!sameGeometry) {
    runtime.styleGeometryRevision += 1
    invalidateLayoutGeometry(runtime)
    invalidateActiveLayoutsForGeometryChange(runtime)
  }
  publishWithRegionInvalidation(runtime, 'styles-changed', () => {
    scheduleRenderIfMounted(runtime, 'manual')
    runtime.nodeDragGroup?.end('styles-changed')
  })
}

export function refreshStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.engine.setStyleRules(runtime.styleRules)
}

export function updateNodeMeasurements<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  updates: readonly GraphNodeMeasurement[],
  options: GraphNodeMeasurementOptions = {}
): boolean {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style callbacks cannot mutate node measurements.'
    )
  const state = runtime.viewRuntime.getState()
  if (state.status === 'stale') return false
  if (
    options.expectedSourceVersion !== undefined &&
    options.expectedSourceVersion !== runtime.engine.snapshot().version
  )
    return false
  if (
    options.expectedView !== undefined &&
    !sameViewIdentity(state.snapshot.view, options.expectedView ?? undefined)
  )
    return false
  const valid = (key: string, id: GraphId) =>
    runtime.engine.store.getNode(id)?.id ??
    state.snapshot.nodes.find((node) => node.key === key)?.id
  const result = runtime.nodeMeasurements.update(updates, valid, options)
  if (result.changed) invalidateNodeMeasurementGeometry(runtime)
  return result.accepted
}

export function clearNodeMeasurements<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  ids?: readonly GraphId[],
  options: GraphNodeMeasurementClearOptions = {}
): number {
  if (runtime.destroyed) return 0
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style callbacks cannot clear node measurements.'
    )
  const count = runtime.nodeMeasurements.clear(ids, options)
  if (count) invalidateNodeMeasurementGeometry(runtime)
  return count
}

export function getAdditionalLabelReport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly AdditionalLabelReportEntry[] {
  assertActive(runtime)
  return additionalLabelReport(
    runtime.additionalLabels,
    runtime.engine.snapshot(),
    runtime.engine.viewSnapshot()
  )
}

export function setAdditionalLabels<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  labels: readonly AdditionalLabel[]
): void {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot replace additional labels reentrantly.'
    )
  const config = normalizeAdditionalLabels(labels)
  runtime.additionalLabels = config
  runtime.styleGeometryRevision += 1
  runtime.renderSnapshotCache = null
  const generation = runtime.layoutGeometryGeneration
  invalidateLayoutGeometry(runtime)
  if (runtime.layoutGeometryGeneration === generation)
    runtime.layoutGeometryGeneration += 1
  invalidateActiveLayoutsForGeometryChange(runtime)
  scheduleRenderIfMounted(runtime, 'manual')
}

export function invalidateMotionDetail<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'manual')
}

export function invalidateRender<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  assertActive(runtime)
  if (runtime.handlingFrameFailure) return
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'manual')
}

export function render<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  assertActive(runtime)
  if (runtime.handlingFrameFailure) return

  if (runtime.rendering) {
    return
  }

  runtime.renderSnapshotCache = null
  const pendingReasons = cancelPendingRender(runtime)
  renderNow(runtime, 'immediate', [...pendingReasons, 'manual'])
}

export function rendererFrameCapability<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): GraphRendererFrameCapability | undefined {
  if (runtime.frameGetterFailed) return undefined
  runtime.frameCandidate = undefined
  let capability: GraphRendererFrameCapability | undefined
  try {
    capability = runtime.renderer?.frame
  } catch (error) {
    runtime.frameGetterFailed = true
    throw error
  }
  runtime.frameCandidate = capability
  if (capability === undefined || capability === runtime.failedFrameCapability)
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

export function failRendererFrame<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  error: unknown,
  capability: GraphRendererFrameCapability | undefined
): void {
  if (capability !== undefined && runtime.failedFrameCapability === capability)
    return
  if (capability !== undefined) runtime.failedFrameCapability = capability
  const previous = runtime.handlingFrameFailure
  runtime.handlingFrameFailure = true
  runtime.deferredRenderReasons.delete('renderer-frame')
  try {
    if (capability && typeof capability.onError === 'function')
      capability.onError(error)
  } catch {
    // Preserve the first scheduling/paint failure if the failure hook throws.
  } finally {
    runtime.handlingFrameFailure = previous
  }
}

export function scheduleRenderIfMounted<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: GraphEngineRenderReason,
  allowFrame = true
): void {
  if (runtime.rendering || runtime.renderSuppressionDepth > 0) {
    runtime.deferredRenderReasons.add(reason)
    if (runtime.handlingFrameFailure || !allowFrame)
      runtime.deferredFrameSuppressed = true
    return
  }

  if (runtime.destroyed || !runtime.mounted || runtime.renderer === undefined) {
    return
  }

  if (runtime.pendingRender !== null) {
    runtime.pendingRender.reasons.add(reason)
    return
  }

  const pending: PendingRender = {
    handle: null,
    assigned: false,
    allowFrame: allowFrame && !runtime.handlingFrameFailure,
    reasons: new Set([reason])
  }
  runtime.pendingRender = pending
  let capability: GraphRendererFrameCapability | undefined
  let requesting = true,
    synchronous = false
  try {
    capability = pending.allowFrame
      ? rendererFrameCapability(runtime)
      : undefined
    pending.handle = runtime.renderScheduler.schedule((timeMs) => {
      if (requesting && capability !== undefined) {
        synchronous = true
        return
      }
      if (runtime.pendingRender !== pending) {
        return
      }

      runtime.pendingRender = null

      if (runtime.destroyed || !runtime.mounted) {
        return
      }

      let frame: GraphRenderFrame | undefined
      try {
        if (pending.allowFrame && capability !== undefined) {
          const time =
            timeMs === undefined
              ? runtime.renderScheduler.now
                ? runtime.renderScheduler.now()
                : typeof performance !== 'undefined'
                  ? performance.now()
                  : Date.now()
              : timeMs
          if (typeof time !== 'number' || !Number.isFinite(time))
            throw new TypeError('Renderer frame clock must be finite.')
          frame = Object.freeze({ timeMs: time })
        }
        renderNow(
          runtime,
          'scheduled',
          [...pending.reasons],
          frame,
          pending.allowFrame
        )
      } catch (error) {
        failRendererFrame(runtime, error, capability)
        throw error
      }
    })
    pending.assigned = true
    requesting = false
    if (synchronous) {
      if (runtime.pendingRender === pending) runtime.pendingRender = null
      try {
        runtime.renderScheduler.cancel(pending.handle)
      } catch {
        /* The synchronous-callback violation remains the primary failure. */
      }
      throw new TypeError(
        'Renderer frame scheduler callbacks must be asynchronous.'
      )
    }
  } catch (error) {
    requesting = false
    if (runtime.pendingRender === pending) {
      runtime.pendingRender = null
    }
    failRendererFrame(runtime, error, capability ?? runtime.frameCandidate)
    throw error
  }
  emitLifecycle(runtime, {
    type: 'render:scheduled',
    reason,
    snapshotVersion: runtime.engine.snapshot().version
  })
}

export function cancelPendingRender<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly GraphEngineRenderReason[] {
  if (runtime.pendingRender === null) {
    return []
  }

  const pending = runtime.pendingRender
  runtime.pendingRender = null
  if (pending.assigned) {
    try {
      runtime.renderScheduler.cancel(pending.handle as GraphEngineRenderHandle)
    } catch (error) {
      let capability: GraphRendererFrameCapability | undefined
      try {
        capability = rendererFrameCapability(runtime)
      } catch {
        /* Capability failure cannot replace the original cancellation error. */
      }
      failRendererFrame(runtime, error, capability)
      throw error
    }
  }

  return [...pending.reasons]
}

export function renderNow<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  mode: GraphEngineRenderMode,
  reasons: readonly GraphEngineRenderReason[],
  frame?: GraphRenderFrame,
  allowFrame = true
): void {
  if (runtime.renderer === undefined) {
    return
  }

  const renderReasons = Object.freeze([...new Set(reasons)])
  const snapshotVersion = runtime.engine.snapshot().version
  const mountedAtStart = runtime.mounted
  const animationAtStart = runtime.animation
  const simulationAtStart = runtime.simulation
  let capability: GraphRendererFrameCapability | undefined
  runtime.rendering = true
  let frameFailed = false
  try {
    // Preserve the lifecycle boundary that verifies source snapshot access
    // before deriving renderer state.
    runtime.engine.snapshot()
    const snapshot = createRenderSnapshot(runtime)
    emitLifecycle(runtime, {
      type: 'render:before',
      mode,
      reasons: renderReasons,
      snapshotVersion
    })

    if (runtime.destroyed || (mountedAtStart && !runtime.mounted)) {
      return
    }
    if (animationAtStart !== null && animationAtStart !== runtime.animation)
      return
    if (simulationAtStart !== null && simulationAtStart !== runtime.simulation)
      return

    capability = allowFrame ? rendererFrameCapability(runtime) : undefined
    if (frame !== undefined && capability !== undefined)
      runtime.renderer.render(snapshot, frame)
    else runtime.renderer.render(snapshot)

    if (runtime.destroyed) {
      return
    }

    emitLifecycle(runtime, {
      type: 'render:after',
      mode,
      reasons: renderReasons,
      snapshotVersion
    })
    if (
      allowFrame &&
      capability !== undefined &&
      runtime.mounted &&
      !runtime.destroyed &&
      runtime.renderer.frame === capability
    ) {
      const demand = capability.needsFrame()
      if (typeof demand !== 'boolean')
        throw new TypeError(
          'Renderer frame demand must return a boolean synchronously.'
        )
      if (demand) {
        if (
          runtime.renderScheduler === defaultRenderScheduler &&
          typeof globalThis.requestAnimationFrame !== 'function'
        )
          throw new Error(
            'Continuous renderer frames require a browser frame clock or an injected scheduler.'
          )
        scheduleRenderIfMounted(runtime, 'renderer-frame')
      }
    }
  } catch (error) {
    frameFailed = true
    failRendererFrame(runtime, error, capability ?? runtime.frameCandidate)
    if (!runtime.destroyed) {
      try {
        emitLifecycle(runtime, {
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
    finishRendererFrame(runtime, frameFailed)
  }
}

export function finishRendererFrame<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  failed: boolean
): void {
  runtime.rendering = false
  if (!failed) {
    flushDeferredRenderReasons(runtime)
    return
  }
  try {
    flushDeferredRenderReasons(runtime)
  } catch {
    /* Preserve the first failure after cleaning the owned scheduling slot. */
  }
}

export function flushDeferredRenderReasons<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (runtime.rendering || runtime.renderSuppressionDepth > 0) {
    return
  }

  const deferredReasons = [...runtime.deferredRenderReasons]
  const allowFrame = !runtime.deferredFrameSuppressed
  runtime.deferredFrameSuppressed = false
  runtime.deferredRenderReasons.clear()
  for (const reason of deferredReasons) {
    scheduleRenderIfMounted(runtime, reason, allowFrame)
  }
}

export function resizeRenderer<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  size: ViewportSize
): void {
  const previousViewport = runtime.viewport
  runtime.viewportGeneration++
  runtime.viewport = constrainCamera(
    runtime,
    updateViewport(runtime.viewport, size)
  )
  if (!sameRegionViewport(previousViewport, runtime.viewport))
    invalidateRegion(runtime, 'camera-changed')
  runtime.renderer?.resize({
    width: runtime.viewport.width,
    height: runtime.viewport.height
  })
}

export function evaluateStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>,
  rules: ResolvedGraphStyleRules<NodeData, EdgeData>
): EvaluatedStyles {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError('Style evaluation is reentrant.')
  runtime.evaluatingStyles = true
  const checkCurrent = (): void => {
    if (
      runtime.destroyed ||
      runtime.engine.store.getVersion() !== snapshot.sourceVersion ||
      runtime.engine.viewSnapshot() !== snapshot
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
    runtime.evaluatingStyles = false
  }
}

export function getEvaluatedStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): EvaluatedStyles {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot read resolved styles reentrantly.'
    )
  if (
    runtime.styleEvaluation?.view === snapshot &&
    runtime.styleEvaluation.rules === runtime.styleRules
  ) {
    if (runtime.styleEvaluation.result instanceof GraphStyleEvaluationError)
      throw runtime.styleEvaluation.result
    return runtime.styleEvaluation.result
  }
  try {
    const result = evaluateStyles(runtime, snapshot, runtime.styleRules)
    runtime.styleEvaluation = {
      view: snapshot,
      rules: runtime.styleRules,
      result
    }
    return result
  } catch (cause) {
    const error =
      cause instanceof GraphStyleEvaluationError
        ? cause
        : new GraphStyleEvaluationError('Style evaluation failed.', {}, cause)
    if (!runtime.destroyed) {
      // An impure callback may already have advanced the source/view. Cache
      // against that resulting view to stop its scheduled render retry from
      // invoking the same callback and creating a mutation/render feedback loop.
      const current = runtime.viewRuntime.getState()
      runtime.styleEvaluation = {
        view: current.status === 'current' ? current.snapshot : snapshot,
        rules: runtime.styleRules,
        result: error
      }
    }
    throw error
  }
}

export function createArtifactRepairSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> {
  const input = runtime.engine.viewSnapshot()
  const render = createRenderSnapshot(runtime, input)
  const styles = getEvaluatedStyles(runtime, input)
  const nodes = render.nodes.map((node) => ({
    ...node,
    style: resolveNodeStyle({
      id: node.id,
      theme: runtime.theme,
      attributes: node.attributes,
      baseStyle: styles.nodes.get(node.key)?.node
    })
  }))
  const edges = render.edges.map((edge) => ({
    ...edge,
    style: resolveEdgeStyle({
      id: edge.id,
      theme: runtime.theme,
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
      runtime.theme,
      DEFAULT_INTERACTION_RENDER_STATE,
      runtime.interactionStyles,
      styles,
      runtime.additionalLabels
    )
  }
}

export function createRenderSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<
    NodeData,
    EdgeData
  > = runtime.engine.viewSnapshot()
): RenderSnapshot<NodeData, EdgeData> {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot read resolved styles reentrantly.'
    )
  runtime.displayDecision = resolveDisplayDetail(
    runtime.displayDetail,
    {
      zoom: runtime.viewport.zoom,
      visibleNodeCount: snapshot.nodes.length,
      visibleEdgeCount: snapshot.edges.length,
      moving: runtime.motionOwners.size > 0
    },
    runtime.displayDecision
  )
  if (
    runtime.renderSnapshotCache?.view === snapshot &&
    runtime.renderSnapshotCache.interaction === runtime.interaction
  ) {
    if (runtime.renderSnapshotCache.viewport !== runtime.viewport) {
      runtime.renderSnapshotCache = {
        ...runtime.renderSnapshotCache,
        viewport: runtime.viewport,
        snapshot: freezeRenderSnapshot({
          ...runtime.renderSnapshotCache.snapshot,
          viewport: runtime.viewport,
          displayDetail: runtime.displayDecision
        })
      }
    }
    return runtime.renderSnapshotCache.snapshot
  }
  const interaction = projectInteraction(runtime.interaction, snapshot)
  const styles = getEvaluatedStyles(runtime, snapshot)
  const nodePositions = new Map<string, WorldPoint>()
  const renderNodes = new Map<string, RenderNode<NodeData>>()
  const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
    const position =
      runtime.previewPositions?.get(node.key) ??
      runtime.simulationPositions?.get(node.key) ??
      runtime.animationPositions?.get(node.key) ??
      node.position ??
      Object.freeze({ x: 0, y: 0 })
    const style = resolveNodeStyle({
      id: node.id,
      theme: runtime.theme,
      baseStyle: styles.nodes.get(node.key)?.node,
      attributes: node.attributes,
      interaction,
      interactionStyles: runtime.interactionStyles
    })

    nodePositions.set(node.key, position)
    const measurement = runtime.nodeMeasurements.get(node.key)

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
    runtime.previewPositions === null &&
      runtime.animationPositions === null &&
      runtime.simulationPositions === null
      ? runtime.layoutArtifacts.edgeRoutes?.map((route) => [route.key, route])
      : []
  )
  const placements = new Map(
    runtime.previewPositions === null &&
      runtime.animationPositions === null &&
      runtime.simulationPositions === null
      ? runtime.layoutArtifacts.labelPlacements?.map((label) => [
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
      ? runtime.engine.store
          .snapshot()
          .edges.map((edge) => [edge.key, edge] as const)
      : []
  )
  const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => {
    const style = resolveEdgeStyle({
      id: edge.id,
      theme: runtime.theme,
      baseStyle: styles.edges.get(edge.key)?.edge,
      attributes: edge.attributes,
      interaction,
      interactionStyles: runtime.interactionStyles
    })

    const anchorSource = renderNodes.get(edge.sourceKey)
    const anchorTarget = renderNodes.get(edge.targetKey)
    const anchors: ReturnType<typeof resolveEdgeAnchors> =
      runtime.edgeAnchors === null ||
      edgeProvenance.has(edge.key) ||
      anchorSource === undefined ||
      anchorTarget === undefined
        ? {}
        : resolveEdgeAnchors(runtime.edgeAnchors, {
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
    displayDetail: runtime.displayDecision,
    viewport: runtime.viewport,
    nodes,
    edges,
    labels: createRenderLabels(
      nodes,
      edges,
      runtime.theme,
      interaction,
      runtime.interactionStyles,
      styles,
      runtime.additionalLabels
    ).map((label) => {
      const layoutCenter = placements.get(String(label.id))
      return layoutCenter === undefined ? label : { ...label, layoutCenter }
    }),
    theme: runtime.theme,
    interaction,
    version: snapshot.sourceVersion,
    sourceVersion: snapshot.sourceVersion,
    ...(snapshot.view === undefined ? {} : { view: snapshot.view })
  })
  runtime.renderSnapshotCache = {
    view: snapshot,
    viewport: runtime.viewport,
    interaction: runtime.interaction,
    snapshot: renderSnapshot
  }
  return renderSnapshot
}

export interface PendingRender {
  handle: GraphEngineRenderHandle | null
  assigned: boolean
  readonly allowFrame: boolean
  readonly reasons: Set<GraphEngineRenderReason>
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

export const defaultRenderScheduler: GraphEngineRenderScheduler = {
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
