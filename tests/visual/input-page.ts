// Runs in the browser: a graph that real mouse, touch and key events can reach,
// on a page that is long enough to scroll.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  createGraphInputModes,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export interface InputState {
  readonly x: number
  readonly y: number
  readonly zoom: number
  readonly selected: readonly unknown[]
  readonly a: { readonly x: number; readonly y: number } | null
  readonly scroll: number
  readonly hovered: unknown
}

function mount(options: GraphInputPolicy | 'tools') {
  const modes = createGraphInputModes()
  const policy = options === 'tools' ? modes.policy : () => options
  document.body.innerHTML =
    '<style>body{margin:0;height:3000px}#graph{width:600px;height:400px}</style><div id="graph"></div>'
  const host = document.querySelector<HTMLElement>('#graph')!
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'a', label: 'A', position: { x: -100, y: 0 } },
        { id: 'b', label: 'B', position: { x: 100, y: 0 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    viewport: {
      width: 600,
      height: 400,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 8
    }
  })
  engine.mount(host)
  attachGraphInput(host, engine, renderer, { policy })
  if (options === 'tools') modes.bindKeys(host, { hold: { Space: 'hand' } })
  attachGraphItemList(host, engine, {
    policy,
    onSelectionChange: ({ selectedNodeIds, selectedEdgeIds }) =>
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds,
        selectedEdgeIds
      })
  })
  window.inputState = () => {
    const { center, zoom } = engine.getViewport()
    return {
      ...center,
      zoom,
      selected: engine.getInteractionState().selectedNodeIds,
      a: engine.store.getNode('a')?.position ?? null,
      scroll: window.scrollY,
      hovered: engine.getInteractionState().hoveredNodeId
    }
  }
  window.moveGraph = {
    node: (id, position) => void engine.updateNodePosition(id, position),
    camera: (center) =>
      engine
        .animateViewport({ center, zoom: 1 }, { durationMs: 200 })
        .finished.then(() => undefined),
    layout: async (places) => {
      const positions = places.map((place) => ({
        ...place,
        key: engine.store.getNode(place.id)!.key
      }))
      await engine.startLayout(
        { name: 'fixed', run: () => ({ positions, bounds: null }) },
        { fitToView: false, animate: { durationMs: 200 } }
      ).finished
    }
  }
}

declare global {
  interface Window {
    mountInput: typeof mount
    inputState: () => InputState
    moveGraph: {
      node(id: string, position: { x: number; y: number }): void
      camera(center: { x: number; y: number }): Promise<void>
      layout(
        positions: readonly { id: string; position: { x: number; y: number } }[]
      ): Promise<void>
    }
  }
}
window.mountInput = mount
