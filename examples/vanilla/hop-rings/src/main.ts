import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { fitBounds } from '@graphspotlight/renderer'
import { DemoShellRenderer, demoPaint } from '../../../shared/demo-shell.js'
import { initialStart, initialTarget, network } from './network.js'
import { createHopRingLayer, createHopView, hopLabel } from './recipe.js'
import './style.css'

const graph = document.querySelector<HTMLDivElement>('#graph')!
const start = document.querySelector<HTMLSelectElement>('#start')!
const target = document.querySelector<HTMLSelectElement>('#target')!
const reset = document.querySelector<HTMLButtonElement>('#reset')!
const status = document.querySelector<HTMLOutputElement>('#route-status')!
const route = document.querySelector<HTMLOListElement>('#route-edges')!
const legend = document.querySelector<HTMLDListElement>('#ring-members')!

const renderer = new DemoShellRenderer({
  labels: {
    mode: 'placement',
    minZoom: 0,
    placementGap: 20,
    collisionPadding: 1.5
  }
})
const engine = createGraphEngine({
  graph: network,
  renderer,
  theme: {
    backgroundColor: '#ffffff',
    node: { radius: 14, fill: '#dce6ef', stroke: '#475569', strokeWidth: 2 },
    edge: { stroke: '#64748b', strokeWidth: 1.25, arrow: { end: true } },
    label: { fill: '#172033', fontSize: 12, fontWeight: '600' }
  }
})
const snapshot = engine.snapshot()
const labels = new Map(snapshot.nodes.map(({ key, label }) => [key, label]))
const name = (id: GraphId) => labels.get(String(id)) ?? String(id)

for (const control of [start, target]) {
  for (const node of snapshot.nodes) {
    const option = new Option(name(node.id), node.key)
    control.add(option)
  }
}
start.value = initialStart
target.value = initialTarget

let view = createHopView(snapshot, start.value)
renderer.addLayer(
  createHopRingLayer(
    () => view.component,
    () => ({
      line: demoPaint('#64748b', '#8e9db3'),
      text: demoPaint('#334155', '#e3eaf4'),
      background: demoPaint('#ffffff', '#171d29')
    })
  )
)
engine.mount(graph)

function fitRings(): void {
  const width = graph.clientWidth
  const height = graph.clientHeight
  // Keep room inside the canvas for labels placed beside the outer nodes.
  const padding = 30
  if (width <= 2 * padding || height <= 2 * padding) return
  engine.resize({ width, height })
  const { center, rings } = view.component
  // Frame the complete outer circle, including the label above it.
  const radius = rings.at(-1)!.radius + 16
  engine.setViewport(
    fitBounds(
      engine.getViewport(),
      {
        minX: center.x - radius,
        minY: center.y - radius,
        maxX: center.x + radius,
        maxY: center.y + radius,
        width: radius * 2,
        height: radius * 2
      },
      { padding }
    )
  )
}

function paintRoute(startId: string, targetId: string): void {
  const path = view.pathTo(targetId)
  const pathEdges = new Set(path?.edgeIds)
  engine.setStyleRules({
    nodes: [
      {
        id: 'target',
        when: (node) => node.key === targetId,
        appearance: { node: { shape: 'square', strokeWidth: 3 } }
      },
      {
        id: 'start',
        when: (node) => node.key === startId,
        appearance: { node: { shape: 'diamond', fill: '#f4b860' } }
      }
    ],
    edges: [
      {
        id: 'shortest-path',
        when: (edge) => pathEdges.has(edge.id),
        appearance: { edge: { stroke: '#1d4ed8', strokeWidth: 3 } }
      }
    ]
  })
  route.replaceChildren(
    ...(path?.edgeIds.map((id) => {
      const item = document.createElement('li')
      item.textContent = String(id)
      return item
    }) ?? [])
  )
  route.hidden = pathEdges.size === 0
  status.value = path
    ? `${hopLabel(path.edgeIds.length)} · ${path.nodeIds.map(name).join(' → ')}`
    : `${name(targetId)} is unreachable from ${name(startId)} along outgoing links.`
}

function paintRings(): void {
  engine.applyLayoutResult(view.layout)
  fitRings()
  legend.replaceChildren(
    ...view.component.rings.flatMap(({ distance, nodeKeys }) => {
      const heading = document.createElement('dt')
      const members = document.createElement('dd')
      heading.textContent = hopLabel(distance)
      members.textContent = nodeKeys.map(name).join(', ')
      return [heading, members]
    })
  )
}

function paintSelection(): void {
  const startId = start.value
  const targetId = target.value
  if (view.component.rootKey !== startId) {
    view = createHopView(snapshot, startId)
    paintRings()
  }
  paintRoute(startId, targetId)
}

start.addEventListener('change', paintSelection)
target.addEventListener('change', paintSelection)
reset.addEventListener('click', () => {
  start.value = initialStart
  target.value = initialTarget
  paintSelection()
})
window.addEventListener('pageshow', () => {
  // The browser can restore both select values after dispatching pageshow.
  requestAnimationFrame(paintSelection)
})
new ResizeObserver(fitRings).observe(graph)
paintRings()
paintSelection()
