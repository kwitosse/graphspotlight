import { createGraphEngine } from '@graphspotlight/engine'
import {
  investigateGraph,
  projectGraphInvestigation,
  type DependencyCycleRoute,
  type GraphInvestigationProjection,
  type GraphInvestigationRequest,
  type GraphInvestigationResult,
  type InvestigationScope
} from '@graphspotlight/analytics'
import {
  attachGraphInput,
  attachGraphResultList
} from '@graphspotlight/interactions'
import { createViewport } from '@graphspotlight/renderer'
import {
  investigationGraph,
  type InvestigationNode,
  type InvestigationEdge
} from '../../../shared/investigation-data.js'
import { attachInvestigationTable } from '../../../shared/graph-table.js'
import { observeDemoFit } from '../../../shared/demo-fit.js'
import '../../../shared/graph-table.css'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const renderer = new DemoShellRenderer<InvestigationNode, InvestigationEdge>()
const engine = createGraphEngine({
  graph: investigationGraph,
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    center: { x: 0, y: 50 },
    zoom: Math.min(1, surface.clientWidth / 650)
  }),
  displayDetail: { mode: 'auto', nodeMinZoom: 0.2, nodeCountThreshold: 80 },
  theme: {
    node: { radius: 22, fill: '#2563eb' },
    label: { fontSize: 12, maxWidth: 90, maxLines: 2 }
  }
})
engine.setStyleRules({
  edges: [
    {
      id: 'explain-edge-ids-in-results',
      appearance: { label: { visible: false } }
    }
  ]
})
engine.mount(surface)
const stopFit = observeDemoFit(
  surface,
  engine,
  () => engine.store.getBounds(),
  {
    padding: 24,
    extent: 'rendered'
  }
)
const table = attachInvestigationTable(
  document.querySelector<HTMLElement>('#graph-table')!,
  engine
)
let result: GraphInvestigationResult | null = null
let error: string | null = null
let activeCycle: DependencyCycleRoute | null = null
let displayedCycles: readonly DependencyCycleRoute[] | undefined
const cycleEvidence = document.querySelector<HTMLElement>('#cycle-evidence')!
const cycleList = cycleEvidence.querySelector('ol')!
const cycleHeading = cycleEvidence.querySelector('h2')!
const cycleControl = document.querySelector<HTMLButtonElement>(
  '[data-analysis="cycles"]'
)!
const presenter = attachGraphResultList(
  document.querySelector<HTMLElement>('#results')!,
  {
    onActivate(target) {
      activeCycle = null
      table.focus(target)
      table.select(target)
      refresh()
    }
  }
)
const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick(pick) {
    if (pick?.type === 'node')
      table.focus({ type: 'node', nodeId: pick.nodeId })
    if (pick?.type === 'edge')
      table.focus({ type: 'edge', edgeId: pick.edgeId })
  }
})
for (const id of ['from', 'to']) {
  const select = document.querySelector<HTMLSelectElement>(`#${id}`)!
  for (const node of engine.snapshot().nodes) {
    const option = document.createElement('option')
    option.value = String(node.id)
    option.textContent = node.label ?? String(node.id)
    select.append(option)
  }
  select.value = id === 'from' ? 'web' : 'archive'
}
const value = (id: string) =>
  document.querySelector<HTMLSelectElement>(`#${id}`)!.value

