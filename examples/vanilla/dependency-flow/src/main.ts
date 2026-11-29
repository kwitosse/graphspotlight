import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createViewport } from '@graphspotlight/renderer'
import {
  initialDependencyGraph,
  dependencyFlowTheme,
  type FlowNode,
  type FlowEdge
} from '../../../shared/dependency-flow-data.js'
import { createDependencyFlowSession } from '../../../shared/dependency-flow-session.js'
import '../../../shared/node-card.css'
import '../../../shared/dependency-flow.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const renderer = new DemoShellRenderer<FlowNode, FlowEdge>()
const engine = createGraphEngine({
  graph: initialDependencyGraph,
  renderer,
  theme: dependencyFlowTheme,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight
  })
})
engine.mount(surface)
const input = attachGraphInput(surface, engine, renderer)
const element = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!
const session = createDependencyFlowSession(
  engine,
  renderer,
  {
    guidance: element('journey-guide'),
    controls: element('journey-controls'),
    source: element('source-items'),
    results: element('cycle-results'),
    minimap: element('minimap'),
    evidence: element('evidence')
  },
  () => {
    input()
    engine.destroy()
  }
)
window.addEventListener(
  'pagehide',
  () => {
    session.dispose()
    input()
    engine.destroy()
  },
  { once: true }
)
