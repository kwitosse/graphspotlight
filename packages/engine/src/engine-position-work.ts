import type { EngineState } from './engine-state.js'
import type {
  LayoutResult,
  SimulationSource,
  LayoutNodePosition
} from '@graphspotlight/layouts'
import {
  type GraphEngineLayoutAnimationOptions,
  type GraphEngineViewportAnimationOptions,
  GraphLayoutOwnershipError
} from './engine-options.js'
import {
  type GraphAnimationHandle,
  createAnimationController
} from './animation.js'
import {
  applyLayoutResult,
  validateLayoutResultForView,
  validateResultProvenance,
  validateGeometryAwareBounds,
  validateLayoutNodePosition,
  clearLayoutArtifacts
} from './engine-layout-artifacts.js'
import { validateLayoutArtifacts } from './layout-artifacts.js'
import { assertActive, emitLifecycle } from './engine-lifecycle-events.js'
import {
  fitViewportAfterLayout,
  constrainCamera,
  sameRegionViewport
} from './engine-camera.js'
import type {
  ViewportPartial,
  ViewportState,
  GraphRegionCaptureOptions,
  GraphRegionCaptureStart,
  GraphRegionNode,
  GraphRegionEdge,
  GraphGroupDragOptions,
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupStart,
  RenderSnapshot
} from '@graphspotlight/renderer'
import {
  setViewport as updateViewport,
  mergeInteractionRenderState,
  worldToScreen,
  resolveGraphRegionLimits
} from '@graphspotlight/renderer/internal'
import {
  sameViewIdentity,
  cancelActiveLayoutRuns,
  cancelLayoutRun
} from './engine-layout.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import {
  type GraphSimulationOptions,
  type GraphSimulationHandle,
  type SimulationController,
  createSimulationController,
  type GraphSimulationProgress,
  type GraphSimulationResult
} from './simulation.js'
import { finishViewRefresh } from './engine-view.js'
import { cameraBetween } from './layout-transition.js'
import { createRegionContext } from './region-context.js'
import {
  createRenderSnapshot,
  createPresentationSnapshot
} from './engine-render-snapshot.js'
import { groupMemberIds } from './grouped-view.js'
import { dragGroupLimits, createNodeDragGroup } from './node-drag-group.js'

export function animateLayoutResult<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: LayoutResult,
  options: GraphEngineLayoutAnimationOptions = {}
): GraphAnimationHandle {
  assertActive(runtime)
  if (
    options.cameraUpdates !== undefined &&
    options.cameraUpdates !== 'cancel' &&
    options.cameraUpdates !== 'continue-layout'
  )
    throw new TypeError('Invalid layout animation cameraUpdates policy.')
  const target = structuredClone(result)
  validateLayoutResultForView(target, runtime.engine.viewSnapshot())
  validateLayoutArtifacts(
    target,
    runtime.engine.viewSnapshot(),
    runtime.layoutGeometry
  )
  validateResultProvenance(target, runtime.layoutGeometry)
  validateGeometryAwareBounds(target, runtime.engine.viewSnapshot())
  if (options.fromPositions !== undefined)
    validateLayoutResultForView(
      { positions: options.fromPositions, bounds: null },
      runtime.engine.viewSnapshot()
    )
  const viewport = fitViewportAfterLayout(
    runtime,
    runtime.viewport,
    target,
    options
  )
  return startAnimation(runtime, target, viewport, options)
}

export function animateViewport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  target: Pick<ViewportPartial, 'center' | 'zoom' | 'minZoom' | 'maxZoom'>,
  options: GraphEngineViewportAnimationOptions = {}
): GraphAnimationHandle {
  assertActive(runtime)
  if (
    options.graphUpdates !== undefined &&
    !['cancel', 'continue'].includes(options.graphUpdates)
  )
    throw new TypeError('Invalid camera animation graphUpdates policy.')
  if (
    options.useTargetZoomLimits !== undefined &&
    typeof options.useTargetZoomLimits !== 'boolean'
  )
    throw new TypeError('useTargetZoomLimits must be a boolean.')
  const useLimits =
    options.useTargetZoomLimits ?? runtime.fitViewportTargets.has(target)
  return startAnimation(
    runtime,
    null,
    updateViewport(runtime.viewport, {
      center: target.center,
      zoom: target.zoom,
      ...(useLimits ? { minZoom: target.minZoom, maxZoom: target.maxZoom } : {})
    }),
    options,
    options.graphUpdates === 'continue',
    useLimits
  )
}

