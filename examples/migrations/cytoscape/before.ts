import cytoscape from 'cytoscape'
import { elements, payments } from './data'
import '../style.css'

const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

const layout = { name: 'breadthfirst', directed: true, padding: 32 }

const cy = cytoscape({
  container: document.querySelector<HTMLElement>('#graph')!,
  elements,
  layout,
  style: [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        'text-valign': 'bottom',
        'background-color': '#16a34a'
      }
    },
    {
      selector: 'node[status = "slow"]',
      style: { 'background-color': '#d97706' }
    },
    {
      selector: 'node[status = "down"]',
      style: { 'background-color': '#dc2626' }
    },
    {
      selector: 'edge',
      style: { 'curve-style': 'bezier', 'target-arrow-shape': 'triangle' }
    },
    { selector: '.faded', style: { opacity: 0.25 } }
  ]
})

cy.on('tap', 'node', ({ target }) => {
  details.textContent = `${target.data('label')}: ${target.data('status')}`
  cy.elements().addClass('faded')
  target.closedNeighborhood().removeClass('faded')
})

cy.on('tap', (event) => {
  if (event.target !== cy) return
  details.textContent = 'Select a service.'
  cy.elements().removeClass('faded')
})

add.addEventListener('click', () => {
  add.disabled = true
  cy.add(payments)
  cy.layout(layout).run()
})