function updateCycleRoutes(
  projection: GraphInvestigationProjection | null,
  currentView: boolean
) {
  const routes = result?.cycleEvidence?.routes
  if (displayedCycles !== routes) {
    if (cycleList.contains(document.activeElement)) cycleControl.focus()
    activeCycle = null
    displayedCycles = routes
    cycleEvidence.hidden = !routes?.length
    cycleList.replaceChildren(
      ...(routes ?? []).map((route) => {
        const item = document.createElement('li')
        const button = document.createElement('button')
        const steps = route.edgeIds.map(
          (id, i) => ` —[${id}]→ ${route.nodeIds[i + 1]}`
        )
        button.type = 'button'
        button.textContent = `Component ${route.componentIndex + 1}: ${route.nodeIds[0]}${steps.join('')}`
        button.addEventListener('click', () => {
          activeCycle = activeCycle === route ? null : route
          if (activeCycle)
            table.focus({ type: 'edge', edgeId: route.edgeIds[0] })
          refresh()
        })
        item.append(button)
        return item
      })
    )
  }
  if (!routes?.length) return
  const available = new Set(
    projection?.rows.filter((row) => row.available).map((row) => row.key)
  )
  const buttons = cycleList.querySelectorAll('button')
  routes.forEach((route, index) => {
    const button = buttons[index]
    const enabled =
      currentView &&
      projection?.staleReason === null &&
      route.edgeIds.every((id) => available.has(`edge:${id}`))
    if (!enabled && activeCycle === route) activeCycle = null
    if (!enabled && button === document.activeElement) cycleHeading.focus()
    button.disabled = !enabled
    button.setAttribute('aria-pressed', String(activeCycle === route))
  })
}

function refresh() {
  const source = engine.snapshot()
  const view = engine.getViewState()
  const visible =
    view.status === 'current' ? view.snapshot : view.lastCommittedSnapshot
  const projection = result
    ? projectGraphInvestigation(result, source, visible)
    : null
  updateCycleRoutes(projection, view.status === 'current')
  const nextNodes =
    view.status === 'current'
      ? (activeCycle?.nodeIds.slice(0, -1) ??
        projection?.highlightedNodeIds ??
        [])
      : []
  const nextEdges =
    view.status === 'current'
      ? (activeCycle?.edgeIds ?? projection?.highlightedEdgeIds ?? [])
      : []
  const rows =
    view.status === 'stale'
      ? projection?.rows.map((row) => ({
          ...row,
          available: false,
          unavailableReason: row.unavailableReason ?? 'Graph view unavailable.'
        }))
      : projection?.rows
  const interaction = engine.getInteractionState()
  if (
    JSON.stringify([
      interaction.highlightedNodeIds,
      interaction.highlightedEdgeIds
    ]) !== JSON.stringify([nextNodes, nextEdges])
  )
    engine.setInteractionState({
      ...interaction,
      highlightedNodeIds: nextNodes,
      highlightedEdgeIds: nextEdges
    })
  const displayError =
    error ??
    (view.status === 'stale'
      ? 'Graph view unavailable. Clear or correct the filter.'
      : null)
  table.setResults(rows ?? null)
  presenter.update(
    displayError
      ? {
          status: 'error',
          message: error
            ? `Analysis failed: ${error}. The previous result is retained.`
            : displayError,
          rows: rows ?? []
        }
      : (projection ?? {
          status: 'idle',
          message:
            'Choose an investigation. Clicking a result explicitly selects and focuses that item.',
          rows: []
        })
  )
  const state = document.querySelector<HTMLOutputElement>('#state')!
  state.dataset.state = JSON.stringify({
    sourceVersion: source.version,
    status: projection?.status ?? 'idle',
    staleReason: projection?.staleReason ?? null,
    resultNodeIds: result?.nodeIds ?? [],
    resultEdgeIds: result?.edgeIds ?? [],
    highlightedNodeIds: nextNodes,
    highlightedEdgeIds: nextEdges,
    viewport: engine.getViewport(),
    positions: source.nodes.map(({ id, position }) => ({ id, position })),
    focusedNodeId: interaction.focusedNodeId,
    focusedEdgeId: interaction.focusedEdgeId,
    selectedNodeIds: interaction.selectedNodeIds,
    selectedEdgeIds: interaction.selectedEdgeIds,
    scope: result?.scope ?? null,
    error
  })
  state.value = `${interaction.selectedNodeIds.length} nodes and ${interaction.selectedEdgeIds.length} edges selected independently.`
}
function run(kind: GraphInvestigationRequest['kind'], invalid = false) {
  error = null
  presenter.update({
    status: 'pending',
    message: 'Computing investigation…',
    rows: []
  })
  const scope = value('scope') as InvestigationScope
  const common = { scope }
  const request: GraphInvestigationRequest<InvestigationEdge> =
    kind === 'weighted-path'
      ? {
          ...common,
          kind,
          source: value('from'),
          target: value('to'),
          options: { weight: (edge) => (invalid ? -1 : (edge.data?.cost ?? 1)) }
        }
      : kind === 'k-shortest-paths'
        ? {
            ...common,
            kind,
            source: value('from'),
            target: value('to'),
            options: { k: 3, weight: (edge) => edge.data?.cost ?? 1 }
          }
        : kind === 'maximum-flow'
          ? {
              ...common,
              kind,
              source: value('from'),
              target: value('to'),
              options: { capacity: (edge) => edge.data?.capacity ?? 1 }
            }
          : kind === 'communities'
            ? {
                ...common,
                kind,
                containingNode: value('from'),
                options: { projection: 'undirected', seed: 7 }
              }
            : kind === 'critical-connections'
              ? { ...common, kind, projection: 'undirected' }
              : kind === 'ranking'
                ? { ...common, kind, topK: 5 }
                : { ...common, kind, cycleEvidence: {} }
  try {
    result = investigateGraph(engine.snapshot(), engine.viewSnapshot(), request)
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause)
  }
  refresh()
  if (kind === 'cycles' && !error && result?.cycleEvidence?.routes.length)
    cycleHeading.focus()
}
for (const button of Array.from(
  document.querySelectorAll<HTMLButtonElement>('[data-analysis]')
))
  button.addEventListener('click', () =>
    run(button.dataset.analysis as GraphInvestigationRequest['kind'])
  )