export function startAnimation<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  target: LayoutResult | null,
  viewport: ViewportState,
  options: GraphEngineLayoutAnimationOptions,
  continueOnGraphUpdates = false,
  useTargetZoomLimits = false
): GraphAnimationHandle {
  let cameraIntent = ++runtime.viewportGeneration
  let ownsCamera = true
  const continueLayout =
    target !== null && options.cameraUpdates === 'continue-layout'
  viewport = constrainCamera(runtime, viewport)
  const owner =
    target === null
      ? runtime.positionOwnerSequence
      : ++runtime.positionOwnerSequence
  runtime.simulation?.cancel('animation-started')
  runtime.animation?.cancel()
  if (target !== null) cancelActiveLayoutRuns(runtime, 'superseded')
  assertActive(runtime)
  if (
    owner !== runtime.positionOwnerSequence ||
    cameraIntent !== runtime.viewportGeneration
  )
    throw new Error('Animation start was superseded reentrantly.')
  const source = runtime.engine.viewSnapshot()
  const geometryGeneration = runtime.layoutGeometryGeneration
  const styleGeometryRevision = runtime.styleGeometryRevision
  const positionWorkCurrent = () => {
    const view = runtime.viewRuntime.getState()
    return (
      owner === runtime.positionOwnerSequence &&
      geometryGeneration === runtime.layoutGeometryGeneration &&
      styleGeometryRevision === runtime.styleGeometryRevision &&
      runtime.engine.store.getVersion() === source.sourceVersion &&
      view.status === 'current' &&
      sameViewIdentity(view.snapshot.view, source.view)
    )
  }
  const initialViewport = runtime.viewport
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
      return start.x !== position.position.x || start.y !== position.position.y
    }) === true
  const releaseAnimationMotion = (): void => {
    const release = releaseMotion
    releaseMotion = undefined
    release?.()
  }
  const detach = (): void => {
    runtime.animation = null
    runtime.layoutCameraTakeover = null
    runtime.cameraAnimationActive = false
    runtime.cameraAnimationContinuesOnGraphUpdates = false
    runtime.animationPositions = null
    runtime.renderSnapshotCache = null
  }
  const clear = (schedule = true): void => {
    releaseAnimationMotion()
    if (runtime.animation !== controller) return
    detach()
    invalidateRegion(runtime, 'positions-changed')
    if (!runtime.destroyed && schedule)
      scheduleRenderIfMounted(runtime, 'layout')
  }
  const controller = createAnimationController(options, {
    frame: (progress, final) => {
      const state = runtime.viewRuntime.getState()
      if (
        runtime.destroyed ||
        runtime.animation !== controller ||
        cameraIntent !== runtime.viewportGeneration ||
        (continueLayout && !positionWorkCurrent()) ||
        state.status !== 'current' ||
        (!continueOnGraphUpdates &&
          (state.snapshot.sourceVersion !== source.sourceVersion ||
            !sameViewIdentity(state.snapshot.view, source.view)))
      ) {
        controller.cancel()
        return
      }
      // Publish the opted-in end position and camera together, after cleanup.
      if (continueLayout && final) {
        if (runtime.mounted) runtime.engine.render()
        return
      }
      if (hasMovement && progress > 0 && progress < 1 && !releaseMotion)
        releaseMotion = runtime.engine.acquireMotion(
          target === null ? 'camera-animation' : 'layout-animation'
        )
      if (
        runtime.animation !== controller ||
        cameraIntent !== runtime.viewportGeneration ||
        (continueLayout && !positionWorkCurrent())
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
        runtime.animationPositions = new Map(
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
      if (ownsCamera) {
        const { center, zoom } =
          target === null
            ? {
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
              }
            : cameraBetween(initialViewport, viewport, progress)
        runtime.viewport = constrainCamera(
          runtime,
          updateViewport(runtime.viewport, {
            center,
            zoom,
            ...(useTargetZoomLimits
              ? {
                  minZoom:
                    progress === 1
                      ? viewport.minZoom
                      : Math.min(initialViewport.minZoom, zoom),
                  maxZoom:
                    progress === 1
                      ? viewport.maxZoom
                      : Math.max(initialViewport.maxZoom, zoom)
                }
              : {})
          })
        )
      }
      runtime.renderSnapshotCache = null
      invalidateRegion(runtime, 'position-frame')
      if (runtime.mounted) runtime.engine.render()
    },
    complete: (seal): void | false => {
      if (!continueLayout) {
        seal()
        clear(false)
        if (target !== null) runtime.engine.applyLayoutResult(target)
        return
      }
      const mountOwner = runtime.mountOwner
      const publicationCurrent = () =>
        !runtime.destroyed &&
        runtime.animation === controller &&
        runtime.mountOwner === mountOwner &&
        cameraIntent === runtime.viewportGeneration &&
        positionWorkCurrent()
      releaseAnimationMotion()
      if (!publicationCurrent()) return false
      invalidateRegion(runtime, 'positions-changed')
      if (!publicationCurrent()) return false
      if (
        applyLayoutResult(
          runtime,
          target,
          {},
          {
            current: publicationCurrent,
            commit: () => {
              seal()
              detach()
              return ownsCamera ? viewport : runtime.viewport
            }
          }
        ) === null
      )
        return false
    },
    cancel: () => clear()
  })
  runtime.animation = controller
  runtime.layoutCameraTakeover = continueLayout
    ? (generation) => {
        cameraIntent = generation
        ownsCamera = false
      }
    : null
  runtime.cameraAnimationActive = target === null
  runtime.cameraAnimationContinuesOnGraphUpdates = continueOnGraphUpdates
  controller.start()
  return controller
}

export function startSimulation<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  source: SimulationSource<NodeData, EdgeData>,
  options: GraphSimulationOptions = {}
): GraphSimulationHandle {
  assertActive(runtime)
  if (
    !source ||
    typeof source.name !== 'string' ||
    typeof source.createSession !== 'function'
  )
    throw new TypeError('Invalid simulation source.')
  if (options.preview !== undefined && typeof options.preview !== 'boolean')
    throw new TypeError('Simulation preview must be a boolean.')
  const preview = options.preview !== false
  if (preview && (!runtime.mounted || !runtime.renderer))
    throw new Error(
      'Simulation preview requires a mounted renderer; choose preview:false for headless execution.'
    )
  const fixedIds = new Set(
    [...(options.fixedNodeIds ?? []), ...(options.controlledNodeIds ?? [])].map(
      (id) => {
        if (
          typeof id !== 'string' &&
          (typeof id !== 'number' || !Number.isFinite(id))
        )
          throw new TypeError(
            'Simulation pin IDs must be strings or finite numbers.'
          )
        return String(id)
      }
    )
  )
  const owner = ++runtime.positionOwnerSequence
  runtime.simulation?.cancel('superseded')
  runtime.animation?.cancel()
  cancelActiveLayoutRuns(runtime, 'superseded')
  assertActive(runtime)
  if (owner !== runtime.positionOwnerSequence)
    throw new Error('Simulation start was superseded reentrantly.')
  const snapshot = runtime.engine.viewSnapshot()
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
  const generation = runtime.layoutGeometryGeneration
  const geometry =
    runtime.layoutGeometry ?? runtime.engine.createLayoutGeometry()
  const runId = ++runtime.layoutRunSequence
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
      runtime.engine.store.getVersion() >= commitState.expected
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
      isPinned: (key) => runtime.pins.has(key),
      get hasPins() {
        return runtime.pins.ids.length > 0
      },
      valid: () => {
        const state = runtime.viewRuntime.getState()
        return (
          !runtime.destroyed &&
          (!preview || runtime.mounted) &&
          runtime.simulation === controller &&
          runtime.engine.store.getVersion() === snapshot.sourceVersion &&
          runtime.layoutGeometryGeneration === generation &&
          state.status === 'current' &&
          sameViewIdentity(state.snapshot.view, snapshot.view)
        )
      },
      publish: (frame, moving) => {
        if (!preview) return
        if (moving && !releaseMotion) {
          const acquired = runtime.engine.acquireMotion('simulation')
          if (runtime.simulation !== controller) {
            acquired()
            return
          }
          releaseMotion = acquired
        }
        if (runtime.simulation !== controller) return
        runtime.simulationPositions = new Map(
          frame.positions.map((node) => [node.key, node.position])
        )
        runtime.renderSnapshotCache = null
        invalidateRegion(runtime, 'position-frame')
        if (runtime.mounted) runtime.engine.render()
      },
      clear: () => {
        if (runtime.simulation !== controller) return
        runtime.simulationPositions = null
        // The shared input controller observes this ownership boundary before
        // accepting another move/up from a pointer held across stop/cancel.
        if (runtime.interaction.draggingNodeId !== null)
          runtime.interaction = mergeInteractionRenderState({
            ...runtime.interaction,
            draggingNodeId: null
          })
        runtime.renderSnapshotCache = null
        invalidateRegion(runtime, 'positions-changed')
        if (!runtime.destroyed) scheduleRenderIfMounted(runtime, 'layout')
      },
      releaseMotion: release,
      commitState: readCommit,
      commit: (frame) => {
        const result: LayoutResult = {
          positions: frame.positions.filter((node) => !locked.has(node.key)),
          bounds: null
        }
        runtime.simulationCommit = commitState
        runtime.simulationApplyingResult = result
        try {
          runtime.engine.applyLayoutResult(result)
        } catch (error) {
          // Core observers run after publication and can prevent graph:changed.
          // Refresh from actual state; never restore the captured source snapshot.
          if (
            !runtime.destroyed &&
            runtime.engine.viewSnapshot().sourceVersion !==
              runtime.engine.store.getVersion()
          ) {
            runtime.layoutGeometry = null
            runtime.layoutGeometryGeneration++
            clearLayoutArtifacts(runtime)
            const refreshed = runtime.viewRuntime.refresh(
              runtime.engine.store.snapshot()
            )
            finishViewRefresh(runtime, 'source', refreshed)
          }
          throw error
        } finally {
          if (runtime.simulationCommit === commitState)
            runtime.simulationCommit = null
          if (runtime.simulationApplyingResult === result)
            runtime.simulationApplyingResult = null
        }
      },
      event: (type, value) => {
        const base = {
          runId,
          simulationName: source.name,
          snapshotVersion: snapshot.sourceVersion
        }
        if (type === 'started')
          emitLifecycle(runtime, { type: 'simulation:started', ...base })
        else if (type === 'progress')
          emitLifecycle(runtime, {
            type: 'simulation:progress',
            ...base,
            progress: value as GraphSimulationProgress
          })
        else {
          if (runtime.simulation === controller) runtime.simulation = null
          runtime.nodeDragGroup?.isCurrent()
          emitLifecycle(runtime, {
            type: 'simulation:terminal',
            ...base,
            result: value as GraphSimulationResult
          })
        }
      }
    }
  )
  runtime.simulationPreview = preview
  runtime.simulation = controller
  controller.start()
  return controller
}

