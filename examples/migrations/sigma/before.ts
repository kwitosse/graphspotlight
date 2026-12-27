import Sigma, { DEFAULT_STYLES } from 'sigma'
import { extremityArrow, pathLine } from 'sigma/rendering'
import { addPayments, graph } from './data'
import '../style.css'

const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!

const renderer = new Sigma(
  graph,
  document.querySelector<HTMLElement>('#graph')!,
  {
    customNodeState: { isFaded: false },
    customEdgeState: { isFaded: false },
    primitives: {
      edges: { paths: [pathLine()], extremities: [extremityArrow()] }
    },
    styles: {
      nodes: [
        DEFAULT_STYLES.nodes,
        { labelPosition: 'below', labelVisibility: 'visible' },
        {
          matchData: 'status',
          cases: {
            ok: { color: '#16a34a' },
            slow: { color: '#d97706' },
            down: { color: '#dc2626' }
          }
        },
        { whenState: 'isFaded', then: { opacity: 0.25 } }
      ],
      edges: [
        DEFAULT_STYLES.edges,
        { head: 'arrow', size: 3 },
        { whenState: 'isFaded', then: { opacity: 0.25 } }
      ]
    },
    settings: { itemSizesReference: 'screen', stagePadding: 48 }
  }
)

function fade(isFaded: boolean) {
  renderer.setNodesState(graph.nodes(), { isFaded })
  renderer.setEdgesState(graph.edges(), { isFaded })
}

renderer.on('clickNode', ({ node }) => {
  const { label, status } = graph.getNodeAttributes(node)
  details.textContent = `${label}: ${status}`
  fade(true)
  renderer.setNodesState([node, ...graph.neighbors(node)], { isFaded: false })
  renderer.setEdgesState(graph.edges(node), { isFaded: false })
})

renderer.on('clickStage', () => {
  details.textContent = 'Select a service.'
  fade(false)
})

add.addEventListener('click', () => {
  add.disabled = true
  // Sigma.js listens to the graph and draws the change.
  addPayments()
})
