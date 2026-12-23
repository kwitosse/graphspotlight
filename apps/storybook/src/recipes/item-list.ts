import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  selectionToInteractionRenderState,
  type SelectionState
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

/** `container` needs an accessible name and `role="group"`. */
export function mountKeyboardGraph(
  container: HTMLElement,
  onSelect: (selection: SelectionState) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -120, y: 0 } },
        { id: 'orders', label: 'Orders', position: { x: 0, y: 0 } },
        { id: 'payments', label: 'Payments', position: { x: 120, y: 0 } }
      ],
      edges: [
        { id: 'a', source: 'gateway', target: 'orders', directed: true },
        { id: 'b', source: 'orders', target: 'payments', directed: true }
      ]
    }
  })
  engine.mount(container)
  // Pointer and keyboard share one selection.
  const onSelectionChange = (selection: SelectionState) => {
    engine.setInteractionState(
      selectionToInteractionRenderState(selection, engine.getInteractionState())
    )
    onSelect(selection)
  }
  const detachInput = attachGraphInput(container, engine, renderer, {
    onSelectionChange
  })
  const detachList = attachGraphItemList(container, engine, {
    onSelectionChange
  })
  return () => {
    detachList()
    detachInput()
    engine.destroy()
  }
}
