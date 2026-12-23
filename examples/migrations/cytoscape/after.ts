import {
  createGraphEngine,
  createGraphPositionMemory
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  highlightNeighborhood
} from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { fromCytoscape } from './convert'
import { elements, payments, type Service } from './data'
import '../style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine<Service>({
  graph: fromCytoscape<Service>(elements),
  renderer,
  layout: createHierarchicalLayout({ nodeSpacing: 120 }),
  styleRules: {
    nodes: [
      {
        id: 'status',
        appearance: (node) => ({
          node: { fill: colors[node.data?.status ?? 'ok'] }
        })
      }
    ]
  }
})
engine.mount(container)
void engine.runLayout({ fitToView: { padding: 32, extent: 'rendered' } })

attachGraphInput(container, engine, renderer, {
  onSelectionChange({ selectedNodeIds, selectedEdgeIds }) {
    const nodeId = selectedNodeIds[0]
    const near =
      nodeId === undefined
        ? { highlightedNodeIds: [], highlightedEdgeIds: [] }
        : highlightNeighborhood(engine.snapshot(), { nodeId })
    // Everything outside the highlight is dimmed.
    engine.setInteractionState({
      ...engine.getInteractionState(),
      ...near,
      selectedNodeIds,
      selectedEdgeIds
    })
    const service = engine.store.getNode(nodeId ?? '')?.data
    details.textContent = service
      ? `${service.label}: ${service.status}`
      : 'Select a service.'
  }
})

// Known nodes stay where they are. New nodes appear next to their neighbors.
const positions = createGraphPositionMemory()

add.addEventListener('click', () => {
  add.disabled = true
  positions.capture(engine.snapshot())
  engine.loadGraph(
    positions.prepare(fromCytoscape<Service>([...elements, ...payments]))
  )
})
