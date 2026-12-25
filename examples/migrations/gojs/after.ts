import {
  createGraphEngine,
  createGraphPositionMemory,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { fromGoJS } from './convert'
import {
  calls,
  payments,
  paymentsCall,
  services,
  type Call,
  type Service
} from './data'
import '../style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const { graph, groups } = fromGoJS(services, calls)

const renderer = new CanvasGraphRenderer<Service, Call>()
const engine = createGraphEngine<Service, Call>({
  graph,
  renderer,
  layout: createHierarchicalLayout({ direction: 'LR', nodeSpacing: 80 }),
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
engine.setViewGroups({ groups })
renderer.addLayer(
  createGroupBackgroundLayer({
    snapshot: () => engine.viewSnapshot(),
    padding: 28,
    labels: true
  })
)
engine.mount(container)
void engine.runLayout({
  fitToView: { padding: 32, extent: 'rendered', maxZoom: 1.25 }
})

attachGraphInput(container, engine, renderer, {
  onSelectionChange(selection) {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      ...selection
    })
    const id = selection.selectedNodeIds[0]
    const service = engine.store.getNode(id ?? '')?.data
    details.textContent = service
      ? `${service.text}: ${service.status}`
      : 'Select a service.'
  }
})

// Known nodes stay where they are. New nodes appear next to their neighbors.
const positions = createGraphPositionMemory()

add.addEventListener('click', () => {
  add.disabled = true
  positions.capture(engine.snapshot())
  engine.loadGraph(
    positions.prepare(
      fromGoJS([...services, payments], [...calls, paymentsCall]).graph
    )
  )
})
