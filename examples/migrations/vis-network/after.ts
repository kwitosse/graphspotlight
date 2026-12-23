import {
  createGraphEngine,
  createGraphPositionMemory
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createForceLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { DataSet } from 'vis-data'
import type { Edge } from 'vis-network'
import { fromVisNetwork } from './convert'
import { calls, payments, paymentsCall, services, type Service } from './data'
import '../style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

// You can keep vis-data. It works without vis-network.
const nodes = new DataSet<Service>(services)
const edges = new DataSet<Edge>(calls)
const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const renderer = new CanvasGraphRenderer<Service, Edge>()
const engine = createGraphEngine<Service, Edge>({
  graph: fromVisNetwork(nodes.get(), edges.get()),
  renderer,
  layout: createForceLayout({
    linkDistance: 110,
    chargeStrength: -900,
    seed: 7
  }),
  styleRules: {
    nodes: [
      {
        id: 'group',
        appearance: (node) => ({
          node: { fill: colors[node.data?.group ?? 'ok'] }
        })
      }
    ]
  }
})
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
    const service = nodes.get(String(selection.selectedNodeIds[0] ?? ''))
    details.textContent = service
      ? `${service.label}: ${service.group}`
      : 'Select a service.'
  }
})

// Follow the DataSets. Several changes in a row become one update, so that a
// new node and its edge arrive together.
const positions = createGraphPositionMemory()
let pending = false
function sync() {
  if (pending) return
  pending = true
  queueMicrotask(() => {
    pending = false
    positions.capture(engine.snapshot())
    engine.loadGraph(
      positions.prepare(fromVisNetwork(nodes.get(), edges.get()))
    )
  })
}
nodes.on('*', sync)
edges.on('*', sync)

add.addEventListener('click', () => {
  add.disabled = true
  nodes.add(payments)
  edges.add(paymentsCall)
})
