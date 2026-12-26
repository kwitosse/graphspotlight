import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  clickEventFromPick,
  contextMenuEventFromPick,
  createGraphInputController,
  isGraphInputTarget,
  hoverTargetFromPick,
  matchKeyboardShortcut,
  tooltipEventFromPick,
  type CanvasTooltipEvent,
  type EdgeClickEvent,
  type GraphClickEvent,
  type GraphTooltipEvent,
  type HoverTarget,
  type KeyboardInput,
  type KeyboardShortcut,
  type TooltipEventBase,
  type GraphInputDragLifecycleEvent,
  type GraphInputHost,
  type GraphPointerInput
} from '@graphspotlight/interactions'
import {
  createGraphSourceUpdates,
  handleGraphPointerDown,
  type GraphSourceUpdateHost,
  type GraphSourceUpdateOptions,
  type GraphSourceUpdateResult,
  type GraphSourceUpdates
} from '@graphspotlight/interactions/internal'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'

type Service = { owner: string }
type Connection = { channel: string }
type Graph = RawGraph<Service, Connection>
const keyboard: KeyboardShortcut[] = [
  {
    key: 'u',
    command: 'queue',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    preventDefault: true
  },
  { key: 'x', command: 'discard', preventDefault: true },
  { key: 'i', command: 'invalidate', preventDefault: true },
  { key: 'e', command: 'reject', preventDefault: true }
]

const base: Graph = {
  nodes: [
    {
      id: 'edge',
      label: 'Edge',
      position: { x: -65, y: 0 },
      data: { owner: 'Platform' }
    },
    {
      id: 'store',
      label: 'Store',
      position: { x: 65, y: 0 },
      data: { owner: 'Data' }
    }
  ],
  edges: [
    {
      id: 'writes',
      source: 'edge',
      target: 'store',
      data: { channel: 'backup' }
    }
  ]
}

