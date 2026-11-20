import { graphSnapshotToGraphology } from '@graphora/adapter-graphology'
import { createGraphStore } from '@graphora/core'
import Graphology from 'graphology'
import Sigma from 'sigma'
import { EdgeArrowProgram } from 'sigma/rendering'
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
    type: edge.directed ? 'arrow' : 'line',
    color: '#707069',
    size: 3
  })
})
const dependencies = Graphology.from(exported.graph)
const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector<HTMLOutputElement>('#details')!
const renderer = new Sigma(dependencies, container, {
  edgeProgramClasses: { arrow: EdgeArrowProgram },
  enableEdgeEvents: true
})
renderer.on('clickEdge', ({ edge }) => {
  const [source, target] = dependencies.extremities(edge)
  details.value = `${dependencies.getNodeAttribute(source, 'label')} → ${dependencies.getNodeAttribute(target, 'label')}`
})
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) renderer.kill()
})
