import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createGraphPositionMemory,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  calls,
  payments,
  paymentsCall,
  services,
  teams,
  type Call,
  type Service
} from './data'
import '../style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

// This replaces the GraphBuilder. The records stay as they are.
const toGraph = (
  services: readonly Service[],
  calls: readonly Call[]
): RawGraph<Service, Call> => ({
  nodes: services.map((service) => ({
    id: service.id,
    label: service.name,
    data: service
  })),
  edges: calls.map((call) => ({
    id: call.id,
    source: call.from,
    target: call.to,
    data: call
  }))
})

const renderer = new CanvasGraphRenderer<Service, Call>()
const engine = createGraphEngine<Service, Call>({
  graph: toGraph(services, calls),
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
engine.setViewGroups({
  groups: teams.map((team) => ({
    id: team.id,
    label: team.name,
    nodeIds: services.filter((s) => s.team === team.id).map((s) => s.id)
  }))
})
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
      ? `${service.name}: ${service.status}`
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
      toGraph([...services, payments], [...calls, paymentsCall])
    )
  )
})