export function mountSourceBridge(
  surface: HTMLElement,
  publish: (value: unknown) => void
) {
  const renderer = new CanvasGraphRenderer<Service, Connection>()
  const engine = createGraphEngine({ graph: base, renderer })
  const lifetime = new AbortController()
  let pending: Graph | undefined
  let focusOnDown = true
  let refresh = 0
  let updateResult: GraphSourceUpdateResult | undefined
  let invalidated = false
  let visibleError: string | undefined
  let capture: boolean | undefined
  let published = 0
  let path = 'initial'
  let compatibility:
    { edge: boolean; store: boolean; link: boolean } | undefined
  let lifecycle: unknown
  let hover: HoverTarget | null
  let tooltip: unknown
  let clicked: unknown
  let context: unknown
  let keyboardEvent: unknown
  let timer: number | undefined
  let visibleTooltip: GraphTooltipEvent<Service, Connection> | undefined
  const view = surface.ownerDocument.defaultView
  if (!view) throw new Error('The graph needs a browser window.')
  const window: Window = view

  function clickDetails(event: GraphClickEvent<Service, Connection>) {
    if (event.type === 'edge:clicked') {
      const edge: EdgeClickEvent<Connection> = event
      return {
        type: edge.type,
        id: edge.edgeId,
        channel: edge.edge.data?.channel,
        zoom: edge.viewport.zoom
      }
    }
    return {
      type: event.type,
      zoom: event.viewport.zoom,
      owner: event.type === 'node:clicked' ? event.node.data?.owner : undefined
    }
  }
  function tooltipTiming({
    showDelayMs,
    hideDelayMs,
    trigger
  }: TooltipEventBase) {
    return { showDelayMs, hideDelayMs, trigger }
  }
  function tooltipDetails(event: GraphTooltipEvent<Service, Connection>) {
    const timing = tooltipTiming(event)
    if (event.type === 'node:tooltip')
      return { type: event.type, owner: event.node.data?.owner, ...timing }
    if (event.type === 'edge:tooltip')
      return { type: event.type, channel: event.edge.data?.channel, ...timing }
    const canvas: CanvasTooltipEvent = event
    return { type: canvas.type, ...timing }
  }
  function queueTooltip(event: PointerEvent) {
    if (event.buttons) return
    const viewport = sourceHost.getViewport()
    const picked = sourceHost.pick?.(toInput(event).point)
    if (picked === undefined) return
    const next = hoverTargetFromPick(picked)
    const unchanged = JSON.stringify(hover) === JSON.stringify(next)
    if (unchanged) return
    hover = next
    const candidate = tooltipEventFromPick(picked, viewport, {
      trigger: 'hover',
      showDelayMs: 35,
      hideDelayMs: 75
    })
    window.clearTimeout(timer)
    if (candidate)
      timer = window.setTimeout(() => {
        visibleTooltip = candidate
        tooltip = tooltipDetails(candidate)
        report()
      }, candidate.showDelayMs)
  }

  const sourceHost: GraphSourceUpdateHost<Service, Connection> &
    GraphInputHost<Service, Connection> = {
    snapshot: () => engine.snapshot(),
    loadGraph(graph) {
      path = 'full replacement'
      return engine.loadGraph(graph)
    },
    loadGraphForInput(graph) {
      path = 'preserve input'
      return engine.loadGraphForInput(graph)
    },
    on: (type, listener) => engine.on(type, listener),
    getViewport: () => engine.getViewport(),
    setViewport: (viewport) => engine.setViewport(viewport),
    getInteractionState: () => engine.getInteractionState(),
    setInteractionState: (state) => engine.setInteractionState(state),
    pick(point) {
      return engine.pick(point)
    },
    store: engine.store
  }

  function report() {
    const graph = sourceHost.snapshot()
    const state = sourceHost.getInteractionState()
    const edge = graph.nodes.find(({ id }) => id === 'edge')
    publish({
      updateResult,
      path,
      published,
      visibleError,
      compatibility,
      capture,
      lifecycle,
      hover,
      tooltip,
      clicked,
      context,
      keyboardEvent,
      graphVersion: graph.version,
      position: edge?.position,
      owner: edge?.data?.owner,
      prepared: edge?.attributes.refreshSource,
      point:
        edge?.position &&
        worldToScreen(sourceHost.getViewport(), edge.position),
      dragging: state.draggingNodeId,
      focused: surface.ownerDocument.activeElement === surface
    })
  }

  const options: GraphSourceUpdateOptions<Service, Connection> = {
    initialGraph: base,
    isCurrent: (graph) => graph === pending && !invalidated,
    preparePreservedGraph(graph, current) {
      if (graph.nodes[0]?.data?.owner === 'Unavailable')
        throw new Error('The queued graph has no reachable service owner.')
      return {
        ...graph,
        nodes: graph.nodes.map((node) =>
          node.id === 'edge'
            ? {
                ...node,
                attributes: {
                  ...node.attributes,
                  refreshSource: current.version
                }
              }
            : node
        )
      }
    },
    onPublished: () => {
      published++
    },
    onDeferredError: (error) => {
      visibleError = error instanceof Error ? error.message : String(error)
      report()
    }
  }
  const input = createGraphInputController(sourceHost, renderer, {
    policy: { dragGraphUpdate: 'defer', dragThresholdPx: 4 },
    onCapture(id, active) {
      capture = active
      if (active) surface.setPointerCapture(id)
      else {
        if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
        bridge.captureReleased()
      }
    },
    onDragLifecycle(event: GraphInputDragLifecycleEvent<Service>) {
      const details = {
        owner: event.data?.owner,
        zoom: event.viewport.zoom,
        point: event.input.point
      }
      switch (event.phase) {
        case 'started':
          lifecycle = { ...details, phase: event.phase }
          break
        case 'completed':
          lifecycle = { ...details, phase: event.phase }
          break
        case 'cancelled':
          lifecycle = { ...details, phase: event.phase }
          break
      }
      report()
    },
    onClick(pick) {
      const event = clickEventFromPick(pick, sourceHost.getViewport())
      clicked = event && clickDetails(event)
      report()
    }
  })
  const bridge: GraphSourceUpdates<Service, Connection> =
    createGraphSourceUpdates(
      sourceHost,
      {
        ...input,
        deferGraphUpdate(change) {
          return input.deferGraphUpdate({
            node: change.node,
            edge: change.edge,
            nodeRemoved: change.nodeRemoved,
            edgeRemoved: change.edgeRemoved
          })
        }
      },
      options
    )
  const off = engine.on('graph:loaded', ({ version }) => {
    compatibility = {
      edge: engine.isGraphInputRefreshCompatible(version, ['edge']),
      store: engine.isGraphInputRefreshCompatible(version, ['store']),
      link: engine.isGraphInputRefreshCompatible(version, [], 'writes')
    }
    report()
  })
  function toInput(event: PointerEvent): GraphPointerInput {
    const bounds = surface.getBoundingClientRect()
    return {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      point: { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
      button: event.button,
      buttons: event.buttons,
      isPrimary: event.isPrimary,
      allowed: isGraphInputTarget(surface, event.target),
      nativeEvent: event,
      ctrlKey: event.ctrlKey
    }
  }
  const listeners = { signal: lifetime.signal }
  const down = (event: PointerEvent) => {
    handleGraphPointerDown(
      surface,
      input,
      toInput(event),
      () => event.preventDefault(),
      focusOnDown
    )
    report()
  }
  surface.addEventListener('pointerdown', down, listeners)
  surface.addEventListener(
    'pointerleave',
    () => {
      window.clearTimeout(timer)
      hover = null
      timer = window.setTimeout(() => {
        visibleTooltip = undefined
        tooltip = null
        report()
      }, visibleTooltip?.hideDelayMs ?? 0)
    },
    listeners
  )
  surface.addEventListener(
    'pointermove',
    (event) => {
      input.pointerMove(toInput(event))
      queueTooltip(event)
      report()
    },
    listeners
  )
  surface.addEventListener(
    'pointerup',
    (event) => {
      input.pointerUp(toInput(event))
      report()
    },
    listeners
  )
  surface.addEventListener(
    'pointercancel',
    (event) => input.pointerCancel(event.pointerId),
    listeners
  )
  surface.addEventListener(
    'lostpointercapture',
    (event) => input.pointerCancel(event.pointerId, 'lost-pointer-capture'),
    listeners
  )
  function revise(owner: string, replace = false) {
    invalidated = false
    visibleError = undefined
    pending = {
      ...base,
      nodes: base.nodes.map((node) =>
        node.id === 'edge' ? { ...node, data: { owner } } : node
      )
    }
    updateResult = bridge.updateGraph(pending, replace ? 'replace' : 'preserve')
    report()
  }
  surface.addEventListener(
    'contextmenu',
    (event) => {
      const bounds = surface.getBoundingClientRect()
      const hit = sourceHost.pick?.({
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top
      })
      const request = contextMenuEventFromPick(hit, sourceHost.getViewport(), {
        trigger: 'pointer'
      })
      if (!request) return
      event.preventDefault()
      context = {
        type: request.type,
        owner:
          request.type === 'node:context-menu'
            ? request.node.data?.owner
            : undefined,
        channel:
          request.type === 'edge:context-menu'
            ? request.edge.data?.channel
            : undefined
      }
      report()
    },
    listeners
  )
  surface.addEventListener(
    'keydown',
    (event) => {
      const {
        key,
        altKey,
        ctrlKey,
        metaKey,
        shiftKey,
        defaultPrevented,
        isComposing
      } = event
      const keyInput: KeyboardInput = {
        key,
        altKey,
        ctrlKey,
        metaKey,
        shiftKey,
        defaultPrevented,
        isComposing
      }
      const command = matchKeyboardShortcut(keyInput, keyboard)
      if (!command) return
      if (command.preventDefault) event.preventDefault()
      keyboardEvent = {
        command: command.command,
        key: command.key,
        alt: command.altKey,
        ctrl: command.ctrlKey,
        meta: command.metaKey,
        shift: command.shiftKey,
        prevented: event.defaultPrevented
      }
      if (command.command === 'queue') revise('Platform r' + ++refresh)
      if (command.command === 'reject') revise('Unavailable')
      if (command.command === 'discard') bridge.discardPending()
      if (command.command === 'invalidate') invalidated = true
      report()
    },
    listeners
  )
  engine.mount(surface)
  surface.style.touchAction = 'none'
  report()
  return {
    setFocus(enabled: boolean) {
      focusOnDown = enabled
    },
    replace() {
      revise('Operations', true)
    },
    disposeBridge() {
      bridge.dispose()
      revise('Retired')
    },
    close() {
      window.clearTimeout(timer)
      lifetime.abort()
      off()
      bridge.dispose()
      input.dispose()
      engine.destroy()
    }
  }
}
