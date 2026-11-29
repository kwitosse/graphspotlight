import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import {
  attachLocalGroupDemo,
  localGroupGraph,
  localGroupTheme
} from '../../../shared/local-group-demo.js'
import '../../../shared/node-card.css'
import '../../../shared/local-group-demo.css'
const el = (id: string) => document.getElementById(id)!
const surface = el('graph'),
  renderer = new DemoShellRenderer()
const engine = createGraphEngine({
  graph: localGroupGraph(),
  renderer,
  theme: localGroupTheme,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    zoom: 0.8
  })
})
engine.mount(surface)
const session = attachLocalGroupDemo(
  engine,
  renderer,
  surface,
  el('controls'),
  el('status'),
  el('evidence')
)
window.addEventListener(
  'pagehide',
  () => {
    session.dispose()
    engine.destroy()
  },
  { once: true }
)
