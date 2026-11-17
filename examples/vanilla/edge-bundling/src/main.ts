import { createGraphEngine } from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer,
  worldToScreen,
  type EdgeBundle
} from '@graphora/renderer'
import { createBundlingFixture } from '../../../shared/edge-bundling-fixture'
import './style.css'

function required<T extends Element>(selector: string): T {
  const value = document.querySelector<T>(selector)
  if (!value) throw new Error(`Missing ${selector}`)
  return value
}
const container = required<HTMLDivElement>('#graph'),
  status = required<HTMLOutputElement>('#status'),
  inspection = required<HTMLOutputElement>('#inspection'),
  members = required<HTMLOListElement>('#members'),
  focus = required<HTMLParagraphElement>('#focus')
const renderer = createEdgeBundlingRenderer(new CanvasGraphRenderer(), {
  enabled: true
})
const engine = createGraphEngine({
  graph: createBundlingFixture(80).graph,
  renderer,
  theme: {
    node: { radius: 4, strokeWidth: 1 },
    edge: {
      stroke: '#64748b',
      strokeWidth: 1,
      opacity: 0.5,
      arrow: { size: 5 }
    },
    label: { visible: false }
  }
})
let enabled = true,
  filtered = false,
  inspected: string | null = null,
  page = 0,
  edgeBudget = 5000
