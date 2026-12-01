import { createGraphEngine } from '@graphspotlight/engine'
import {
  applyRegionSelection,
  createGraphRegionOverlay,
  createSelectionState,
  highlightExplicitTargets,
  interactionsPackageInfo,
  isGraphGestureEscape,
  isGraphInputTarget,
  queryRegionSelection,
  RegionSelectionError,
  resolveRegionSelectionPolicy,
  startLasso,
  updateLasso,
  type GraphRegionEvent,
  type RegionNodeMatch,
  type RegionSelectionOperation,
  type RegionSelectionPolicy
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  DEFAULT_VIEWPORT_PADDING,
  clampViewportZoom,
  constrainViewportToBounds,
  createEdgeAutoPan,
  createViewport,
  createViewportConstraints,
  fitWorldRectangle,
  resolveGraphRegionLimits,
  type EdgeAutoPanOptions,
  type GraphRegionCaptureData,
  type GraphRegionLimits,
  type ScreenPoint,
  type ViewportState,
  type WorldRectangle
} from '@graphspotlight/renderer'

const area: WorldRectangle = { minX: -280, minY: -180, maxX: 280, maxY: 180 }
const selectedArea: WorldRectangle = {
  minX: -115,
  minY: -45,
  maxX: 50,
  maxY: 45
}

function readViewport({
  width,
  height,
  center,
  zoom,
  minZoom,
  maxZoom
}: ViewportState) {
  return { width, height, center, zoom, minZoom, maxZoom }
}

function readCapture({
  viewport,
  selection,
  nodes,
  edges,
  omissions,
  includesOffscreen
}: GraphRegionCaptureData) {
  return {
    viewport: readViewport(viewport),
    selection,
    nodes: nodes.map(({ id, key, point, bounds, kind }) => ({
      id,
      key,
      point,
      bounds,
      kind
    })),
    edges: edges.map(({ id, key, sourceKey, targetKey, kind }) => ({
      id,
      key,
      sourceKey,
      targetKey,
      kind
    })),
    omissions,
    includesOffscreen
  }
}