export function captureRegionSelection<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphRegionCaptureOptions = {}
): GraphRegionCaptureStart {
  assertActive(runtime)
  if (runtime.regionBlocked) return { ok: false, reason: 'unmounted' }
  const limits = resolveGraphRegionLimits(options.limits),
    owner = ++runtime.regionOwner
  runtime.regionScope?.end('replaced')
  if (runtime.regionOwner !== owner) return { ok: false, reason: 'superseded' }
  const generation = runtime.regionGeneration,
    sourceVersion = runtime.engine.store.getVersion(),
    viewRevision = runtime.nodeDragViewRevision,
    viewport = runtime.viewport
  if (
    viewport.width <= 0 ||
    viewport.height <= 0 ||
    viewport.width > limits.maxSurfaceDimension ||
    viewport.height > limits.maxSurfaceDimension
  )
    return { ok: false, reason: 'surface-budget' }
  if (
    runtime.interaction.selectedNodeIds.length +
      runtime.interaction.selectedEdgeIds.length >
    limits.maxSelectionIds
  )
    return { ok: false, reason: 'selection-budget' }
  const state = runtime.viewRuntime.getState()
  if (
    state.status !== 'current' ||
    state.snapshot.sourceVersion !== sourceVersion
  )
    return { ok: false, reason: 'stale-view' }
  const view = runtime.engine.viewSnapshot()
  if (
    view.nodes.length > limits.maxNodes ||
    view.edges.length > limits.maxEdges
  )
    return { ok: false, reason: 'capture-budget' }
  const snapshot = createRenderSnapshot(runtime)
  const renderer = runtime.renderer
  const regionSnapshot =
    options.includeNodeBounds &&
    options.nodeBounds === 'visual' &&
    (renderer?.getCustomNodeSelectionBounds || renderer?.getCustomNodeBounds)
      ? createPresentationSnapshot(runtime, view)
      : undefined
  const regionBounds = regionSnapshot
    ? renderer?.getCustomNodeSelectionBounds?.(regionSnapshot)
    : undefined
  const visualBounds = regionSnapshot
    ? renderer?.getCustomNodeBounds?.(regionSnapshot)
    : undefined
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
    const bounds = options.includeNodeBounds
      ? (regionBounds?.get(node.key) ??
        visualBounds?.get(node.key) ??
        Object.freeze({
          minX: point.x - (node.size.width * viewport.zoom) / 2,
          maxX: point.x + (node.size.width * viewport.zoom) / 2,
          minY: point.y - (node.size.height * viewport.zoom) / 2,
          maxY: point.y + (node.size.height * viewport.zoom) / 2
        }))
      : undefined
    if (
      !options.includeOffscreen &&
      ((bounds?.maxX ?? point.x) < 0 ||
        (bounds?.maxY ?? point.y) < 0 ||
        (bounds?.minX ?? point.x) > viewport.width ||
        (bounds?.minY ?? point.y) > viewport.height)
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
        ...(bounds ? { bounds } : {}),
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
    !runtime.destroyed &&
    runtime.regionOwner === owner &&
    runtime.regionGeneration === generation &&
    runtime.engine.store.getVersion() === sourceVersion &&
    runtime.nodeDragViewRevision === viewRevision &&
    sameRegionViewport(viewport, runtime.viewport) &&
    runtime.viewRuntime.getState().status === 'current' &&
    runtime.viewRuntime.snapshot().view?.id === viewId &&
    runtime.viewRuntime.snapshot().view?.version === viewVersion
  if (!valid()) return { ok: false, reason: 'owner-changed' }
  const context = createRegionContext(
    Object.freeze({
      viewport,
      selection: Object.freeze({
        selectedNodeIds: Object.freeze([
          ...runtime.interaction.selectedNodeIds
        ]),
        selectedEdgeIds: Object.freeze([...runtime.interaction.selectedEdgeIds])
      }),
      nodes: Object.freeze(nodes),
      edges: Object.freeze(edges),
      omissions: Object.freeze(omissions),
      ...(options.includeOffscreen ? { includesOffscreen: true } : {})
    }),
    {
      valid,
      release: (context) => {
        if (runtime.regionScope === context) runtime.regionScope = null
      }
    }
  )
  runtime.regionScope = context
  return { ok: true, context }
}

export function invalidateRegion<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: string
): void {
  runtime.regionGeneration++
  runtime.regionScope?.end(reason)
}

