import {
  createGraphEngine,
  type GraphNodeDragGroupMember,
  type GraphNodeDragGroupMove,
  type GraphNodeDragGroupOptions,
  type GraphNodeDragGroupStart,
  type GraphNodeDragGroupState
} from '@graphspotlight/engine'
import {
  createGraphInputController,
  createGraphRegionOverlay,
  isGraphGestureEscape,
  isGraphInputTarget,
  resolveRegionSelectionPolicy,
  type GraphInputDragEvent,
  type GraphInputHost,
  type GraphInputPolicy,
  type GraphPointerInput
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  graphScreenPoint
} from '@graphspotlight/renderer'

function readableInput(input: GraphPointerInput) {
  const {
    pointerId,
    point,
    pointerType,
    button,
    buttons,
    isPrimary,
    allowed,
    nativeEvent,
    shiftKey,
    altKey,
    ctrlKey,
    metaKey
  } = input
  return {
    pointerId,
    point,
    pointerType,
    button,
    buttons,
    isPrimary,
    allowed,
    nativeType: nativeEvent?.type,
    shiftKey,
    altKey,
    ctrlKey,
    metaKey
  }
}

type Service = { service: string }

function groupMember({
  id,
  initialPosition,
  position
}: GraphNodeDragGroupMember) {
  return { id, initialPosition, position }
}

function groupState({ members, delta, reason }: GraphNodeDragGroupState) {
  return { members: members.map(groupMember), delta, reason }
}

function movement({
  nodeId,
  data,
  position,
  previousPosition,
  input,
  group
}: GraphInputDragEvent) {
  return {
    nodeId,
    data,
    position,
    previousPosition,
    input: readableInput(input),
    group
  }
}

