import type { GraphId, Point } from '@graphora/core'
import {
  screenToWorld,
  setViewport,
  type PickResult,
  type LabelHit,
  type InteractionRenderState,
  type ViewportState
} from '@graphora/renderer'
import {
  DEFAULT_NODE_DRAG_STATE,
  DEFAULT_PAN_STATE,
  startNodeDrag,
  updateNodeDrag,
  startPan,
  updatePan,
  zoomViewportByWheel
} from './index.js'
import { sameLabelHit } from './label-hit.js'

export interface GraphInputPolicy {
  readonly hover?: boolean
  readonly click?: boolean
  readonly selection?: boolean
  readonly drag?: boolean
  readonly pan?: boolean
  readonly zoom?: boolean
  readonly touch?: boolean
  readonly touchOwnership?: 'graph' | 'page'
  readonly dragThresholdPx?: number
  readonly longPressMs?: number
}
export interface GraphPointerInput {
  readonly pointerId: number
  readonly point: Readonly<Point>
  readonly pointerType?: string
  readonly button?: number
  readonly isPrimary?: boolean
  readonly allowed?: boolean
  readonly nativeEvent?: PointerEvent
}
export interface GraphInputHost<N = unknown, E = unknown> {
  getViewport(): ViewportState
  setViewport(viewport: ViewportState): unknown
  getInteractionState(): InteractionRenderState
  setInteractionState(state: InteractionRenderState): unknown
  pick?(point: Readonly<Point>): PickResult<N, E> | null
  canDragNode?(id: GraphId): boolean
  updateNodePosition?(id: GraphId, position: Point): unknown
  store: { updateNodePosition(id: GraphId, position: Point): unknown }
  /** Optional owner-scoped display motion; each returned release is independent. */
  acquireMotion?(reason: string): () => void
}
export interface GraphInputDragEvent<N = unknown> {
  readonly nodeId: GraphId
  readonly data: N | undefined
  readonly position: Readonly<Point>
  readonly previousPosition: Readonly<Point> | null
  readonly input: GraphPointerInput
}
export interface GraphInputControllerOptions<N = unknown, E = unknown> {
  readonly policy?: GraphInputPolicy | (() => GraphInputPolicy)
  readonly onCapture?: (pointerId: number, captured: boolean) => void
  readonly onClick?: (
    pick: PickResult<N, E> | null,
    input: GraphPointerInput
  ) => void
  readonly onSelectionChange?: (selection: {
    readonly selectedNodeIds: readonly GraphId[]
    readonly selectedEdgeIds: readonly GraphId[]
  }) => void
  readonly onHoverChange?: (pick: PickResult<N, E> | null) => void
  readonly onViewportChange?: (viewport: ViewportState) => void
  readonly onDragStart?: (event: GraphInputDragEvent<N>) => void
  readonly onDrag?: (event: GraphInputDragEvent<N>) => void
  readonly onDragEnd?: (event: GraphInputDragEvent<N>) => void
  readonly onLongPress?: (
    pick: PickResult<N, E> | null,
    input: GraphPointerInput
  ) => void
}
export interface GraphInputController {
  pointerDown(input: GraphPointerInput): boolean
  pointerMove(input: GraphPointerInput): boolean
  pointerUp(input: GraphPointerInput): boolean
  pointerCancel(pointerId?: number): void
  pointerLeave(): void
  wheel(point: Readonly<Point>, deltaY: number): boolean
  dispose(): void
}