function show(bundle: EdgeBundle | null): void {
  inspected = bundle?.id ?? null
  members.replaceChildren()
  if (!bundle) {
    inspection.value = 'No corridor inspected.'
    return
  }
  page = Math.min(page, Math.max(0, Math.ceil(bundle.edges.length / 100) - 1))
  const start = page * 100,
    shown = bundle.edges.slice(start, start + 100)
  inspection.value = `${bundle.edges.length} visible edges, ${bundle.sourceEdges.length} original source edges. Showing ${start + 1}–${start + shown.length}.`
  inspection.dataset.count = String(bundle.edges.length)
  inspection.dataset.sourceIds = JSON.stringify(
    bundle.sourceEdges.map((edge) => edge.id)
  )
  for (const edge of shown) {
    const li = document.createElement('li'),
      button = document.createElement('button')
    li.textContent = `${String(edge.sourceId)} → ${String(edge.targetId)}; source ${edge.sourceEdges.map((item) => String(item.id)).join(', ')} `
    button.textContent = `Focus ${String(edge.id)}`
    button.addEventListener('click', () => {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        hoveredEdgeId: null,
        focusedEdgeId: edge.id,
        selectedEdgeIds: [edge.id]
      })
      focus.textContent = `Focused ${String(edge.id)}: restored original route.`
      focus.dataset.edgeId = String(edge.id)
    })
    li.append(button)
    members.append(li)
  }
}
function refresh(): void {
  const report = renderer.getBundlingReport()
  if (!report) return
  const edgeCount = engine.viewSnapshot().edges.length
  const metrics = report.metrics
  status.value = `${report.status}: ${edgeCount} visible edges, ${report.bundles.length} corridors. Detour ${metrics.detourRatio.toFixed(3)}×; estimated unique corridor ink ${metrics.straightLength ? Math.round((metrics.estimatedUniqueRoutedLength / metrics.straightLength) * 100) : 100}% of straight routes. ${report.fallbackReason ?? ''}`
  status.dataset.report = JSON.stringify({
    status: report.status,
    edges: edgeCount,
    bundles: report.bundles.length,
    metrics,
    sourceVersion: report.sourceVersion,
    view: report.view,
    zoom: engine.getViewport().zoom,
    focusedFallbacks: report.fallbackCounts.focus ?? 0,
    edgeBudget,
    fallbackReason: report.fallbackReason
  })
  const largest = [...report.bundles].sort(
    (a, b) => b.edges.length - a.edges.length
  )[0]
  if (largest) {
    const [a, b] = largest.corridor
    container.dataset.corridorPoint = JSON.stringify(
      worldToScreen(engine.getViewport(), {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2
      })
    )
  } else delete container.dataset.corridorPoint
  if (inspected)
    show(report.bundles.find((bundle) => bundle.id === inspected) ?? null)
  container.dataset.ready = 'true'
}
const disposeLifecycle = engine.onLifecycle('render:after', refresh)
engine.mount(container)
function resetViewport(): void {
  const view = engine.getViewport()
  engine.setViewport({
    ...view,
    center: { x: 0, y: 0 },
    zoom: Math.min(1, view.width / 800, view.height / 500)
  })
}
resetViewport()
// Capture inspection before the standard input helper updates selection/focus.
const inspectPointer = (event: PointerEvent) => {
  const box = container.getBoundingClientRect()
  const hit = renderer.pickBundle({
    x: event.clientX - box.left,
    y: event.clientY - box.top
  })
  if (hit) {
    page = 0
    show(hit.bundle)
  }
}
container.addEventListener('pointerdown', inspectPointer, { capture: true })
const disposeInput = attachGraphInput(container, engine, renderer)
required<HTMLButtonElement>('#inspect').addEventListener('click', () => {
  page = 0
  show(
    [...renderer.getBundlingReport()!.bundles].sort(
      (a, b) => b.edges.length - a.edges.length
    )[0] ?? null
  )
})
required<HTMLButtonElement>('#toggle').addEventListener('click', () => {
  enabled = !enabled
  renderer.setEdgeBundling({ enabled, maxEdges: edgeBudget })
  required('#toggle').textContent = enabled
    ? 'Use individual edges'
    : 'Bundle edges'
  if (!enabled) show(null)
})
required<HTMLButtonElement>('#budget').addEventListener('click', () => {
  edgeBudget = edgeBudget === 5000 ? 15000 : 5000
  renderer.setEdgeBundling({ enabled, maxEdges: edgeBudget })
  required('#budget').textContent =
    edgeBudget === 5000
      ? 'Allow 15,000 edges (costly opt-in)'
      : 'Restore 5,000 edge budget'
})
required<HTMLButtonElement>('#clear').addEventListener('click', () => {
  engine.setInteractionState({
    ...engine.getInteractionState(),
    hoveredNodeId: null,
    hoveredEdgeId: null,
    focusedNodeId: null,
    focusedEdgeId: null,
    selectedNodeIds: [],
    selectedEdgeIds: [],
    highlightedNodeIds: [],
    highlightedEdgeIds: []
  })
  focus.textContent = 'No focused edge.'
  delete focus.dataset.edgeId
})
required<HTMLButtonElement>('#filter').addEventListener('click', () => {
  filtered = !filtered
  engine.setViewFilters(
    filtered
      ? [
          {
            id: 'branch-zero',
            kind: 'edge-filter',
            predicate: (edge) => String(edge.id).endsWith('-0')
          }
        ]
      : []
  )
  show(null)
})
required<HTMLButtonElement>('#zoom').addEventListener('click', () => {
  const view = engine.getViewport()
  engine.setViewport({ ...view, zoom: Math.min(view.maxZoom, view.zoom * 2) })
  show(null)
})
for (const [id, count] of [
  ['small', 80],
  ['medium', 1000],
  ['large', 5000]
] as const)
  required<HTMLButtonElement>('#' + id).addEventListener('click', () => {
    engine.loadGraph(createBundlingFixture(count).graph)
    engine.setViewFilters([])
    filtered = false
    show(null)
    resetViewport()
  })
for (const [id, delta] of [
  ['previous', -1],
  ['next', 1]
] as const)
  required<HTMLButtonElement>('#' + id).addEventListener('click', () => {
    page = Math.max(0, page + delta)
    show(
      renderer
        .getBundlingReport()
        ?.bundles.find((bundle) => bundle.id === inspected) ?? null
    )
  })
required<HTMLButtonElement>('#export').addEventListener('click', () => {
  const image = renderer.exportSvg({ scope: 'viewport', layers: 'none' })
  status.dataset.svg = image.svg
  status.dataset.imageUrl = image.dataUrl
})
window.addEventListener(
  'pagehide',
  () => {
    container.removeEventListener('pointerdown', inspectPointer, {
      capture: true
    })
    disposeInput()
    disposeLifecycle()
    engine.destroy()
  },
  { once: true }
)
