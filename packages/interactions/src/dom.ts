import type { GraphId, Point } from '@graphora/core'
import type {
  GraphRenderer,
  InteractionRenderState,
  ViewportState
} from '@graphora/renderer'
import {
  DEFAULT_NODE_DRAG_STATE,
  DEFAULT_PAN_STATE,
  startNodeDrag,
  updateNodeDrag,
  startPan,
  updatePan,
  zoomViewportByWheel,
  isClickWithinDragThreshold
} from './index.js'

/** Structural bridge: the input package does not depend on the engine. */
export interface GraphInputHost {
  getViewport(): ViewportState
  setViewport(viewport: ViewportState): unknown
  getInteractionState(): InteractionRenderState
  setInteractionState(state: InteractionRenderState): unknown
  store: { updateNodePosition(id: GraphId, position: Point): unknown }
}

/** Attach primary-pointer hover/select/drag/pan and non-passive wheel zoom.
 * Call the returned disposer before destroying the host or removing the surface.
 */
export function attachGraphInput<NodeData, EdgeData>(
  surface: HTMLElement,
  host: GraphInputHost,
  renderer: Pick<GraphRenderer<NodeData, EdgeData>, 'pick'>,
  options: {
    onClick?: (pick: ReturnType<typeof renderer.pick>) => void
    onDragEnd?: () => void
  } = {}
): () => void {
  let pointer: number | null = null
  let start: Point | null = null
  let drag = DEFAULT_NODE_DRAG_STATE
  let pan = DEFAULT_PAN_STATE
  const previousTouchAction = surface.style.touchAction
  surface.style.touchAction = 'none'
  const point = (event: MouseEvent) => {
    const box = surface.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const sync = (state: Partial<InteractionRenderState>) =>
    host.setInteractionState({ ...host.getInteractionState(), ...state })
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || pointer !== null) return
    if (
      event.target !== surface &&
      !(event.target instanceof HTMLCanvasElement)
    )
      return
    pointer = event.pointerId
    start = point(event)
    const picked = renderer.pick(start)
    if (picked?.type === 'node') {
      drag = startNodeDrag({
        nodeId: picked.nodeId,
        nodePosition: picked.node.position,
        screenPoint: start,
        viewport: host.getViewport(),
        pointerId: pointer
      }).state
      sync({ draggingNodeId: picked.nodeId })
    } else {
      pan = startPan({
        screenPoint: start,
        viewport: host.getViewport(),
        pointerId: pointer
      }).state
    }
    surface.setPointerCapture(pointer)
    event.preventDefault()
  }
  const move = (event: PointerEvent) => {
    if (pointer !== null && pointer !== event.pointerId) return
    const next = point(event)
    if (drag.draggingNodeId !== null) {
      drag = updateNodeDrag(drag, {
        screenPoint: next,
        viewport: host.getViewport(),
        pointerId: pointer
      }).state
      if (drag.currentNodePosition)
        host.store.updateNodePosition(
          drag.draggingNodeId!,
          drag.currentNodePosition
        )
    } else if (pointer !== null) {
      pan = updatePan(pan, { screenPoint: next, pointerId: pointer }).state
      if (pan.currentViewport) host.setViewport(pan.currentViewport)
    } else {
      const picked = renderer.pick(next)
      sync({
        hoveredNodeId: picked?.type === 'node' ? picked.nodeId : null,
        hoveredEdgeId: picked?.type === 'edge' ? picked.edgeId : null
      })
    }
  }
  const cancel = () => {
    const previous = pointer
    pointer = null
    start = null
    drag = DEFAULT_NODE_DRAG_STATE
    pan = DEFAULT_PAN_STATE
    sync({ draggingNodeId: null, hoveredNodeId: null, hoveredEdgeId: null })
    if (previous !== null && surface.hasPointerCapture(previous))
      surface.releasePointerCapture(previous)
  }
  const up = (event: PointerEvent) => {
    if (pointer !== event.pointerId) return
    const click =
      start !== null && isClickWithinDragThreshold(start, point(event))
    const wasDrag = drag.draggingNodeId !== null
    cancel()
    if (click) {
      const picked = renderer.pick(point(event))
      sync({
        selectedNodeIds: picked?.type === 'node' ? [picked.nodeId] : [],
        selectedEdgeIds: picked?.type === 'edge' ? [picked.edgeId] : []
      })
      options.onClick?.(picked)
    } else if (wasDrag) options.onDragEnd?.()
  }
  const interrupted = (event: PointerEvent) => {
    if (pointer === event.pointerId) cancel()
  }
  const leave = () => {
    if (pointer === null) sync({ hoveredNodeId: null, hoveredEdgeId: null })
  }
  const wheel = (event: WheelEvent) => {
    if (pointer !== null) return
    event.preventDefault()
    const deltaY =
      event.deltaY *
      (event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? surface.clientHeight
          : 1)
    host.setViewport(
      zoomViewportByWheel(host.getViewport(), {
        screenPoint: point(event),
        deltaY
      }).viewport
    )
  }
  surface.addEventListener('pointerdown', down)
  surface.addEventListener('pointermove', move)
  surface.addEventListener('pointerup', up)
  surface.addEventListener('pointercancel', interrupted)
  surface.addEventListener('lostpointercapture', interrupted)
  surface.addEventListener('pointerleave', leave)
  surface.addEventListener('wheel', wheel, { passive: false })
  return () => {
    surface.removeEventListener('pointerdown', down)
    surface.removeEventListener('pointermove', move)
    surface.removeEventListener('pointerup', up)
    surface.removeEventListener('pointercancel', interrupted)
    surface.removeEventListener('lostpointercapture', interrupted)
    surface.removeEventListener('pointerleave', leave)
    surface.removeEventListener('wheel', wheel)
    cancel()
    surface.style.touchAction = previousTouchAction
  }
}
