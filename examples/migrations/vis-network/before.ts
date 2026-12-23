import { DataSet } from 'vis-data'
import { Network, type Edge } from 'vis-network'
import { calls, payments, paymentsCall, services, type Service } from './data'
import '../style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

const nodes = new DataSet<Service>(services)
const edges = new DataSet<Edge>(calls)

const network = new Network(
  container,
  { nodes, edges },
  {
    nodes: { shape: 'dot', size: 16 },
    groups: {
      ok: { color: '#16a34a' },
      slow: { color: '#d97706' },
      down: { color: '#dc2626' }
    }
  }
)

network.on('selectNode', ({ nodes: [id] }) => {
  const service = nodes.get(id as string)
  if (service) details.textContent = `${service.label}: ${service.group}`
})
network.on('deselectNode', () => {
  details.textContent = 'Select a service.'
})

add.addEventListener('click', () => {
  add.disabled = true
  nodes.add(payments)
  edges.add(paymentsCall)
})
