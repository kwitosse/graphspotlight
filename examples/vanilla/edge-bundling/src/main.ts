import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  createEdgeBundlingRenderer,
  worldToScreen,
  type EdgeBundle
} from '@graphspotlight/renderer'
import { createBundlingFixture } from '../../../shared/edge-bundling-fixture'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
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
  inspectButton = required<HTMLButtonElement>('#inspect'),
  focus = required<HTMLParagraphElement>('#focus')
const renderer = createEdgeBundlingRenderer(new DemoShellRenderer(), {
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
const memberRows = new Map<string, { item: HTMLLIElement; label: Text }>()

function show(bundle: EdgeBundle | null): void {
  inspected = bundle?.id ?? null
  if (!bundle) {
    inspection.value = 'No corridor inspected.'
    renderMembers([])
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
  renderMembers(shown)
}

function renderMembers(shown: EdgeBundle['edges']): void {
  const active = document.activeElement
  const previousRows = Array.from(members.children)
  const activeIndex = previousRows.findIndex((row) => row.contains(active))
  const shownKeys = new Set(shown.map((edge) => edge.key))
  for (const [key, row] of memberRows) {
    if (shownKeys.has(key)) continue
    row.item.remove()
    memberRows.delete(key)
  }

  for (const [index, edge] of shown.entries()) {
    const description = `${String(edge.sourceId)} → ${String(edge.targetId)}; source ${edge.sourceEdges.map((item) => String(item.id)).join(', ')} `
    let row = memberRows.get(edge.key)
    if (!row) {
      const item = document.createElement('li')
      const label = document.createTextNode(description)
      const button = document.createElement('button')
      const edgeId = edge.id
      button.textContent = `Focus ${String(edgeId)}`
      button.addEventListener('click', () => {
        engine.setInteractionState({
          ...engine.getInteractionState(),
          hoveredEdgeId: null,
          focusedEdgeId: edgeId,
          selectedEdgeIds: [edgeId]
        })
        focus.textContent = `Focused ${String(edgeId)}: restored original route.`
        focus.dataset.edgeId = String(edgeId)
      })
      item.append(label, button)
      row = { item, label }
      memberRows.set(edge.key, row)
    } else if (row.label.data !== description) {
      row.label.data = description
    }
    const current = members.children.item(index)
    if (row.item !== current) members.insertBefore(row.item, current)
  }

  if (activeIndex < 0 || active === document.activeElement) return
  if (active instanceof HTMLButtonElement && members.contains(active)) {
    active.focus({ preventScroll: true })
    return
  }
  // Focused graph edges leave the corridor while they use their original route.
  const nextIndex = Math.min(activeIndex, members.children.length - 1)
  const nearbyRows = [
    previousRows[activeIndex + 1],
    previousRows[activeIndex - 1],
    members.children[nextIndex]
  ]
  const next = nearbyRows.find((row) => row && members.contains(row))
  const returnTarget = next?.querySelector('button') ?? inspectButton
  returnTarget.focus()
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
inspectButton.addEventListener('click', () => {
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
