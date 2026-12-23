import { createGraphEngine } from '@graphspotlight/engine'
import { applyNoOverlap, createGridLayout } from '@graphspotlight/layouts'
import {
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE
} from '@graphspotlight/renderer'

import { observeDemoFit } from '../../../shared/demo-fit.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { networkTheme } from '../../../shared/quick-start.js'
import '../../../shared/layout-frame.css'

const container = document.querySelector<HTMLDivElement>('#graph')
const swap = document.querySelector<HTMLInputElement>('#swap')
if (container === null || swap === null) {
  throw new Error('Missing graph container.')
}

const apps = [
  { name: 'Web', fill: '#3455ef' },
  { name: 'iOS', fill: '#00796b' },
  { name: 'Android', fill: '#8450de' }
]
const stages = ['design', 'build', 'test', 'release']

const narrow = container.clientWidth < 560
const graph = {
  nodes: apps.flatMap(({ name, fill }) =>
    stages.map((stage) => ({
      id: `${name} ${stage}`,
      label: `${name} ${stage}`,
      attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill } }
    }))
  ),
  edges: apps.flatMap(({ name }) =>
    stages.slice(1).map((stage, index) => ({
      id: `${name} ${stage}`,
      source: `${name} ${stages[index]}`,
      target: `${name} ${stage}`
    }))
  )
}

const renderer = new DemoShellRenderer({ labels: { minZoom: 0 } })
const engine = createGraphEngine({
  graph,
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: {
    ...networkTheme,
    label: { ...networkTheme.label, fontSize: narrow ? 12 : 14 }
  }
})
engine.mount(container)

/** The grid fills row by row, so the order of the nodes decides the rows. */
function arrange(columnPerApp: boolean) {
  const snapshot = engine.snapshot()
  const nodes = columnPerApp
    ? stages.flatMap((_, stage) =>
        apps.map((_, app) => snapshot.nodes[app * stages.length + stage])
      )
    : snapshot.nodes
  const grid = createGridLayout({
    columns: columnPerApp ? apps.length : stages.length,
    cellWidth: 150,
    cellHeight: narrow ? 150 : 105
  }).run({ ...snapshot, nodes })
  return applyNoOverlap(grid, { minimumDistance: 92, iterations: 10 })
}

const fit = { padding: 40, extent: 'rendered' } as const
swap.checked = narrow
engine.applyLayoutResult(arrange(swap.checked))
swap.addEventListener('change', () => {
  engine.animateLayoutResult(arrange(swap.checked), {
    durationMs: 600,
    fitToView: fit
  })
})
const stopFit = observeDemoFit(
  container,
  engine,
  () => engine.store.getBounds(),
  fit
)
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  stopFit()
  engine.destroy()
})