export function publishWithRegionInvalidation<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: string,
  publish: () => void
): void {
  const previous = runtime.regionScope
  runtime.regionGeneration++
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

export function startNodeDragGroup<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphNodeDragGroupOptions
): GraphNodeDragGroupStart {
  return startDrag(runtime, options)
}

/** Starts a drag of all nodes in a view group. */
export function startGroupDrag<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { groupId, maxDragViewNodes }: GraphGroupDragOptions
): GraphNodeDragGroupStart {
  assertActive(runtime)
  const { grouping } = runtime.viewRuntime.getConfiguration()
  if (!grouping?.groups.some(({ id }) => id === groupId))
    return { ok: false, reason: 'unknown-group' }
  return startDrag(
    runtime,
    {
      selectedNodeIds: groupMemberIds(grouping, groupId),
      ...(maxDragViewNodes !== undefined && { maxDragViewNodes })
    },
    groupId
  )
}

function startDrag<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: Parameters<typeof createNodeDragGroup>[1],
  groupId?: string
): GraphNodeDragGroupStart {
  assertActive(runtime)
  options = { ...options }
  let { anchorId } = options

  dragGroupLimits(options)
  if (runtime.simulation && !runtime.simulationPreview)
    return { ok: false, reason: 'simulation-preview-disabled' }
  const owner = ++runtime.nodeDragSequence
  runtime.nodeDragGroup?.end('replaced')
  const simulation = runtime.simulation,
    styles = runtime.styleRules,
    viewRevision = runtime.nodeDragViewRevision
  let frozen = false,
    positionOwner = runtime.positionOwnerSequence
  const valid = () =>
    !runtime.destroyed &&
    runtime.nodeDragSequence === owner &&
    runtime.simulation === simulation &&
    runtime.styleRules === styles &&
    runtime.nodeDragViewRevision === viewRevision &&
    runtime.positionOwnerSequence === positionOwner &&
    (!frozen ||
      (runtime.interaction.draggingNodeId !== null &&
        String(runtime.interaction.draggingNodeId) === String(anchorId)))
  const result = createNodeDragGroup(
    {
      snapshot: () => createRenderSnapshot(runtime),
      sourceVersion: () => runtime.engine.store.getVersion(),
      sourceKey: (key, index) => {
        const provenance = runtime.engine.viewSnapshot().provenance.nodes[index]
        return (
          provenance?.kind === 'source' &&
          provenance.visibleKey === key &&
          runtime.engine.store.getNode(key) !== undefined
        )
      },
      sourceNode: (key) => runtime.engine.store.getNode(key),
      canDrag: (id) => runtime.engine.canDragNode(id),
      selection: () => runtime.interaction.selectedNodeIds,
      valid,
      freeze: (anchor) => {
        anchorId = anchor
        runtime.engine.setInteractionState({
          ...runtime.interaction,
          draggingNodeId: anchor
        })
        frozen = true
        positionOwner = runtime.positionOwnerSequence
      },
      acquire: (session) => {
        if (!valid()) return false
        runtime.nodeDragGroup = session
        return true
      },
      release: (session) => {
        if (runtime.nodeDragGroup !== session) return
        runtime.nodeDragGroup = null
        if (runtime.simulation === simulation) simulation?.endDrag()
        if (
          runtime.interaction.draggingNodeId !== null &&
          String(runtime.interaction.draggingNodeId) === String(anchorId)
        )
          runtime.engine.setInteractionState({
            ...runtime.interaction,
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
        const previousExpectedDrag = runtime.expectedDragPositionVersion
        runtime.expectedDragPositionVersion =
          runtime.engine.store.getVersion() + 1
        try {
          runtime.engine.store.updateNodePositions(
            members.map((member) => ({
              id: member.id,
              position: member.position
            }))
          )
        } finally {
          runtime.expectedDragPositionVersion = previousExpectedDrag
        }
        return true
      }
    },
    options,
    // A simulation only knows the nodes on screen.
    groupId === undefined
      ? undefined
      : { id: groupId, movesHidden: simulation === null }
  )
  if (
    !result.ok &&
    frozen &&
    runtime.nodeDragSequence === owner &&
    runtime.nodeDragGroup === null &&
    runtime.interaction.draggingNodeId !== null &&
    String(runtime.interaction.draggingNodeId) === String(anchorId)
  )
    runtime.engine.setInteractionState({
      ...runtime.interaction,
      draggingNodeId: null
    })
  return result
}

export function cancelPositionWork<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): number {
  assertActive(runtime)
  runtime.positionWorkCancellation++
  const owner = ++runtime.positionOwnerSequence
  const layoutIntent = runtime.layoutRequestIntent
  const runs = [...runtime.activeLayoutRuns.values()]
  const simulation = runtime.simulation
  const animation = runtime.animation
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
      attempt(() => cancelLayoutRun(runtime, run, 'cancelled'))
  }
  attempt(() => simulation?.cancel('superseded'))
  attempt(() => animation?.cancel())
  if (errors.length)
    throw new AggregateError(errors, 'Position work cancellation failed.')
  assertActive(runtime)
  if (runtime.positionOwnerSequence !== owner)
    throw new GraphLayoutOwnershipError(owner, runtime.positionOwnerSequence)
  if (runtime.layoutRequestIntent !== layoutIntent)
    throw new Error(
      'Position work cancellation was superseded by a newer layout request.'
    )
  return owner
}

export function simulationGeometryToken(snapshot: RenderSnapshot): string {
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
      label.style.backgroundInsets?.top,
      label.style.backgroundInsets?.right,
      label.style.backgroundInsets?.bottom,
      label.style.backgroundInsets?.left,
      label.style.visible
    ])
  ])
}
