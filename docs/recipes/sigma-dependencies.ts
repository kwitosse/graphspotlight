import { graphSnapshotToGraphology } from '@graphspotlight/adapter-graphology'
import { createGraphStore } from '@graphspotlight/core'
import Graphology from 'graphology'
import Sigma, { DEFAULT_STYLES } from 'sigma'
import { extremityArrow, pathLine } from 'sigma/rendering'
import { graph } from './quick-start'

const snapshot = createGraphStore(graph).snapshot()
const exported = graphSnapshotToGraphology(snapshot, {
  mapNodeAttributes: (node) => ({
    ...node.attributes,
    ...node.position,
    label: node.label ?? String(node.id),
    service: node.data ?? null,
    size: 12,
    color: '#312c85'
  }),
  mapEdgeAttributes: (edge) => ({
    ...edge.attributes,
    dependency: edge.data ?? null,
    head: edge.directed ? 'arrow' : 'none',
    color: '#707069',
    size: 3
  })
})
const dependencies = Graphology.from(exported.graph)
const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector<HTMLOutputElement>('#details')!
const renderer = new Sigma(dependencies, container, {
  primitives: {
    edges: { paths: [pathLine()], extremities: [extremityArrow()] }
  },
  styles: {
    nodes: [DEFAULT_STYLES.nodes],
    edges: [DEFAULT_STYLES.edges, { head: { attribute: 'head' } }]
  },
  settings: { enableEdgeEvents: true, itemSizesReference: 'screen' }
})
renderer.on('clickEdge', ({ edge }) => {
  const [source, target] = dependencies.extremities(edge)
  details.value = `${dependencies.getNodeAttribute(source, 'label')} → ${dependencies.getNodeAttribute(target, 'label')}`
})
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) renderer.kill()
})
