import { createGraphEngine } from '@graphspotlight/engine'
import {
  applyNodeDragPosition,
  applyRegionSelection,
  startNodeDrag,
  startPan,
  updateNodeDrag,
  updatePan,
  zoomViewportByWheel,
  type DragPointerId,
  type NodeDragState,
  type NodeDragStateUpdate,
  type PanPointerId,
  type PanState,
  type PanStateUpdate,
  type ViewportControlUpdate,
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
  type HighlightSource,
  type LassoPointerId,
  type RegionSelectionHits,
  type SelectionTarget,
  type SelectionStateUpdate,
  selectItem,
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
  worldToScreen,
  fitWorldRectangle,
  resolveGraphRegionLimits,
  type EdgeAutoPanOptions,
  type GraphRegionCaptureData,
  type GraphRegionCaptureOptions,
  type GraphRegionCaptureStart,
  type GraphRegionProposal,
  type GraphRegionSelection,
  type ResolvedGraphRegionLimits,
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

function summarizeHits({ nodeIds, edgeIds, checks }: RegionSelectionHits) {
  return { nodeIds, edgeIds, checks }
}

function selectionIds({
  selectedNodeIds,
  selectedEdgeIds
}: GraphRegionSelection) {
  return { selectedNodeIds, selectedEdgeIds }
}

function liveProposal({ kind, proposalId }: GraphRegionProposal) {
  return { kind, proposalId }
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
    selection: selectionIds(selection),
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
    shortage: boolean,
    retireProposal = false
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
    const limits: ResolvedGraphRegionLimits = resolveGraphRegionLimits(budgets)
    const constraints: RegionSelectionPolicy = {
      shape: 'rectangle',
      activation: 'background',
      startOnElement: true,
      operation,
      nodeMatch,
      nodeBounds: 'visual',
      nodes: true,
      edges: 'both-endpoints',
      limits
    }
    const policy = resolveRegionSelectionPolicy(constraints)
    const origin: LassoPointerId = 'left-side-query'
    const started = startLasso({
      pointerId: origin,
      screenPoint: start,
      viewport,
      mode: policy.shape
    })
    const { state } = updateLasso(started.state, {
      pointerId: origin,
      screenPoint: end,
      viewport
    })
    const regionId = ++gestureId
    const update: GraphRegionEvent = {
      regionId,
      phase: 'updated',
      state,
      viewport
    }
    overlay.update(update)
    const request: GraphRegionCaptureOptions = {
      includeNodeBounds: true,
      includeOffscreen: true,
      nodeBounds: policy.nodeBounds,
      limits
    }
    const opened: GraphRegionCaptureStart =
      engine.captureRegionSelection(request)
    if (!opened.ok) {
      onReport({ operation, reason: opened.reason })
      return
    }
    const capture = opened.context
    let invalidated: string | undefined
    const unobserve = capture.onInvalidated((reason) => {
      invalidated = reason
    })
    try {
      const data = capture.getData()
      if (!data || !capture.isCurrent())
        throw new RegionSelectionError(
          'scope-expired',
          'The selection no longer owns its geometry.'
        )
      const anchor: SelectionTarget = { type: 'node', nodeId: 'store' }
      const base = selectItem(createSelectionState(), anchor).state
      const hits = queryRegionSelection(state, data, policy)
      const update: SelectionStateUpdate = applyRegionSelection(
        base,
        hits,
        policy
      )
      const proposal = capture.prepareProposal(regionId)
      if (!proposal || !proposal.isCurrent())
        throw new RegionSelectionError(
          'scope-expired',
          'The selection can no longer be published.'
        )
      if (retireProposal) {
        const before = engine.getInteractionState().selectedNodeIds
        engine.store.addNode({ id: 'new-' + regionId, label: 'New source' })
        const current = proposal.isCurrent()
        onReport({
          operation: 'retire selection',
          proposal: liveProposal(proposal),
          retainedGeometry: capture.getData() !== null,
          current,
          invalidated,
          unchangedSelection:
            before.join(',') ===
            engine.getInteractionState().selectedNodeIds.join(',')
        })
        return
      }
      const source: HighlightSource = 'programmatic'
      const highlight = highlightExplicitTargets({
        highlightedNodeIds: update.state.selectedNodeIds,
        highlightedEdgeIds: update.state.selectedEdgeIds,
        source
      })
      engine.setInteractionState({
        ...update.state,
        highlightedNodeIds: highlight.highlightedNodeIds,
        highlightedEdgeIds: highlight.highlightedEdgeIds
      })
      onReport({
        package: interactionsPackageInfo,
        policy,
        captureReady: opened.ok,
        data: readCapture(data),
        hits: summarizeHits(hits),
        proposal: liveProposal(proposal),
        changed: update.changed,
        previousSelection: update.previousState.selectedNodeIds,
        selected: update.state,
        highlight
      })
    } catch (error) {
      if (!(error instanceof RegionSelectionError)) throw error
      onReport({ operation, code: error.code, message: error.message })
    } finally {
      capture.end('example complete')
      unobserve()
    }
  }

  function nudge() {
    const api = engine.store.getNode('api')
    if (!api?.position) return
    const viewport = engine.getViewport()
    const begin = worldToScreen(viewport, api.position)
    const pointerId: DragPointerId = 'accessible-nudge'
    const started = startNodeDrag({
      nodeId: api.id,
      nodePosition: api.position,
      viewport,
      pointerId,
      screenPoint: begin
    })
    const moved: NodeDragStateUpdate = updateNodeDrag(started.state, {
      pointerId,
      screenPoint: { x: begin.x + 28, y: begin.y + 14 },
      viewport
    })
    const read = ({
      pointerId,
      startScreenPoint,
      currentScreenPoint,
      startNodePosition,
      delta,
      viewportZoom
    }: NodeDragState) => ({
      pointerId,
      startScreenPoint,
      currentScreenPoint,
      startNodePosition,
      delta,
      viewportZoom
    })
    const publication = applyNodeDragPosition(engine.store, moved.state)
    onReport({
      operation: 'nudge service',
      movement: read(moved.state),
      previous: read(moved.previousState),
      currentPosition: engine.store.getNode(api.id)?.position,
      version: publication?.version
    })
  }

  function panAndZoom() {
    const viewport = engine.getViewport()
    const startScreenPoint = { x: viewport.width / 2, y: viewport.height / 2 }
    const pointerId: PanPointerId = 'keyboard-camera'
    const pan = startPan({ pointerId, screenPoint: startScreenPoint, viewport })
    const shifted: PanStateUpdate = updatePan(pan.state, {
      pointerId,
      screenPoint: { x: startScreenPoint.x + 32, y: startScreenPoint.y }
    })
    if (!shifted.viewport) return
    const read = ({ startScreenPoint, startViewport }: PanState) => ({
      startScreenPoint,
      startViewport
    })
    const wheel: ViewportControlUpdate = zoomViewportByWheel(shifted.viewport, {
      screenPoint: startScreenPoint,
      deltaY: -80
    })
    const applied = engine.setViewport(wheel.viewport)
    onReport({
      operation: 'pan and zoom',
      intent: read(shifted.state),
      beforePan: shifted.previousViewport?.center,
      afterPan: wheel.previousViewport.center,
      startingZoom: wheel.previousViewport.zoom,
      result: readViewport(applied)
    })
  }

  return {
    dispose,
    fit,
    constrain,
    moveToEdge,
    nudge,
    panAndZoom,
    selectionRegion,
    acceptsPointerFrom(target: EventTarget | null) {
      return isGraphInputTarget(host, target)
    },
    viewport: () => engine.getViewport()
  }
}
