import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineLayout
} from '@graphspotlight/engine'
import {
  attachGraphItemList,
  createGraphInputController,
  defaultGraphTooltip,
  isGraphInputTarget,
  placeGraphTooltip,
  selectionToInteractionRenderState,
  styleGraphTooltip,
  type GraphDomInputOptions,
  type GraphPointerInput,
  type GraphTooltipContent,
  type GraphTooltipItem,
  type GraphTooltipPlace
} from '@graphspotlight/interactions'
import {
  createGraphHoverEffects,
  handleGraphWheel,
  type GraphHoverEffectHooks,
  type GraphHoverEffectHost,
  type GraphHoverEffects
} from '@graphspotlight/interactions/internal'
import {
  createCircularLayout,
  createGridLayout,
  isSameLayoutConfiguration
} from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'web', label: 'Website' },
    { id: 'orders', label: 'Orders' },
    { id: 'stock', label: 'Stock' },
    { id: 'mail', label: 'Mail' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders', label: 'HTTP' },
    { id: 'orders-stock', source: 'orders', target: 'stock' },
    { id: 'orders-mail', source: 'orders', target: 'mail' }
  ]
}

/** Connect your own event handling and repeat the tooltip text in `caption`. */
export function mountHoverAdapter(surface: HTMLElement, caption: HTMLElement) {
  const renderer = new CanvasGraphRenderer()
  const engine: GraphEngine = createGraphEngine({ graph, renderer })

  const host: GraphHoverEffectHost = {
    getViewport: () => engine.getViewport(),
    getInteractionState: () => engine.getInteractionState(),
    setInteractionState: (state) => engine.setInteractionState(state),
    viewSnapshot: () => engine.viewSnapshot(),
    // With these two, the keyboard focus in the item list shows the tooltip.
    pickFocused: (fallback, useRenderedAnchor) =>
      engine.pickFocused(fallback, useRenderedAnchor),
    // This one keeps the tooltip off the node and its name.
    getItemPlace: (item) => engine.getItemPlace(item),
    onAnyLifecycle: (notify) =>
      engine.onAnyLifecycle((event) => notify({ type: event.type }))
  }
  const options: GraphDomInputOptions = {
    cursorFeedback: true,
    highlightNeighbors: 'direct',
    highlightNeighborsOn: 'hover',
    tooltip: true
  }
  const describe: GraphTooltipContent = (item: GraphTooltipItem) =>
    defaultGraphTooltip(item, engine.viewSnapshot())
  const tooltip = document.createElement('div')
  styleGraphTooltip(tooltip)
  const frame = document.createElement('div')
  const hooks: GraphHoverEffectHooks = {
    onTooltip(item, place?: GraphTooltipPlace) {
      tooltip.remove()
      frame.remove()
      caption.textContent = 'Point at a service.'
      if (!item) return
      caption.textContent = String(describe(item))
      tooltip.textContent = caption.textContent
      surface.append(tooltip)
      if (place) {
        // A frame around the item, wherever its name is hidden.
        const { left, top, right, bottom } = place.bounds
        frame.style.cssText = `position:absolute;pointer-events:none;border:1px dashed;left:${left - 4}px;top:${top - 4}px;width:${right - left + 6}px;height:${bottom - top + 6}px`
        if (place.labels.length === 0) surface.append(frame)
      }
      placeGraphTooltip(tooltip, item, place)
    },
    // `caption` also names services whose label is on screen.
    showsDefaultText: () => false
  }
  const effects: GraphHoverEffects = createGraphHoverEffects(
    surface,
    host,
    () => options,
    hooks
  )
  const input = createGraphInputController(engine, renderer, {
    policy: { wheelAction: 'auto' },
    onHoverChange: (pick) => effects.hover(pick),
    onPanLifecycle: ({ phase }) => effects.pan(phase === 'started'),
    onViewportChange: () => effects.hideTooltip()
  })

  const toInput = (event: PointerEvent): GraphPointerInput => {
    const bounds = surface.getBoundingClientRect()
    return {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      point: { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
      button: event.button,
      buttons: event.buttons,
      isPrimary: event.isPrimary,
      allowed: isGraphInputTarget(surface, event.target),
      nativeEvent: event
    }
  }
  const lifetime = new AbortController()
  const { signal } = lifetime
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (input.pointerDown(toInput(event))) event.preventDefault()
    },
    { signal }
  )
  surface.addEventListener(
    'pointermove',
    (event) => void input.pointerMove(toInput(event)),
    { signal }
  )
  surface.addEventListener(
    'pointerup',
    (event) => void input.pointerUp(toInput(event)),
    { signal }
  )
  surface.addEventListener('pointerleave', () => input.pointerLeave(), {
    signal
  })
  surface.addEventListener(
    'wheel',
    (event) => handleGraphWheel(surface, input, event),
    { signal, passive: false }
  )

  let layout: GraphEngineLayout = createCircularLayout()
  function arrange(next: GraphEngineLayout) {
    // The same options give the same result, so skip the extra run.
    if (engine.snapshot().nodes[0]?.position && sameLayout(layout, next)) return
    layout = next
    engine.setLayout(layout)
    void engine.runLayout({ fitToView: { padding: 40, extent: 'rendered' } })
  }

  engine.mount(surface)
  const removeItemList = attachGraphItemList(surface, engine, {
    onSelectionChange: (selection) =>
      engine.setInteractionState(
        selectionToInteractionRenderState(
          selection,
          engine.getInteractionState()
        )
      )
  })
  arrange(layout)
  hooks.onTooltip?.(null)

  return {
    /** Restyles the graph. Positions, zoom and selection stay. */
    setDark: (dark: boolean) =>
      engine.setTheme(
        dark
          ? { backgroundColor: '#0f172a', label: { fill: '#f8fafc' } }
          : undefined
      ),
    setGrid: (grid: boolean) =>
      arrange(grid ? createGridLayout() : createCircularLayout()),
    /** Moves the view like a sideways swipe on a trackpad. */
    moveRight: () =>
      input.wheel({ x: 0, y: 0 }, 0, false, {
        mode: WheelEvent.DOM_DELTA_PIXEL,
        pageHeight: surface.clientHeight,
        deltaX: 40,
        metaKey: false,
        trackpad: true
      }),
    destroy() {
      lifetime.abort()
      removeItemList()
      input.dispose()
      effects.dispose()
      engine.destroy()
    }
  }
}

function sameLayout(a: GraphEngineLayout, b: GraphEngineLayout): boolean {
  return 'name' in a && 'name' in b && isSameLayoutConfiguration(a, b)
}