export function mountPointerPolicy(
  host: HTMLElement,
  display: (value: unknown) => void
) {
  host.style.touchAction = 'none'
  const renderer = new CanvasGraphRenderer<Service>()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          data: { service: 'ingress' },
          position: { x: -92, y: 0 }
        },
        {
          id: 'storage',
          label: 'Storage',
          data: { service: 'archive' },
          position: { x: 92, y: 0 }
        }
      ],
      edges: [{ id: 'link', source: 'gateway', target: 'storage' }]
    },
    viewport: createViewport({
      width: 500,
      height: 240,
      minZoom: 0.5,
      maxZoom: 2.5
    }),
    theme: { node: { radius: 23, fill: '#d6e4fb' } }
  })
  engine.mount(host)
  const regionPolicy = resolveRegionSelectionPolicy({
    activation: 'shift',
    shape: 'rectangle',
    operation: 'add',
    nodeMatch: 'touching',
    nodes: true,
    edges: 'both-endpoints',
    startOnElement: false,
    limits: { maxNodes: 12, maxEdges: 12 }
  })
  const overlay = createGraphRegionOverlay(host)
  let constrained = false
  let active = true
  const events: unknown[] = []
  function announce(type: string, payload?: unknown) {
    if (!active) return
    events.push({ type, payload })
    if (events.length > 22) events.shift()
    const { width, height, zoom, center } = engine.getViewport()
    const {
      activation,
      edges,
      limits,
      nodeMatch,
      nodes,
      operation,
      startOnElement
    } = regionPolicy
    display({
      events: [...events],
      viewport: { width, height, zoom, center },
      positions: engine
        .snapshot()
        .nodes.map(({ id, position }) => ({ id, position })),
      selection: engine.getInteractionState().selectedNodeIds,
      configuredRegion: {
        activation,
        edges,
        limits,
        nodeMatch,
        nodes,
        operation,
        startOnElement
      }
    })
  }

  const native: GraphInputHost<Service> = engine
  const interactive: GraphInputHost<Service> = {
    getViewport: () => engine.getViewport(),
    setViewport: (viewport) => engine.setViewport(viewport),
    setZoomViewport: (viewport) => {
      if (native.setZoomViewport) return native.setZoomViewport(viewport)
      return native.setViewport(viewport)
    },
    getInteractionState: () => engine.getInteractionState(),
    setInteractionState: (state) => engine.setInteractionState(state),
    canDragNode: (id) => engine.canDragNode(id),
    pick: (point) => engine.pick(point),
    pickAll: (point) => engine.pickAll(point),
    store: {
      updateNodePosition: (id, point) =>
        engine.store.updateNodePosition(id, point)
    },
    captureRegionSelection: (options) =>
      native.captureRegionSelection?.(options) ?? {
        ok: false,
        reason: 'unavailable'
      },
    startNodeDragGroup(
      options: GraphNodeDragGroupOptions
    ): GraphNodeDragGroupStart {
      const { maxDragNodes, maxDragSelectionIds, maxDragViewNodes } = options
      const result = engine.startNodeDragGroup(options)
      if (!result.ok) {
        announce('group refused', {
          accepted: result.ok,
          reason: result.reason
        })
        return result
      }
      const { session } = result
      const off = session.onEnd((state) => {
        off()
        announce('group ended', groupState(state))
      })
      announce('group accepted', {
        maxDragNodes,
        maxDragSelectionIds,
        maxDragViewNodes
      })
      return {
        ok: true,
        session: {
          ...session,
          move(delta) {
            const moved: GraphNodeDragGroupMove = session.move(delta)
            announce('group moved', groupState(moved.state))
            return moved
          }
        }
      }
    }
  }
  if (native.animateViewport) {
    interactive.animateViewport = (target, options) => {
      announce('camera animation', {
        durationMs: options.durationMs,
        easing: options.easing,
        graphUpdates: options.graphUpdates
      })
      const animation = native.animateViewport!(target, options)
      void animation.finished.then((result) =>
        announce('camera settled', result.status)
      )
      return { cancel: () => animation.cancel(), finished: animation.finished }
    }
  }
  const controller = createGraphInputController(
    interactive,
    { pick: (point) => renderer.pick(point) },
    {
      surface: host,
      policy: (): GraphInputPolicy => ({
        hover: true,
        click: true,
        selection: true,
        drag: true,
        dragGraphUpdate: 'cancel',
        pan: true,
        zoom: true,
        dragThresholdPx: 5,
        longPressMs: 260,
        modifiedClickSelection: 'toggle',
        wheelZoomSensitivity: 0.005,
        wheelZoomDuringGesture: true,
        wheelLineHeightPx: 18,
        wheelLineStepFactor: 1.2,
        pinchZoomSensitivity: 0.01,
        middleButtonPan: true,
        doubleClickZoom: 1.35,
        doubleClickZoomDurationMs: 80,
        doubleClickZoomGraphUpdates: 'continue',
        edgeAutoPan: { edgeZonePx: 20, speedPxPerSecond: 100 },
        dragSelectedNodes: true,
        maxDragNodes: constrained ? 1 : 6,
        maxDragSelectionIds: 6,
        maxDragViewNodes: 24,
        touch: true,
        touchOwnership: 'graph',
        regionSelection: regionPolicy
      }),
      onCapture(pointerId, captured) {
        if (captured) host.setPointerCapture(pointerId)
        else if (host.hasPointerCapture(pointerId))
          host.releasePointerCapture(pointerId)
        announce('capture', { pointerId, captured })
      },
      onClick(pick, input) {
        announce('click', { kind: pick?.type, input: readableInput(input) })
      },
      onHoverChange(pick) {
        announce('hover', { kind: pick?.type ?? 'none' })
      },
      onViewportChange(viewport) {
        announce('viewport callback', {
          zoom: viewport.zoom,
          center: viewport.center
        })
      },
      onDragStart(event) {
        announce('drag start', movement(event))
      },
      onDrag(event) {
        announce('drag move', movement(event))
      },
      onDragEnd(event) {
        announce('drag end', {
          ...movement(event),
          cancelReason: event.cancelReason
        })
      },
      onDragLifecycle(event) {
        announce('drag lifecycle', {
          phase: event.phase,
          reason: event.phase === 'cancelled' ? event.reason : undefined,
          zoom: event.viewport.zoom,
          move: movement(event)
        })
      },
      onDragGroupReject(reason) {
        announce('group rejected', { reason })
      },
      onPanCancel(reason) {
        announce('pan cancelled', { reason })
      },
      onLongPress(pick, input) {
        announce('long press', {
          kind: pick?.type,
          input: readableInput(input)
        })
      },
      selectionControlled: true,
      onSelectionChange(selection, proposal) {
        announce('selection callback', {
          selection: {
            selectedNodeIds: selection.selectedNodeIds,
            selectedEdgeIds: selection.selectedEdgeIds
          },
          proposal
        })
      },
      onRegionChange(event) {
        overlay.update(event)
        announce('region', {
          id: event.regionId,
          phase: event.phase,
          checks: event.checks,
          nodeHits: event.nodeHits,
          edgeHits: event.edgeHits,
          proposal: event.proposal,
          proposalSent: event.proposalSent,
          selection: event.selection,
          outcome: event.selectionOutcome
        })
      }
    }
  )

  const options = { signal: new AbortController() }
  const listenerOptions = { signal: options.signal.signal }
  function point(event: MouseEvent) {
    // Also right when the page scales the graph with CSS.
    return graphScreenPoint(host, {
      clientX: event.clientX,
      clientY: event.clientY
    })
  }
  function pointer(event: PointerEvent): GraphPointerInput {
    return {
      point: point(event),
      pointerId: event.pointerId,
      buttons: event.buttons,
      button: event.button,
      pointerType: event.pointerType,
      isPrimary: event.isPrimary,
      allowed: isGraphInputTarget(host, event.target),
      nativeEvent: event,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey
    }
  }
  host.addEventListener(
    'pointerdown',
    (event) => {
      if (controller.pointerDown(pointer(event))) event.preventDefault()
    },
    listenerOptions
  )
  host.addEventListener(
    'pointermove',
    (event) => {
      if (controller.pointerMove(pointer(event))) event.preventDefault()
    },
    listenerOptions
  )
  host.addEventListener(
    'pointerup',
    (event) => {
      if (controller.pointerUp(pointer(event))) event.preventDefault()
    },
    listenerOptions
  )
  host.addEventListener(
    'pointerleave',
    () => controller.pointerLeave(),
    listenerOptions
  )
  host.addEventListener(
    'pointercancel',
    (event) => controller.pointerCancel(event.pointerId),
    listenerOptions
  )
  host.addEventListener(
    'lostpointercapture',
    (event) =>
      controller.pointerCancel(event.pointerId, 'lost-pointer-capture'),
    listenerOptions
  )
  host.addEventListener(
    'dblclick',
    (event) => {
      if (controller.doubleClick(point(event), event.shiftKey))
        event.preventDefault()
    },
    listenerOptions
  )
  host.addEventListener(
    'wheel',
    (event) => {
      const mode = event.deltaMode
      if (
        controller.wheel(point(event), event.deltaY, event.ctrlKey, {
          mode,
          pageHeight: host.clientHeight
        })
      )
        event.preventDefault()
    },
    { ...listenerOptions, passive: false }
  )
  host.addEventListener(
    'keydown',
    (event) => {
      if (isGraphGestureEscape(event) && controller.cancelGesture('escape'))
        event.preventDefault()
      if (event.key === 'r') {
        const carriedIds = controller.deferGraphUpdate({
          node: (id) => id === 'gateway',
          edge: () => false
        })
        announce('source update request', { carriedIds })
      }
    },
    listenerOptions
  )
  announce('ready')
  return {
    selectGroup(limit: boolean) {
      constrained = limit
      engine.setInteractionState({ selectedNodeIds: ['gateway', 'storage'] })
      announce('group selected', { constrained })
    },
    destroy() {
      active = false
      options.signal.abort()
      controller.dispose({ hostDestroyed: false })
      overlay.dispose()
      engine.destroy()
    }
  }
}
