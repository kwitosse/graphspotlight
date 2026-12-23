import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  isGraphKeyTarget,
  selectionToInteractionRenderState,
  type GraphInputPolicy,
  type GraphItemListHost,
  type GraphListItem,
  type SelectionState
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

/** Reads an edge as a sentence instead of an arrow. */
function itemLabel(item: GraphListItem): string {
  if (item.type === 'node') return String(item.node.label)
  if (item.type === 'edge')
    return `${item.source?.label} ${item.edge.label} ${item.target?.label}`
  return ''
}

/** `container` needs an accessible name and `role="group"`. */
export function mountKeyboardGraph(
  container: HTMLElement,
  onSelect: (selection: SelectionState) => void,
  onZoom: (zoom: number) => void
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
        { id: 'a', source: 'gateway', target: 'orders', label: 'calls' },
        { id: 'b', source: 'orders', target: 'payments', label: 'charges' }
      ]
    }
  })
  engine.mount(container)

  // Pointer and keyboard share the selection, the camera and the policy.
  const policy: GraphInputPolicy = { drag: false }
  const onSelectionChange = (selection: SelectionState) => {
    engine.setInteractionState(
      selectionToInteractionRenderState(selection, engine.getInteractionState())
    )
    onSelect(selection)
  }
  const detachInput = attachGraphInput(container, engine, renderer, {
    policy,
    onSelectionChange,
    onViewportChange: ({ zoom }) => onZoom(zoom)
  })
  const host: GraphItemListHost = engine
  const list = attachGraphItemList(container, host, {
    policy: () => policy,
    onSelectionChange,
    onViewportChange: ({ zoom }) => onZoom(zoom)
  })
  list.update({ label: 'Services and calls', itemLabel })

  // An extra key for the graph, whether the list or the Canvas has the focus.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== '+' || !isGraphKeyTarget(container, event.target)) return
    const zoom = engine.getViewport().zoom * 1.25
    onZoom(engine.setViewport({ zoom }).zoom)
  }
  container.addEventListener('keydown', onKeyDown)
  return () => {
    container.removeEventListener('keydown', onKeyDown)
    list()
    detachInput()
    engine.destroy()
  }
}
