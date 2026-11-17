import { createGraphEngine } from '@graphora/engine'
import {
  investigateGraph,
  projectGraphInvestigation,
  type GraphInvestigationRequest,
  type GraphInvestigationResult,
  type InvestigationScope
} from '@graphora/analytics'
import {
  attachGraphInput,
  attachGraphResultList,
  createGraphExploration
} from '@graphora/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import {
  investigationGraph,
  type InvestigationNode,
  type InvestigationEdge
} from '../../../shared/investigation-data.js'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const renderer = new CanvasGraphRenderer<InvestigationNode, InvestigationEdge>()
const engine = createGraphEngine({
  graph: investigationGraph,
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    center: { x: 0, y: 50 },
    zoom: Math.min(1, surface.clientWidth / 650)
  }),
  displayDetail: { mode: 'auto' },
  theme: { node: { radius: 22, fill: '#2563eb' }, label: { fontSize: 12 } }
})
engine.mount(surface)
const exploration = createGraphExploration(engine)
let result: GraphInvestigationResult | null = null
let error: string | null = null
const presenter = attachGraphResultList(
  document.querySelector<HTMLElement>('#results')!,
  {
    onActivate(target) {
      exploration.focus(target)
      exploration.select(target)
      refresh()
    }
  }
)
const detachInput = attachGraphInput(surface, engine, renderer)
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
function refresh() {
  const source = engine.snapshot(),
    visible = engine.viewSnapshot()
  const projection = result
    ? projectGraphInvestigation(result, source, visible)
    : null
  const nextNodes = projection?.highlightedNodeIds ?? [],
    nextEdges = projection?.highlightedEdgeIds ?? []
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
  presenter.update(
    error
      ? {
          status: 'error',
          message: `Analysis failed: ${error}. The previous result is retained.`,
          rows: projection?.rows ?? []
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
            : { ...common, kind }
  try {
    result = investigateGraph(engine.snapshot(), engine.viewSnapshot(), request)
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause)
  }
  refresh()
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
let filtered = false
document.querySelector('#filter')!.addEventListener('click', () => {
  filtered = !filtered
  engine.setViewFilters(
    filtered
      ? [
          {
            id: 'team',
            kind: 'node-filter',
            predicate: (node) => node.data?.team !== 'Commerce'
          }
        ]
      : []
  )
  document
    .querySelector('#filter')!
    .setAttribute('aria-pressed', String(filtered))
  refresh()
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
  if (event.type === 'view:changed' || event.type === 'render:after') refresh()
})
refresh()
window.addEventListener(
  'pagehide',
  () => {
    lifecycle()
    unsubscribe()
    detachInput()
    presenter.dispose()
    exploration.destroy()
    engine.destroy()
  },
  { once: true }
)
