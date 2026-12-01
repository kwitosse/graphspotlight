import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphInputController,
  createGraphSourceUpdates,
  handleGraphPointerDown,
  isGraphInputTarget,
  type GraphInputDragLifecycleEvent,
  type GraphInputHost,
  type GraphPointerInput,
  type GraphSourceUpdateHost,
  type GraphSourceUpdateOptions,
  type GraphSourceUpdateResult,
  type GraphSourceUpdates
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'

type Service = { owner: string }
type Graph = RawGraph<Service>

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
  edges: [{ id: 'writes', source: 'edge', target: 'store' }]
}

export function mountSourceBridge(
  surface: HTMLElement,
  publish: (value: unknown) => void
) {
  const renderer = new CanvasGraphRenderer<Service>()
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
  let bridge: GraphSourceUpdates<Service, unknown>

  const sourceHost: GraphSourceUpdateHost<Service> & GraphInputHost<Service> = {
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

  const options: GraphSourceUpdateOptions<Service> = {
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
      lifecycle = {
        phase: event.phase,
        owner: event.data?.owner,
        zoom: event.viewport.zoom,
        point: event.input.point
      }
      report()
    },
    onClick: report
  })
  bridge = createGraphSourceUpdates(sourceHost, input, options)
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
    'pointermove',
    (event) => {
      input.pointerMove(toInput(event))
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
    'keydown',
    (event) => {
      if (event.key === 'u') revise('Platform r' + ++refresh)
      if (event.key === 'e') revise('Unavailable')
      if (event.key === 'x') bridge.discardPending()
      if (event.key === 'i') invalidated = true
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
      lifetime.abort()
      off()
      bridge.dispose()
      input.dispose()
      engine.destroy()
    }
  }
}
