import {
  createGraphEngine,
  startInitialLayout,
  updateGraphPresentation,
  type GraphPresentation,
  type GraphPresentationUpdate
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

// Payments stays hidden, and without a position, until it is shown.
const overview: GraphPresentation = {
  viewFilters: [
    {
      id: 'overview',
      kind: 'node-filter',
      predicate: ({ id }) => id !== 'Payments'
    }
  ],
  styleRules: {
    nodes: [
      {
        id: 'entry',
        when: ({ id }) => id === 'Gateway',
        appearance: { node: { fill: '#2563eb' } }
      }
    ]
  },
  edgeAnchors: null
}
const everything: GraphPresentation = { ...overview, viewFilters: [] }

export function mountServices(
  container: HTMLElement,
  onOpen: (name: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    ...overview,
    interactionStyleMode: 'merge',
    graph: {
      nodes: ['Gateway', 'Orders', 'Payments'].map((id) => ({ id, label: id })),
      edges: [
        { id: 'a', source: 'Gateway', target: 'Orders', directed: true },
        { id: 'b', source: 'Orders', target: 'Payments', directed: true }
      ]
    }
  })
  engine.mount(container)
  const detach = attachGraphInput(container, engine, renderer, {
    onNodeDoubleClick: ({ nodeId }) => onOpen(String(nodeId))
  })
  let shown = overview
  return {
    /** Returns undefined once the nodes have positions. */
    arrange: () => startInitialLayout(engine)?.finished,
    /** Shows or hides Payments and finds a place for it when it needs one. */
    async showPayments(visible: boolean) {
      const next = visible ? everything : overview
      const { needsLayout, errors }: GraphPresentationUpdate =
        updateGraphPresentation(engine, shown, next)
      shown = next
      if (errors.length > 0) throw errors[0]
      if (needsLayout)
        await startInitialLayout(engine, { rearrange: true })?.finished
    },
    places: () =>
      new Set(
        engine
          .viewSnapshot()
          .nodes.map(({ position }) => JSON.stringify(position))
      ).size,
    dispose() {
      detach()
      engine.destroy()
    }
  }
}
