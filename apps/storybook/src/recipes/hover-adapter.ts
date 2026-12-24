import {
  centerGraphOnNode,
  createGraphEngine,
  type GraphCenterOptions,
  type GraphEngine,
  type GraphEngineLayout
} from '@graphspotlight/engine'
import {
  attachGraphItemList,
  createGraphHoverEffects,
  createGraphInputController,
  defaultGraphTooltip,
  handleGraphWheel,
  isGraphInputTarget,
  placeGraphTooltip,
  selectionToInteractionRenderState,
  styleGraphTooltip,
  type GraphHoverEffectHooks,
  type GraphHoverEffectHost,
  type GraphHoverEffectOptions,
  type GraphHoverEffects,
  type GraphPointerInput,
  type GraphTooltipContent,
  type GraphTooltipItem
} from '@graphspotlight/interactions'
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
    onAnyLifecycle: (notify) =>
      engine.onAnyLifecycle((event) => notify({ type: event.type }))
  }
  const options: GraphHoverEffectOptions = {
    cursorFeedback: true,
    highlightNeighbors: 'direct',
    highlightNeighborsOn: 'hover',
    tooltip: true
  }
  const describe: GraphTooltipContent = (item: GraphTooltipItem) =>
    defaultGraphTooltip(item, engine.viewSnapshot())
  const tooltip = document.createElement('div')
  styleGraphTooltip(tooltip)
  const hooks: GraphHoverEffectHooks = {
    onTooltip(item) {
      tooltip.remove()
      caption.textContent = 'Point at a service.'
      if (!item) return
      caption.textContent = String(describe(item))
      tooltip.textContent = caption.textContent
      surface.append(tooltip)
      placeGraphTooltip(tooltip, item)
    }
  }
  const effects: GraphHoverEffects = createGraphHoverEffects(
    surface,
    host,
    () => options,
    hooks
  )
  const input = createGraphInputController(engine, renderer, {
    policy: { wheelAction: 'pan' },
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
    /** Brings one service into the middle. */
    showOrders() {
      const options: GraphCenterOptions = { zoom: 1.5 }
      effects.hideTooltip()
      centerGraphOnNode(engine, 'orders', options)
    },
    /** Moves the view like a sideways swipe on a trackpad. */
    moveRight: () =>
      input.wheel({ x: 0, y: 0 }, 0, false, {
        mode: WheelEvent.DOM_DELTA_PIXEL,
        pageHeight: surface.clientHeight,
        deltaX: 40,
        metaKey: false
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
