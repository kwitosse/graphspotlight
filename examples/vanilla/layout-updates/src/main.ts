import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import {
  createLayoutUpdateDemo,
  initialLayoutDemoGraph,
  layoutDemoStartingZoom,
  layoutDemoTheme,
  layoutDemoInteractionStyles,
  type LayoutDemoNode
} from '../../../shared/layout-update-demo.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import '../../../shared/layout-update-demo.css'
const required = (id: string) => document.getElementById(id)!
const surface = required('graph')
const renderer = new DemoShellRenderer<LayoutDemoNode>({
  labels: { minZoom: 0 }
})
const engine = createGraphEngine({
  graph: initialLayoutDemoGraph(),
  renderer,
  theme: layoutDemoTheme,
  interactionStyles: layoutDemoInteractionStyles,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    zoom: layoutDemoStartingZoom
  })
})
engine.mount(surface)
const session = createLayoutUpdateDemo(
  engine,
  renderer,
  {
    surface,
    controls: required('controls'),
    companion: required('companion'),
    status: required('status'),
    evidence: required('evidence')
  },
  () => {
    engine.destroy()
    surface.textContent = 'Graph unmounted.'
  }
)
window.addEventListener(
  'pagehide',
  () => {
    session.dispose()
    engine.destroy()
  },
  { once: true }
)