export function mountCameraRegion(
  host: HTMLElement,
  onReport: (result: unknown) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({
      width: 420,
      height: 240,
      minZoom: 0.4,
      maxZoom: 2
    }),
    graph: {
      nodes: [
        { id: 'api', position: { x: -100, y: 0 } },
        { id: 'worker', position: { x: -30, y: 0 } },
        { id: 'store', position: { x: 100, y: 0 } }
      ],
      edges: [
        { id: 'first', source: 'api', target: 'worker' },
        { id: 'second', source: 'worker', target: 'store' }
      ]
    }
  })
  engine.mount(host)
  const overlay = createGraphRegionOverlay(host)
  let gestureId = 0
  let frames = 0
  const constraints = createViewportConstraints({ panExtent: area })
  const autopan = createEdgeAutoPan(
    () => engine.getViewport(),
    (next) => {
      const current = engine.setViewport(next)
      onReport({
        operation: 'edge pan',
        frames: ++frames,
        viewport: readViewport(current)
      })
      return frames < 5
    }
  )

  const escape = (event: KeyboardEvent) => {
    if (isGraphGestureEscape(event)) {
      autopan.stop()
      overlay.update({
        regionId: ++gestureId,
        phase: 'cancelled',
        reason: 'escape'
      })
      onReport({
        operation: 'escape',
        viewport: readViewport(engine.getViewport())
      })
    }
  }
  host.addEventListener('keydown', escape)

  function dispose() {
    host.removeEventListener('keydown', escape)
    autopan.stop()
    overlay.dispose()
    engine.destroy()
  }

  function fit() {
    autopan.stop()
    const initial = engine.getViewport()
    const options = {
      padding: {
        ...DEFAULT_VIEWPORT_PADDING,
        left: 72,
        right: 8,
        top: 18,
        bottom: 18
      }
    }
    const calculated = fitWorldRectangle(initial, selectedArea, options)
    const applied = engine.zoomToRectangle(selectedArea, options)
    onReport({
      operation: 'fit left region',
      calculated: readViewport(calculated),
      applied: readViewport(applied)
    })
  }

  function constrain() {
    autopan.stop()
    engine.setViewportConstraints(constraints)
    const current = engine.getViewport()
    const zoom = clampViewportZoom({ ...current, zoom: 5 })
    const outside = { ...zoom, center: { x: 2000, y: -2000 } }
    const bounded = constrainViewportToBounds(outside, constraints.panExtent)
    const applied = engine.setViewport(outside)
    onReport({
      operation: 'constrain',
      bounded: readViewport(bounded),
      applied: readViewport(applied)
    })
  }

  function moveToEdge() {
    frames = 0
    const viewport = engine.getViewport()
    const options: EdgeAutoPanOptions = {
      edgeZonePx: 42,
      speedPxPerSecond: 180
    }
    autopan.update({ x: viewport.width - 2, y: viewport.height / 2 }, options)
  }

  function selectionRegion(
    start: ScreenPoint,
    end: ScreenPoint,
    operation: RegionSelectionOperation,
    nodeMatch: RegionNodeMatch,
    shortage: boolean
  ) {
    autopan.stop()
    const viewport = engine.getViewport()
    const budgets: GraphRegionLimits = {
      maxNodes: 12,
      maxEdges: 10,
      maxSelectionIds: shortage ? 1 : 14,
      maxPoints: 12,
      maxChecks: 400,
      maxSurfaceDimension: 1400
    }
    const limits = resolveGraphRegionLimits(budgets)
    const constraints: RegionSelectionPolicy = {
      shape: 'rectangle',
      activation: 'background',
      startOnElement: true,
      operation,
      nodeMatch,
      nodes: true,
      edges: 'both-endpoints',
      limits
    }
    const policy = resolveRegionSelectionPolicy(constraints)
    const started = startLasso({
      screenPoint: start,
      viewport,
      mode: policy.shape
    })
    const { state } = updateLasso(started.state, { screenPoint: end, viewport })
    const regionId = ++gestureId
    const update: GraphRegionEvent = {
      regionId,
      phase: 'updated',
      state,
      viewport
    }
    overlay.update(update)
    const opened = engine.captureRegionSelection({
      includeNodeBounds: true,
      includeOffscreen: true,
      limits
    })
    if (!opened.ok) {
      onReport({ operation, reason: opened.reason })
      return
    }
    const capture = opened.context
    try {
      const data = capture.getData()
      if (!data || !capture.isCurrent())
        throw new Error('Region scope expired.')
      const base = createSelectionState({ selectedNodeIds: ['store'] })
      const hits = queryRegionSelection(state, data, policy)
      const update = applyRegionSelection(base, hits, policy)
      const highlight = highlightExplicitTargets({
        highlightedNodeIds: update.state.selectedNodeIds,
        highlightedEdgeIds: update.state.selectedEdgeIds,
        source: 'programmatic'
      })
      engine.setInteractionState({
        ...update.state,
        highlightedNodeIds: highlight.highlightedNodeIds,
        highlightedEdgeIds: highlight.highlightedEdgeIds
      })
      onReport({
        package: interactionsPackageInfo,
        policy,
        data: readCapture(data),
        hits,
        changed: update.changed,
        selected: update.state,
        highlight
      })
    } catch (error) {
      if (!(error instanceof RegionSelectionError)) throw error
      onReport({ operation, code: error.code, message: error.message })
    } finally {
      capture.end('example complete')
    }
  }

  return {
    dispose,
    fit,
    constrain,
    moveToEdge,
    selectionRegion,
    acceptsPointerFrom(target: EventTarget | null) {
      return isGraphInputTarget(host, target)
    },
    viewport: () => engine.getViewport()
  }
}
