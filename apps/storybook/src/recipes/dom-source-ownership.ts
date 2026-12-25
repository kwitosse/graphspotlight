import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  isGraphGestureEscape,
  isGraphInputTarget,
  isGraphWheelTarget,
  tooltipEventFromPick,
  type GraphTooltipEvent,
  type GraphDomInputHandle,
  type GraphDomInputOptions,
  type GraphInputHost,
  type GraphInputPanLifecycleEvent,
  type GraphSourceUpdatePolicy
} from '@graphspotlight/interactions'
import { type GraphSourceUpdateResult } from '@graphspotlight/interactions/internal'
import {
  CanvasGraphRenderer,
  resolveGraphItemAnchor,
  worldToScreen,
  type GraphItemAnchor,
  type GraphItemAnchorResult,
  type GraphItemRef,
  type GraphRenderer,
  type GraphRenderFrame,
  type RenderSnapshot,
  type HtmlGraphLayer,
  type PickResult
} from '@graphspotlight/renderer'
import type { RawGraph } from '@graphspotlight/core'

export type DomSourceAction =
  | 'read'
  | 'preserve'
  | 'replace'
  | 'detach'
  | 'attach'
  | 'reset camera'
  | 'native menus'
  | 'toggle edge paint'

const initialGraph: RawGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', position: { x: -75, y: 0 } },
    { id: 'storage', label: 'Storage', position: { x: 86, y: 0 } }
  ],
  edges: [{ id: 'send', source: 'gateway', target: 'storage' }]
}

function describeAnchor(anchor: GraphItemAnchor | undefined) {
  if (anchor?.type === 'node') {
    const bounds = anchor.bounds
    return {
      type: anchor.type,
      bounds: {
        left: bounds.left,
        top: bounds.top,
        right: bounds.right,
        bottom: bounds.bottom
      }
    }
  }
  if (anchor?.type === 'edge')
    return {
      type: anchor.type,
      source: anchor.source,
      target: anchor.target,
      midpoint: anchor.midpoint
    }
}

function reportEdgeAnchor(
  result: GraphItemAnchorResult,
  legacyAnchor: () => GraphItemAnchor | undefined
) {
  switch (result.status) {
    case 'visible':
      return { status: result.status, anchor: describeAnchor(result.anchor) }
    case 'hidden':
      return { status: result.status }
    case 'unknown':
      return { status: result.status, anchor: describeAnchor(legacyAnchor()) }
  }
}

class ReportingCanvas extends CanvasGraphRenderer {
  onPaint?: () => void

  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(snapshot, frame)
    this.onPaint?.()
  }
}