document.querySelector('#clear')!.addEventListener('click', () => {
  result = null
  error = null
  refresh()
})
const filterButton = document.querySelector('#filter')!
filterButton.addEventListener('click', () => {
  const filters = [...engine.getViewConfiguration().filters]
  const existing = filters.findIndex((filter) => filter.id === 'team')
  if (existing >= 0) filters.splice(existing, 1)
  else
    filters.push({
      id: 'team',
      kind: 'node-filter',
      predicate: (node) => node.data?.team !== 'Commerce'
    })
  const outcome = engine.setViewFilters(filters)
  if (outcome.ok)
    filterButton.setAttribute('aria-pressed', String(existing < 0))
})
document.querySelector('#larger-source')!.addEventListener('click', () => {
  engine.loadGraph({
    ...investigationGraph,
    nodes: [
      ...investigationGraph.nodes,
      ...Array.from({ length: 500 }, (_, index) => ({
        id: 1000 + index,
        label: `Sample ${String(index).padStart(3, '0')}`,
        position: {
          x: (index % 25) * 32 - 384,
          y: 310 + Math.floor(index / 25) * 32
        }
      }))
    ]
  })
})
document
  .querySelector('#remove')!
  .addEventListener('click', () =>
    engine.store.removeEdge('gateway-orders-fast')
  )
document
  .querySelector('#reset')!
  .addEventListener('click', () => engine.loadGraph(investigationGraph))
document
  .querySelector('#invalid')!
  .addEventListener('click', () => run('weighted-path', true))
const unsubscribe = engine.onAny(refresh)
const lifecycle = engine.onAnyLifecycle((event) => {
  if (
    event.type === 'view:changed' ||
    event.type === 'view:error' ||
    event.type === 'render:after'
  )
    refresh()
})
refresh()
function dispose(event: PageTransitionEvent) {
  if (event.persisted) return
  window.removeEventListener('pagehide', dispose)
  lifecycle()
  unsubscribe()
  stopFit()
  detachInput()
  table.dispose()
  presenter.dispose()
  engine.destroy()
}
window.addEventListener('pagehide', dispose)
