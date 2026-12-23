import type { GraphBounds } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createHtmlNodeLayer } from '@graphspotlight/renderer'
import { observeDemoFit } from '../../../shared/demo-fit.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import {
  cardPadding,
  cards,
  connections,
  createPackingLayout,
  type Packing
} from './recipe.js'
import './style.css'
import '../../../shared/layout-frame.css'

const graph = document.querySelector<HTMLElement>('#graph')!
const packing = document.querySelector<HTMLSelectElement>('#packing')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const byId = new Map(cards.map((card) => [card.id, card]))
const renderer = new DemoShellRenderer()
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: cards.map(({ id, label }) => ({
      id,
      label,
      position: { x: 0, y: 0 }
    })),
    edges: connections
  },
  theme: {
    backgroundColor: '#f7f9fc',
    node: { strokeWidth: 0 },
    label: { visible: false },
    edge: { stroke: '#475569', strokeWidth: 1.7, arrow: { end: true } }
  }
})

renderer.addLayer(
  createHtmlNodeLayer({
    measurements: engine,
    minZoom: 0,
    label: 'Measured service cards',
    mountCard(content, { node }) {
      const card = byId.get(String(node.id))!
      const body = document.createElement('article')
      body.className = 'packing-card'
      body.dataset.branch = card.id[0]
      body.style.width = `${card.width}px`
      body.style.height = `${card.height}px`
      body.textContent = card.label
      content.append(body)
    }
  })
)
engine.mount(graph)

const measurement = { padding: cardPadding }
const modes = ['interval', 'compact'] as const
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
let activeBounds: GraphBounds | null = null
const stopFit = observeDemoFit(graph, engine, () => activeBounds, {
  padding: 22,
  extent: 'rendered'
})

async function apply(mode: Packing) {
  packing.disabled = true
  try {
    const applied = await engine.startLayout(createPackingLayout(mode), {
      measureNodes: measurement,
      fitToView: { padding: 22 }
    }).finished
    const box = applied.result.bounds!
    activeBounds = box
    graph.dataset.packing = mode
    document.querySelectorAll('tr[data-packing]').forEach((row) => {
      if (row.getAttribute('data-packing') === mode)
        row.setAttribute('aria-current', 'true')
      else row.removeAttribute('aria-current')
    })
    const label = packing.selectedOptions[0].textContent
    status.value = `${label} · ${number.format(box.width)} × ${number.format(box.height)}`
  } catch (error) {
    status.value = error instanceof Error ? error.message : String(error)
  } finally {
    packing.disabled = false
  }
}

const started = performance.now()
function initialize(now: number) {
  if (engine.getNodeMeasurements().length !== cards.length) {
    if (now - started < 5_000) frame = requestAnimationFrame(initialize)
    else status.value = 'Some cards could not be measured.'
    return
  }
  const input = engine.viewSnapshot()
  const geometry = engine.createLayoutGeometry(measurement)
  for (const mode of modes) {
    const { bounds } = createPackingLayout(mode).run(input, { geometry })
    const { width, height } = bounds!
    for (const [metric, value] of Object.entries({
      width,
      height,
      area: width * height
    }))
      document.querySelector(`#${mode}-${metric}`)!.textContent =
        number.format(value)
  }
  document.querySelector('table')!.removeAttribute('aria-busy')
  void apply('interval')
}

let frame = requestAnimationFrame(initialize)
packing.addEventListener('change', () => {
  void apply(packing.value === 'compact' ? 'compact' : 'interval')
})
window.addEventListener(
  'pagehide',
  () => {
    cancelAnimationFrame(frame)
    stopFit()
    engine.destroy()
  },
  { once: true }
)
