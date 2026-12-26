import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphInputController,
  createGraphRegionOverlay,
  isGraphGestureEscape,
  isGraphInputTarget,
  isGraphWheelTarget,
  type GraphInputPanLifecycleEvent,
  type GraphPointerInput
} from '@graphspotlight/interactions'
import { handleGraphPointerDown } from '@graphspotlight/interactions/internal'
import {
  CanvasGraphRenderer,
  createViewport,
  panBy
} from '@graphspotlight/renderer'

export function mountFocusedDiagramNavigation(
  surface: HTMLElement,
  publish: (state: unknown) => void
) {
  const view = surface.ownerDocument.defaultView!
  const events = new AbortController()
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'intake', label: 'Intake', position: { x: -64, y: -28 } },
        { id: 'review', label: 'Review', position: { x: 64, y: -28 } }
      ],
      edges: [
        { id: 'handoff', source: 'intake', target: 'review', directed: true }
      ]
    },
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    theme: { node: { radius: 20, fill: '#d8ece9' } }
  })
  engine.mount(surface)
  const regionOverlay = createGraphRegionOverlay(surface)

  let enabled = false
  let spaceHeld = false
  let spacePan: number | null = null
  let composing = false
  let lastPan: GraphInputPanLifecycleEvent | null = null
  const captured = new Set<number>()

  const focused = () => surface.ownerDocument.activeElement === surface
  const point = (event: MouseEvent) => {
    const box = surface.getBoundingClientRect()
    return {
      x: event.clientX - box.left - surface.clientLeft,
      y: event.clientY - box.top - surface.clientTop
    }
  }
  const pointer = (event: PointerEvent): GraphPointerInput => ({
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    button: event.button,
    buttons: event.buttons,
    isPrimary: event.isPrimary,
    point: point(event),
    allowed:
      !event.defaultPrevented && isGraphInputTarget(surface, event.target),
    nativeEvent: event
  })

  function report() {
    const { center, zoom } = engine.getViewport()
    publish({
      center,
      zoom,
      enabled,
      space: spacePan !== null ? 'panning' : spaceHeld ? 'armed' : 'idle',
      lastPan,
      selected: engine.getInteractionState().selectedNodeIds,
      nodes: engine
        .snapshot()
        .nodes.map(({ id, position }) => ({ id, position }))
    })
  }
  const controller = createGraphInputController(engine, renderer, {
    policy: () =>
      spacePan !== null
        ? {
            drag: false,
            click: false,
            selection: false,
            touchOwnership: 'page'
          }
        : {
            touchOwnership: 'page',
            regionSelection: { activation: 'shift', shape: 'rectangle' }
          },
    onRegionChange: (event) => regionOverlay.update(event),
    onViewportChange: report,
    onPanLifecycle(event) {
      lastPan = event
      report()
    },
    onCapture(id, ownsPointer) {
      if (ownsPointer) {
        captured.add(id)
        surface.setPointerCapture(id)
      } else {
        captured.delete(id)
        if (spacePan === id) spacePan = null
        if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
      }
    }
  })
  function cancelSpace(reason: string) {
    spaceHeld = false
    if (spacePan !== null) controller.cancelGesture(reason)
    report()
  }
  function down(event: PointerEvent) {
    const input = pointer(event)
    const wantsPan =
      enabled &&
      spaceHeld &&
      focused() &&
      captured.size === 0 &&
      input.allowed &&
      event.isPrimary &&
      event.pointerType === 'mouse' &&
      event.button === 0 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    if (wantsPan) spacePan = event.pointerId
    try {
      handleGraphPointerDown(surface, controller, input, () =>
        event.preventDefault()
      )
    } finally {
      if (wantsPan && !captured.has(event.pointerId)) spacePan = null
    }
    report()
  }
  function move(event: PointerEvent) {
    if (controller.pointerMove(pointer(event))) {
      if (captured.has(event.pointerId)) event.preventDefault()
      report()
    }
  }
  function up(event: PointerEvent) {
    if (controller.pointerUp(pointer(event))) event.preventDefault()
    report()
  }
  function cancel(event: PointerEvent) {
    controller.pointerCancel(event.pointerId)
    report()
  }
  function keyDown(event: KeyboardEvent) {
    if (event.target !== surface || !focused()) return
    if (isGraphGestureEscape(event)) {
      const armed = spaceHeld
      spaceHeld = false
      // The stock Escape reason is scoped to drag and region selection.
      const reason = spacePan === null ? 'escape' : 'space-pan-escape'
      if (controller.cancelGesture(reason) || armed) event.preventDefault()
      report()
      return
    }
    if (
      !enabled ||
      event.defaultPrevented ||
      event.key !== ' ' ||
      event.isComposing ||
      composing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return
    event.preventDefault()
    if (!spaceHeld) {
      spaceHeld = true
      report()
    }
  }
  function keyUp(event: KeyboardEvent) {
    if (event.key !== ' ' || !spaceHeld) return
    spaceHeld = false
    report()
  }

  function wheel(event: WheelEvent) {
    if (
      event.defaultPrevented ||
      !event.cancelable ||
      !isGraphWheelTarget(surface, event.target)
    )
      return
    if (enabled && (!focused() || composing || event.altKey || event.shiftKey))
      return
    const mode = event.deltaMode
    if (!enabled || event.ctrlKey || event.metaKey) {
      if (
        controller.wheel(point(event), event.deltaY, event.ctrlKey, {
          mode,
          pageHeight: surface.clientHeight
        })
      )
        event.preventDefault()
      return
    }
    if (captured.size > 0) return
    const x =
      event.deltaX * (mode === 1 ? 16 : mode === 2 ? surface.clientWidth : 1)
    const y =
      event.deltaY * (mode === 1 ? 16 : mode === 2 ? surface.clientHeight : 1)
    if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0))
      return
    engine.setViewport(panBy(engine.getViewport(), { x: -x, y: -y }))
    event.preventDefault()
    report()
  }

  const signal = events.signal
  surface.addEventListener('pointerdown', down, { signal })
  surface.addEventListener('pointermove', move, { signal })
  surface.addEventListener('pointerup', up, { signal })
  surface.addEventListener('pointercancel', cancel, { signal })
  surface.addEventListener('lostpointercapture', cancel, { signal })
  surface.addEventListener('pointerleave', controller.pointerLeave, { signal })
  surface.addEventListener('wheel', wheel, { signal, passive: false })
  surface.addEventListener('keydown', keyDown, { signal })
  surface.addEventListener(
    'blur',
    () => {
      composing = false
      cancelSpace('focus-lost')
    },
    { signal }
  )
  surface.addEventListener(
    'compositionstart',
    (event) => {
      if (event.target !== surface) return
      composing = true
      cancelSpace('composition')
    },
    { signal }
  )
  surface.addEventListener(
    'compositionend',
    (event) => {
      if (event.target === surface) composing = false
    },
    { signal }
  )
  view.addEventListener('keyup', keyUp, { signal, capture: true })
  view.addEventListener(
    'blur',
    () => {
      composing = false
      cancelSpace('focus-lost')
    },
    { signal }
  )
  report()

  return {
    setEnabled(value: boolean) {
      enabled = value
      if (!enabled) cancelSpace('mode-disabled')
      else report()
    },
    destroy() {
      events.abort()
      try {
        controller.dispose()
      } finally {
        regionOverlay.dispose()
        engine.destroy()
      }
    }
  }
}