export function mountDomSourceOwnership(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  const renderer = new ReportingCanvas()
  const engine = createGraphEngine({ graph: initialGraph, renderer })
  const inputHost: GraphInputHost = engine
  const geometry: GraphRenderer = renderer
  const inputRenderer = {
    pick: geometry.pick.bind(geometry),
    getItemAnchorResult: geometry.getItemAnchorResult?.bind(geometry)
  }
  let contextMenu:
    | {
        type: string
        trigger: string
        nativeType: string
        anchor?: ReturnType<typeof describeAnchor>
      }
    | undefined
  let hovered: PickResult | null = null
  let activity = 'ready'
  let nativeMenuTiming = false
  let edgePaintHidden = false
  let updateResult: GraphSourceUpdateResult | undefined
  let dragStatus: string | undefined
  let panEnded: string | undefined
  let panPhase: string | undefined
  let panReason: string | undefined
  let targetPolicy: { pointer: boolean; wheel: boolean } | undefined
  let escapeOwnedByGraph: boolean | undefined
  let refreshes = 0
  const zoomPhases: { phase: string; zoom: number }[] = []
  let layerControl: HTMLButtonElement | undefined

  function report() {
    const node = engine.store.getNode('gateway')
    const viewport = engine.getViewport()
    const state = engine.getInteractionState()
    const target: GraphItemRef | undefined =
      hovered?.type === 'node'
        ? { type: 'node', id: hovered.nodeId }
        : hovered?.type === 'edge'
          ? { type: 'edge', id: hovered.edgeId }
          : undefined
    const pickedAnchor =
      target && resolveGraphItemAnchor(geometry, target, viewport)
    const anchor =
      pickedAnchor?.status === 'visible' ? pickedAnchor.anchor : undefined
    const tooltip: GraphTooltipEvent | null = tooltipEventFromPick(
      hovered,
      viewport,
      { anchor }
    )
    const edge: GraphItemRef = { type: 'edge', id: 'send' }
    const edgeAnchor = reportEdgeAnchor(
      renderer.getItemAnchorResult(edge, undefined, viewport),
      () => renderer.getItemAnchor(edge, viewport)
    )
    publish({
      activity,
      updateResult,
      refreshes,
      viewport,
      position: node?.position,
      screenPoint: node?.position && worldToScreen(viewport, node.position),
      label: node?.label,
      dragging: state.draggingNodeId,
      dragStatus,
      panEnded,
      panPhase,
      panReason,
      targetPolicy,
      escapeOwnedByGraph,
      focused: host.ownerDocument.activeElement === host,
      focusedTarget: inputHost.pickFocused?.()?.type,
      contextMenu,
      tooltipAnchor: describeAnchor(tooltip?.anchor),
      edgeAnchorStatus: edgeAnchor.status,
      edgeAnchor: edgeAnchor.anchor,
      legacyEdgeAnchor: describeAnchor(
        geometry.getItemAnchor?.(edge, viewport)
      ),
      zoomPhases: zoomPhases.slice(-4)
    })
  }

  renderer.onPaint = report

  const layer: HtmlGraphLayer = {
    id: 'activity-controls',
    type: 'html',
    coordinates: 'screen',
    input: 'exclusive',
    wheel: 'graph',
    mount(root) {
      root.style.pointerEvents = 'none'
      const button = root.ownerDocument.createElement('button')
      button.type = 'button'
      button.textContent = 'Overlay control'
      Object.assign(button.style, {
        position: 'absolute',
        top: '8px',
        right: '8px',
        pointerEvents: 'auto'
      })
      button.addEventListener('click', () => {
        activity = 'overlay activation'
        report()
      })
      root.append(button)
      layerControl = button
    }
  }
  renderer.addLayer(layer)
  engine.mount(host)

  const getOptions = (): GraphDomInputOptions => ({
    initialGraph,
    focusOnPointerDown: true,
    rightButtonPan: true,
    contextMenuTiming: nativeMenuTiming ? 'native' : 'after-secondary-press',
    includeItemAnchor: true,
    contextMenuBlocked: () => dragStatus === 'started',
    cursorFeedback: true,
    onPanLifecycle(event: GraphInputPanLifecycleEvent) {
      switch (event.phase) {
        case 'started':
          panPhase = event.phase
          panReason = undefined
          break
        case 'completed':
          panPhase = event.phase
          break
        case 'cancelled':
          panPhase = event.phase
          panReason = event.reason
          break
      }
      report()
    },
    onContextMenu(event) {
      if (nativeMenuTiming && event.type === 'canvas:context-menu') return false
      contextMenu = {
        type: event.type,
        trigger: event.trigger,
        nativeType: event.nativeEvent.type,
        anchor: describeAnchor(event.anchor)
      }
      report()
      return true
    },
    onHoverChange(picked) {
      hovered = picked
      report()
    },
    onDeferredGraphUpdateError(error) {
      activity = error instanceof Error ? error.message : String(error)
      report()
    },
    policy: {
      dragGraphUpdate: 'defer',
      dragCancelBehavior: 'restore',
      modifiedClickSelection: 'toggle',
      wheelZoomDuringGesture: true,
      pinchZoomSensitivity: 0.006,
      middleButtonPan: true,
      doubleClickZoom: 1.5,
      doubleClickZoomDurationMs: 80,
      doubleClickZoomGraphUpdates: 'continue'
    },
    onCapture(pointerId, captured) {
      activity = captured ? 'capture ' + pointerId : 'release ' + pointerId
      report()
    },
    onDragLifecycle({ phase }) {
      dragStatus = phase
      report()
    },
    onPanCancel(reason) {
      panEnded = reason
      report()
    },
    onViewportChange: report,
    onDoubleClickZoomLifecycle({ phase, viewport }) {
      zoomPhases.push({ phase, zoom: viewport.zoom })
      report()
    }
  })
  let detach: GraphDomInputHandle | undefined
  let retired: GraphDomInputHandle | undefined
  function attach() {
    detach = attachGraphInput(host, engine, inputRenderer, getOptions())
    report()
  }
  function refresh(policy: GraphSourceUpdatePolicy) {
    const handle = detach ?? retired
    if (!handle) return
    refreshes++
    activity = policy + ' graph data'
    updateResult = handle.updateGraph(
      {
        ...initialGraph,
        nodes: initialGraph.nodes.map((node) =>
          node.id === 'gateway'
            ? { ...node, label: 'Gateway r' + refreshes }
            : node
        )
      },
      policy
    )
    report()
  }
  const observeKey = (event: KeyboardEvent) => {
    if (event.key === 'u' && event.target === host) {
      event.preventDefault()
      refresh('preserve')
    }
    if (event.key === 'Escape') {
      escapeOwnedByGraph = isGraphGestureEscape(event)
      report()
    }
  }
  host.addEventListener('keydown', observeKey, true)
  const unsubscribe = engine.on('graph:loaded', () => {
    activity = 'graph data published'
    report()
  })
  attach()
  return {
    update(action: DomSourceAction) {
      if (action === 'preserve' || action === 'replace') {
        refresh(action)
        return
      }
      activity = action
      if (action === 'read') {
        targetPolicy = {
          pointer: isGraphInputTarget(host, layerControl ?? null),
          wheel: isGraphWheelTarget(host, layerControl ?? null)
        }
      } else if (action === 'native menus') {
        nativeMenuTiming = true
        detach?.()
        attach()
      } else if (action === 'toggle edge paint') {
        edgePaintHidden = !edgePaintHidden
        engine.setStyleRules({
          edges: edgePaintHidden
            ? [{ id: 'hide-send', appearance: { edge: { opacity: 0 } } }]
            : []
        })
        engine.render()
      } else if (action === 'detach' && detach) {
        retired = detach
        detach()
        detach = undefined
      } else if (action === 'attach' && !detach) attach()
      else if (action === 'reset camera') {
        detach?.controller.cancelGesture('reset')
        engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
        engine.render()
      }
      report()
    },
    destroy() {
      renderer.onPaint = undefined
      detach?.()
      unsubscribe()
      host.removeEventListener('keydown', observeKey, true)
      engine.destroy()
    }
  }
}
