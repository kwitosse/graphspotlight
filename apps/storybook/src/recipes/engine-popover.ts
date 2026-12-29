import {
  attachGraphLoading,
  attachGraphPopover,
  createGraphEngine,
  startInitialLayout,
  type GraphItemBounds,
  type GraphItemPlace,
  type GraphLoadingHandle,
  type GraphLoadingOptions,
  type GraphPopoverHandle,
  type GraphPopoverOptions,
  type GraphPopoverTexts
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  type GraphItemLabel
} from '@graphspotlight/renderer'

interface Reading {
  degrees: number
}

// Invented weather stations and who passes data on to whom.
const degrees = { Valley: 14, Lake: 12, Forest: 11, Pass: 4, Summit: -2 }
const links = [
  ['Valley', 'Lake'],
  ['Lake', 'Forest'],
  ['Forest', 'Pass'],
  ['Pass', 'Summit'],
  ['Valley', 'Forest']
]

export function mountStations(
  surface: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<Reading>()
  const engine = createGraphEngine<Reading>({
    graph: {
      nodes: Object.entries(degrees).map(([id, value]) => ({
        id,
        label: id,
        data: { degrees: value }
      })),
      edges: links.map(([source, target]) => ({
        id: `${source}-${target}`,
        source: source!,
        target: target!
      }))
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  const popoverElement = surface.appendChild(document.createElement('div'))
  const labels: GraphPopoverTexts = { close: 'Close' }
  let options: GraphPopoverOptions<Reading> = {
    side: 'top',
    header: true,
    fields: true,
    labels,
    onSelectionChange: ({ selectedNodeIds, selectedEdgeIds }) =>
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds,
        selectedEdgeIds
      }),
    onClose() {
      // From now on, the popover belongs to the selected station again.
      change({ nodeId: undefined })
      report('Closed')
    }
  }
  const popover: GraphPopoverHandle<Reading> = attachGraphPopover(
    popoverElement,
    engine,
    options
  )
  function change(next: Partial<typeof options>) {
    options = { ...options, ...next }
    popover.update(options)
  }

  const loadingElement = surface.appendChild(document.createElement('div'))
  const waiting: GraphLoadingOptions = { delayMs: 200 }
  const loading: GraphLoadingHandle = attachGraphLoading(
    loadingElement,
    engine,
    waiting
  )

  // An element of your own beside the name of the coldest station.
  const flake = surface.appendChild(document.createElement('span'))
  flake.textContent = '❄'
  flake.setAttribute('aria-hidden', 'true')
  // Nothing to show until the graph is drawn.
  flake.style.display = 'none'
  const placeFlake = () => {
    const place: GraphItemPlace | null = engine.getItemPlace({
      type: 'node',
      id: 'Summit'
    })
    flake.style.display = place ? 'block' : 'none'
    if (!place) return
    // Take the node itself while its name is hidden.
    let box: GraphItemBounds = place.bounds
    const label: GraphItemLabel | undefined = place.labels[0]
    if (label?.complete && label.text === 'Summit') {
      const { left, top, right, bottom } = label.bounds
      box = { left, top, right, bottom }
    }
    // Left of the name when there is no room on the right.
    const isWide = box.right + 24 > surface.clientWidth
    const x = isWide ? box.left - 20 : box.right + 4
    const y = (box.top + box.bottom) / 2
    flake.style.cssText = `position:absolute;left:0;top:0;pointer-events:none;transform:translate(${x}px,${y}px) translateY(-50%)`
  }
  const stopFlake = engine.onLifecycle('render:after', placeFlake)

  return {
    showSummit: () => change({ nodeId: 'Summit' }),
    translate() {
      change({ labels: { close: 'Schließen' } })
      loading.update({ ...waiting, labels: { loading: 'Wird angeordnet' } })
    },
    destroy() {
      stopFlake()
      popover()
      loading()
      input()
      engine.destroy()
      for (const element of [popoverElement, loadingElement, flake])
        element.remove()
    }
  }
}
