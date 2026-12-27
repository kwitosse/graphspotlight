import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  selectionToInteractionRenderState,
  type GraphInputPolicy,
  type GraphItemListOptions,
  type GraphItemListHost,
  type GraphListItem,
  type SelectionState
} from '@graphspotlight/interactions'
import { isGraphKeyTarget } from '@graphspotlight/interactions/internal'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

/** Reads an edge as a sentence instead of an arrow. */
function itemLabel(item: GraphListItem): string {
  if (item.type === 'node') return String(item.node.label)
  return `${item.source?.label} ${item.edge.label} ${item.target?.label}`
}

const texts: GraphItemListOptions = {
  label: 'Services and calls',
  itemLabel,
  groupDescription: ({ label }) => `Part of ${label}`
}

/** `container` needs an accessible name and `role="group"`. */
export function mountKeyboardGraph(
  container: HTMLElement,
  onSelect: (names: readonly string[]) => void,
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
  engine.setViewGroups({
    groups: [{ id: 'sales', label: 'Sales', nodeIds: ['orders', 'payments'] }]
  })
  engine.mount(container)

  // Pointer and keyboard share the selection, the camera and the policy.
  const policy: GraphInputPolicy = { drag: false }
  const onSelectionChange = (selection: SelectionState) =>
    engine.setInteractionState(
      selectionToInteractionRenderState(selection, engine.getInteractionState())
    )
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
  list.update(texts)

  // The visible status uses the same names as the list.
  const stopStatus = host.onAnyLifecycle(({ type, reasons }) => {
    if (type !== 'render:after' || !reasons?.includes('interaction')) return
    const { nodes, edges } = engine.snapshot()
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const node = (id: unknown) => nodes.find((entry) => entry.id === id)
    onSelect([
      ...nodes
        .filter(({ id }) => selectedNodeIds.includes(id))
        .map((entry) => itemLabel({ type: 'node', node: entry })),
      ...edges
        .filter(({ id }) => selectedEdgeIds.includes(id))
        .map((edge) =>
          itemLabel({
            type: 'edge',
            edge,
            source: node(edge.source),
            target: node(edge.target)
          })
        )
    ])
  })

  // An extra key for the graph, whether the list or the Canvas has the focus.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== '+' || !isGraphKeyTarget(container, event.target)) return
    const zoom = engine.getViewport().zoom * 1.25
    onZoom(engine.setViewport({ zoom }).zoom)
  }
  container.addEventListener('keydown', onKeyDown)
  return () => {
    container.removeEventListener('keydown', onKeyDown)
    stopStatus()
    list()
    detachInput()
    engine.destroy()
  }
}