/** One pointer state machine, shared by native DOM and React adapters. */
export function createGraphInputController<N, E>(
  host: GraphInputHost<N, E>,
  renderer: { pick(point: Readonly<Point>): PickResult<N, E> | null },
  options: GraphInputControllerOptions<N, E> = {}
): GraphInputController {
  const pointers = new Map<number, GraphPointerInput>()
  let disposed = false,
    start: Readonly<Point> | null = null,
    suppressClick = false,
    longPressed = false
  let drag = DEFAULT_NODE_DRAG_STATE,
    pan = DEFAULT_PAN_STATE
  let dragData: N | undefined
  let pinch: {
    viewport: ViewportState
    midpoint: Readonly<Point>
    anchor: Readonly<Point>
    distance: number
  } | null = null
  let longPress: ReturnType<typeof setTimeout> | null = null
  let releaseGesture: (() => void) | undefined
  let releaseWheel: (() => void) | undefined
  let wheelIdle: ReturnType<typeof setTimeout> | null = null
  const endGestureMotion = (): void => {
    const release = releaseGesture
    releaseGesture = undefined
    release?.()
  }
  const endWheelMotion = (): void => {
    if (wheelIdle !== null) clearTimeout(wheelIdle)
    wheelIdle = null
    const release = releaseWheel
    releaseWheel = undefined
    release?.()
  }
  const beginGestureMotion = (reason: string): void => {
    releaseGesture ??= host.acquireMotion?.(reason)
  }
  const viewportChanged = (next: ViewportState): boolean => {
    const previous = host.getViewport()
    return (
      previous.zoom !== next.zoom ||
      previous.center.x !== next.center.x ||
      previous.center.y !== next.center.y
    )
  }
  let hoverLabel: LabelHit | undefined
  const policy = (): Required<GraphInputPolicy> => {
    const source =
      typeof options.policy === 'function'
        ? options.policy()
        : (options.policy ?? {})
    const result = {
      hover: true,
      click: true,
      selection: true,
      drag: true,
      pan: true,
      zoom: true,
      touch: true,
      touchOwnership: 'graph' as const,
      dragThresholdPx: 4,
      longPressMs: 500,
      ...source
    }
    if (
      !['graph', 'page'].includes(result.touchOwnership) ||
      !Number.isFinite(result.dragThresholdPx) ||
      result.dragThresholdPx < 0 ||
      !Number.isFinite(result.longPressMs) ||
      result.longPressMs < 0
    )
      throw new Error('Invalid graph pointer policy.')
    return result
  }
  policy()
  const pick = (point: Readonly<Point>) =>
    host.pick === undefined ? renderer.pick(point) : host.pick(point)
  const sync = (state: Partial<InteractionRenderState>) =>
    host.setInteractionState({ ...host.getInteractionState(), ...state })
  const viewport = (next: ViewportState, reason = 'pan'): void => {
    if (viewportChanged(next)) beginGestureMotion(reason)
    host.setViewport(next)
    options.onViewportChange?.(host.getViewport())
  }
  const clearTimer = (): void => {
    if (longPress !== null) clearTimeout(longPress)
    longPress = null
  }
  const dragEvent = (
    input: GraphPointerInput,
    previous: Readonly<Point> | null
  ): GraphInputDragEvent<N> | null =>
    drag.draggingNodeId === null || drag.currentNodePosition === null
      ? null
      : {
          nodeId: drag.draggingNodeId,
          data: dragData,
          position: drag.currentNodePosition,
          previousPosition: previous,
          input
        }
  const endDrag = (input: GraphPointerInput): void => {
    const event = dragEvent(input, drag.startNodePosition)
    drag = DEFAULT_NODE_DRAG_STATE
    sync({ draggingNodeId: null })
    if (event !== null) options.onDragEnd?.(event)
  }
  const cancel = (): void => {
    endGestureMotion()
    clearTimer()
    const ids = [...pointers.keys()]
    pointers.clear()
    start = null
    pinch = null
    drag = DEFAULT_NODE_DRAG_STATE
    pan = DEFAULT_PAN_STATE
    suppressClick = true
    longPressed = false
    const previousHover = host.getInteractionState()
    const hadLabel = hoverLabel !== undefined
    hoverLabel = undefined
    sync({ draggingNodeId: null, hoveredNodeId: null, hoveredEdgeId: null })
    if (
      !disposed &&
      (previousHover.hoveredNodeId !== null ||
        previousHover.hoveredEdgeId !== null ||
        hadLabel)
    )
      options.onHoverChange?.(null)
    for (const id of ids) options.onCapture?.(id, false)
  }
  const beginPan = (input: GraphPointerInput): void => {
    // Freeze a host-owned camera animation before establishing a grab origin.
    host.setViewport(host.getViewport())
    pan = startPan({
      pointerId: input.pointerId,
      screenPoint: input.point,
      viewport: host.getViewport()
    }).state
  }
  const canTouch = (input: GraphPointerInput, p: Required<GraphInputPolicy>) =>
    input.pointerType !== 'touch' || (p.touch && p.touchOwnership === 'graph')
  const controller: GraphInputController = {
    pointerDown(input) {
      if (disposed || input.allowed === false) return false
      const p = policy()
      if (
        !canTouch(input, p) ||
        (input.button ?? 0) !== 0 ||
        (!p.drag &&
          !p.pan &&
          !p.click &&
          !p.selection &&
          !(
            input.pointerType === 'touch' &&
            options.onLongPress !== undefined &&
            p.longPressMs > 0
          ) &&
          !(input.pointerType === 'touch' && p.zoom))
      )
        return false
      if (pointers.has(input.pointerId) || pointers.size >= 2) return false
      if (pointers.size === 1) {
        const first = [...pointers.values()][0]
        if (
          first.pointerType !== 'touch' ||
          input.pointerType !== 'touch' ||
          (!p.pan && !p.zoom)
        )
          return false
        clearTimer()
        endDrag(first)
        if (disposed || !pointers.has(first.pointerId)) return false
        pan = DEFAULT_PAN_STATE
        suppressClick = true
        longPressed = false
        pointers.set(input.pointerId, input)
        host.setViewport(host.getViewport())
        const midpoint = {
            x: (first.point.x + input.point.x) / 2,
            y: (first.point.y + input.point.y) / 2
          },
          current = host.getViewport()
        pinch = {
          viewport: current,
          midpoint,
          anchor: screenToWorld(current, midpoint),
          distance: Math.max(
            1,
            Math.hypot(
              first.point.x - input.point.x,
              first.point.y - input.point.y
            )
          )
        }
        options.onCapture?.(input.pointerId, true)
        return true
      }
      if (input.isPrimary === false) return false
      pointers.set(input.pointerId, input)
      start = input.point
      suppressClick = false
      longPressed = false
      const picked = pick(input.point)
      const synthetic = (picked as { provenance?: { kind: string } } | null)
        ?.provenance?.kind
      if (
        picked?.type === 'node' &&
        p.drag &&
        (host.canDragNode?.(picked.nodeId) ?? true) &&
        (synthetic === undefined || synthetic === 'source')
      ) {
        drag = startNodeDrag({
          nodeId: picked.nodeId,
          nodePosition: picked.node.position,
          screenPoint: input.point,
          viewport: host.getViewport(),
          pointerId: input.pointerId
        }).state
        dragData = picked.node.data
        sync({ draggingNodeId: picked.nodeId })
        if (host.getInteractionState().draggingNodeId !== picked.nodeId) {
          cancel()
          return false
        }
        const event = dragEvent(input, null)
        if (event !== null) options.onDragStart?.(event)
      } else if (p.pan) beginPan(input)
      if (input.pointerType === 'touch') {
        const previous = host.getInteractionState()
        const hadLabel = hoverLabel !== undefined
        hoverLabel = undefined
        sync({ hoveredNodeId: null, hoveredEdgeId: null })
        if (
          previous.hoveredNodeId !== null ||
          previous.hoveredEdgeId !== null ||
          hadLabel
        )
          options.onHoverChange?.(null)
      }
      if (disposed || !pointers.has(input.pointerId)) return false
      options.onCapture?.(input.pointerId, true)
      if (
        input.pointerType === 'touch' &&
        options.onLongPress !== undefined &&
        p.longPressMs > 0
      ) {
        longPress = setTimeout(() => {
          longPress = null
          if (disposed || pointers.size !== 1 || suppressClick) return
          suppressClick = true
          longPressed = true
          endDrag(input)
          pan = DEFAULT_PAN_STATE
          if (!disposed) options.onLongPress?.(pick(input.point), input)
        }, p.longPressMs)
      }
      return true
    },
    pointerMove(input) {
      if (disposed) return false
      const p = policy(),
        tracked = pointers.has(input.pointerId)
      if (tracked && !canTouch(input, p)) {
        cancel()
        return false
      }
      if (
        tracked &&
        drag.draggingNodeId !== null &&
        host.getInteractionState().draggingNodeId !== drag.draggingNodeId
      ) {
        cancel()
        return false
      }
      if (!tracked) {
        if (
          pointers.size === 0 &&
          p.hover &&
          input.pointerType !== 'touch' &&
          input.allowed !== false
        ) {
          const picked = pick(input.point),
            current = host.getInteractionState(),
            node = picked?.type === 'node' ? picked.nodeId : null,
            edge = picked?.type === 'edge' ? picked.edgeId : null,
            label =
              picked?.type === 'node' || picked?.type === 'edge'
                ? picked.label
                : undefined,
            labelChanged = !sameLabelHit(hoverLabel, label)
          hoverLabel = label
          const ownerChanged =
            node !== current.hoveredNodeId || edge !== current.hoveredEdgeId
          if (ownerChanged || labelChanged) {
            if (ownerChanged) sync({ hoveredNodeId: node, hoveredEdgeId: edge })
            options.onHoverChange?.(picked)
          }
        }
        return false
      }
      pointers.set(input.pointerId, input)
      if (pinch !== null) {
        const [a, b] = [...pointers.values()]
        const midpoint = {
            x: (a.point.x + b.point.x) / 2,
            y: (a.point.y + b.point.y) / 2
          },
          distance = Math.max(
            1,
            Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y)
          )
        const zoomed = setViewport(pinch.viewport, {
          zoom: p.zoom
            ? (pinch.viewport.zoom * distance) / pinch.distance
            : pinch.viewport.zoom
        })
        const anchorPoint = p.pan ? midpoint : pinch.midpoint
        viewport(
          setViewport(zoomed, {
            center: {
              x:
                pinch.anchor.x -
                (anchorPoint.x - zoomed.width / 2) / zoomed.zoom,
              y:
                pinch.anchor.y -
                (anchorPoint.y - zoomed.height / 2) / zoomed.zoom
            }
          }),
          'pinch'
        )
        return true
      }
      const moved =
        start !== null &&
        Math.hypot(input.point.x - start.x, input.point.y - start.y) >
          p.dragThresholdPx
      if (moved) {
        clearTimer()
        suppressClick = true
      }
      if (longPressed) return true
      if (input.pointerType === 'touch' && !moved) return true
      if (drag.draggingNodeId !== null && p.drag) {
        const previous = drag.currentNodePosition
        drag = updateNodeDrag(drag, {
          screenPoint: input.point,
          viewport: host.getViewport(),
          pointerId: input.pointerId
        }).state
        if (drag.currentNodePosition !== null) {
          if (
            previous !== null &&
            (previous.x !== drag.currentNodePosition.x ||
              previous.y !== drag.currentNodePosition.y)
          )
            beginGestureMotion('drag')
          if (host.updateNodePosition)
            host.updateNodePosition(
              drag.draggingNodeId!,
              drag.currentNodePosition
            )
          else
            host.store.updateNodePosition(
              drag.draggingNodeId!,
              drag.currentNodePosition
            )
        }
        const event = dragEvent(input, previous)
        if (event !== null) options.onDrag?.(event)
      } else if (p.pan && pan.startViewport !== null) {
        pan = updatePan(pan, {
          screenPoint: input.point,
          pointerId: input.pointerId
        }).state
        if (pan.currentViewport !== null) viewport(pan.currentViewport)
      }
      return true
    },
    pointerUp(input) {
      if (disposed || !pointers.has(input.pointerId)) return false
      if (
        drag.draggingNodeId !== null &&
        host.getInteractionState().draggingNodeId !== drag.draggingNodeId
      ) {
        cancel()
        return false
      }
      const p = policy(),
        wasPinch = pinch !== null
      endGestureMotion()
      pointers.delete(input.pointerId)
      options.onCapture?.(input.pointerId, false)
      clearTimer()
      if (wasPinch) {
        pinch = null
        suppressClick = true
        const remaining = [...pointers.values()][0]
        if (remaining !== undefined && p.pan) beginPan(remaining)
        start = remaining?.point ?? null
        return true
      }
      const click =
        !suppressClick &&
        start !== null &&
        Math.hypot(start.x - input.point.x, start.y - input.point.y) <=
          p.dragThresholdPx
      endDrag(input)
      pan = DEFAULT_PAN_STATE
      start = null
      if (click && !disposed) {
        const picked = pick(input.point)
        if (p.click && picked !== null && picked.type !== 'miss')
          options.onClick?.(picked, input)
        if (
          p.selection &&
          !disposed &&
          picked !== null &&
          picked.type !== 'miss'
        ) {
          const selection = {
            selectedNodeIds: picked?.type === 'node' ? [picked.nodeId] : [],
            selectedEdgeIds: picked?.type === 'edge' ? [picked.edgeId] : []
          }
          if (options.onSelectionChange) options.onSelectionChange(selection)
          else sync(selection)
        }
      }
      return true
    },
    pointerCancel(pointerId) {
      if (
        !disposed &&
        pointers.size > 0 &&
        (pointerId === undefined || pointers.has(pointerId))
      )
        cancel()
    },
    pointerLeave() {
      if (!disposed && pointers.size === 0) {
        const state = host.getInteractionState()
        const hadLabel = hoverLabel !== undefined
        hoverLabel = undefined
        sync({ hoveredNodeId: null, hoveredEdgeId: null })
        if (
          state.hoveredNodeId !== null ||
          state.hoveredEdgeId !== null ||
          hadLabel
        )
          options.onHoverChange?.(null)
      }
    },
    wheel(point, deltaY) {
      if (disposed || pointers.size > 0 || !policy().zoom) return false
      const next = zoomViewportByWheel(host.getViewport(), {
        screenPoint: point,
        deltaY
      }).viewport
      if (viewportChanged(next)) {
        releaseWheel ??= host.acquireMotion?.('wheel')
        if (wheelIdle !== null) clearTimeout(wheelIdle)
        wheelIdle = setTimeout(endWheelMotion, 120)
      }
      host.setViewport(next)
      options.onViewportChange?.(host.getViewport())
      return true
    },
    dispose() {
      if (disposed) return
      disposed = true
      try {
        endWheelMotion()
      } finally {
        cancel()
      }
    }
  }
  // Exceptions from user callbacks/hosts must not strand an owned motion handle.
  for (const name of [
    'pointerDown',
    'pointerMove',
    'pointerUp',
    'pointerCancel',
    'pointerLeave',
    'wheel',
    'dispose'
  ] as const) {
    const method = controller[name] as (...args: unknown[]) => unknown
    Object.assign(controller, {
      [name]: (...args: unknown[]) => {
        try {
          return method(...args)
        } catch (error) {
          const errors = [error]
          for (const release of [endGestureMotion, endWheelMotion]) {
            try {
              release()
            } catch (cleanupError) {
              errors.push(cleanupError)
            }
          }
          if (errors.length > 1)
            throw new AggregateError(
              errors,
              'Graph input and motion cleanup failed.'
            )
          throw error
        }
      }
    })
  }
  return controller
}
