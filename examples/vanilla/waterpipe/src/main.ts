import { createGraphEngine } from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveEdgeGeometries
} from '@graphora/renderer'
import { utilizationFraction, waterpipe, type LinkData } from './waterpipe.js'
import './style.css'

const links = [
  {
    id: 'wan',
    name: 'WAN → Core',
    source: 'wan',
    target: 'core',
    utilization: 0
  },
  {
    id: 'primary',
    name: 'Core → Access · Primary',
    source: 'core',
    target: 'access',
    utilization: 72
  },
  {
    id: 'secondary',
    name: 'Core → Access · Secondary',
    source: 'core',
    target: 'access',
    utilization: 100
  },
  {
    id: 'loopback',
    name: 'Core loopback',
    source: 'core',
    target: 'core',
    utilization: 40
  }
]

const host = document.querySelector<HTMLDivElement>('#graph')!
const renderer = new CanvasGraphRenderer<unknown, LinkData>({
  visuals: { edge: (edge) => (edge.data === undefined ? null : waterpipe) }
})
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: [
      { id: 'wan', label: 'WAN', position: { x: -235, y: 22 } },
      { id: 'core', label: 'Core', position: { x: -10, y: 22 } },
      { id: 'access', label: 'Access', position: { x: 235, y: 22 } }
    ],
    edges: links.map(({ id, source, target, utilization }) => ({
      id,
      source,
      target,
      data: { utilization }
    }))
  },
  viewport: createViewport({
    width: host.clientWidth,
    height: host.clientHeight
  }),
  theme: {
    backgroundColor: '#f8fafc',
    node: { radius: 17, fill: '#0f4661', stroke: '#0b3046', strokeWidth: 2 },
    edge: { stroke: '#475569', arrow: { end: false } },
    label: { fontSize: 14, fontWeight: '600', fill: '#0f172a' }
  },
  interactionStyles: {
    hover: { edge: { stroke: '#0e7490' } },
    selection: { edge: { stroke: '#0b2942' } }
  }
})

renderer.addLayer({
  id: 'utilization-badges',
  type: 'html',
  coordinates: 'screen',
  input: 'pass-through',
  mount(root) {
    root.classList.add('badges')
    root.setAttribute('aria-hidden', 'true')
    for (const link of links) {
      const badge = document.createElement('span')
      badge.dataset.edge = link.id
      root.append(badge)
    }
  },
  update(root, { snapshot }) {
    const geometries = resolveEdgeGeometries(snapshot)
    for (const badge of Array.from(
      root.querySelectorAll<HTMLElement>('[data-edge]')
    )) {
      const edge = snapshot.edges.find((item) => item.id === badge.dataset.edge)
      const label = edge && geometries.get(edge.key)?.label
      badge.hidden = !label || !edge?.style.visible
      if (!label || !edge) continue
      badge.style.left = `${label.x}px`
      badge.style.top = `${label.y}px`
      badge.textContent = `${Math.round(utilizationFraction(edge.data) * 100)}%`
    }
  }
})

const selection = document.querySelector<HTMLSelectElement>('#link')!
const slider = document.querySelector<HTMLInputElement>('#utilization')!
const value = document.querySelector<HTMLOutputElement>('#value')!
for (const { id, name } of links) selection.add(new Option(name, id))

function selectLink(id: string): void {
  const data = engine.snapshot().edges.find((edge) => edge.id === id)?.data
  if (!data) return
  selection.value = id
  slider.value = String(data.utilization)
  value.value = `${slider.value}%`
  engine.setInteractionState({ selectedEdgeIds: [id] })
}

selection.addEventListener('change', () => selectLink(selection.value))
slider.addEventListener('input', () => {
  engine.store.updateEdgeData(selection.value, {
    utilization: slider.valueAsNumber
  })
  value.value = `${slider.value}%`
})

engine.mount(host)
const detach = attachGraphInput(host, engine, renderer, {
  onClick: (pick) => {
    if (pick?.type === 'edge') selectLink(String(pick.edgeId))
  }
})
engine.zoomToRectangle(
  { minX: -255, minY: -75, maxX: 255, maxY: 60 },
  { padding: 28 }
)
selectLink('primary')
const resize = new ResizeObserver(() =>
  engine.resize({ width: host.clientWidth, height: host.clientHeight })
)
resize.observe(host)

document.querySelector('#export')!.addEventListener('click', () => {
  const link = document.createElement('a')
  link.download = 'waterpipe.png'
  link.href = renderer.exportImage({ type: 'image/png' }).dataUrl
  link.click()
})
function releaseOnExit(event: PageTransitionEvent) {
  if (event.persisted) return
  window.removeEventListener('pagehide', releaseOnExit)
  resize.disconnect()
  detach()
  engine.destroy()
}
window.addEventListener('pagehide', releaseOnExit)
