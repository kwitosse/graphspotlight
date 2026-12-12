import { networkTheme, addServiceMarks } from '../../../shared/quick-start.js'
import {
  createGraphEngine,
  createGraphDiagnostics,
  type GraphViewEdgeAggregation
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  createGraphExploration,
  attachGraphCompanion
} from '@graphspotlight/interactions'
import { createViewport, worldToScreen } from '@graphspotlight/renderer'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const companion = document.querySelector<HTMLElement>('#companion')!
const renderer = new DemoShellRenderer<{ team: string }>()
addServiceMarks(renderer)
const engine = createGraphEngine({
  graph: {
    nodes: [
      {
        id: 'web',
        label: 'Web',
        position: { x: -100, y: 0 },
        data: { team: 'frontend' }
      },
      {
        id: 'api',
        label: 'API',
        position: { x: 100, y: 0 },
        data: { team: 'backend' }
      },
      {
        id: 'docs',
        label: 'Docs',
        position: { x: 0, y: 130 },
        data: { team: 'frontend' }
      }
    ],
    edges: [
      {
        id: 'calls',
        source: 'web',
        target: 'api',
        label: 'Calls API',
        directed: true
      },
      {
        id: 'links',
        source: 'docs',
        target: 'web',
        label: 'Links to Web',
        directed: true
      }
    ]
  },
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    center: { x: 0, y: 50 },
    zoom: 1
  }),
  theme: networkTheme
})
engine.mount(surface)
// Explicit demo opt-in: default disabled, no listener or clock until requested.
const diagnostics = createGraphDiagnostics(engine, {
  timings: true,
  maxEntries: 16
})
const diagnosticRead =
  document.querySelector<HTMLButtonElement>('#diagnostics-read')!
const diagnosticToggle = document.querySelector<HTMLButtonElement>(
  '#diagnostics-toggle'
)!
const diagnosticOutput = document.querySelector<HTMLElement>(
  '#diagnostics-output'
)!
const readDiagnostics = () => {
  diagnosticOutput.textContent = JSON.stringify(
    diagnostics.snapshot({ rendererReports: true }),
    null,
    2
  )
}
diagnosticRead.addEventListener('click', readDiagnostics)
diagnosticToggle.addEventListener('click', () => {
  const enabled = diagnosticToggle.getAttribute('aria-pressed') !== 'true'
  if (enabled) diagnostics.enable()
  else diagnostics.disable()
  diagnosticToggle.setAttribute('aria-pressed', String(enabled))
  readDiagnostics()
})
const exploration = createGraphExploration(engine, {
  nodeText: (node) => node.data?.team ?? '',
  subscribe(refresh) {
    const lifecycle = engine.onAnyLifecycle((event) => {
      if (
        event.type === 'render:after' ||
        event.type === 'view:changed' ||
        event.type === 'view:error'
      )
        refresh()
    })
    const source = engine.onAny(refresh)
    return () => {
      lifecycle()
      source()
    }
  }
})
let detachCompanion = attachGraphCompanion(companion, exploration)
const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick(pick) {
    if (pick?.type === 'node')
      exploration.focus({ type: 'node', nodeId: pick.nodeId })
    if (pick?.type === 'edge')
      exploration.focus({ type: 'edge', edgeId: pick.edgeId })
    exploration.refresh()
  }
})
let filtered = false
document.querySelector('#reorder')!.addEventListener('click', () => {
  const source = engine.snapshot()
  engine.loadGraph({
    nodes: [...source.nodes]
      .reverse()
      .map((node) => ({ ...node, position: node.position ?? undefined })),
    edges: [...source.edges].reverse()
  })
})
const filterButton = document.querySelector<HTMLButtonElement>('#filter')!
filterButton.addEventListener('click', () => {
  filtered = !filtered
  engine.setViewFilters(
    filtered
      ? [
          {
            id: 'team',
            kind: 'node-filter',
            predicate: (node) => node.data?.team !== 'backend'
          }
        ]
      : []
  )
  filterButton.setAttribute('aria-pressed', String(filtered))
})
document
  .querySelector('#remove')!
  .addEventListener('click', () => engine.store.removeNode('api'))
document.querySelector('#remount')!.addEventListener('click', () => {
  detachCompanion()
  detachCompanion = attachGraphCompanion(companion, exploration)
})
function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing ${selector}`)
  return element
}
const projectionStatus = required<HTMLOutputElement>('#projection-status'),
  projectionProof = required<HTMLPreElement>('#projection-proof'),
  projectionButton = required<HTMLButtonElement>('#projection')
let projected = false
function projectionEvidence(): void {
  const state = engine.getViewState()
  if (state.status !== 'current') {
    projectionStatus.value =
      'Projection view is stale: its explicit source evidence is no longer available.'
    return
  }
  const proofs = state.snapshot.provenance.edges.filter(
    (p) => p.kind === 'projection'
  )
  const evidence = {
    proofs,
    report: state.snapshot.projectionReport ?? null,
    sourceNodes: engine.snapshot().nodes.length,
    sourceEdges: engine.snapshot().edges.length,
    visibleEdges: state.snapshot.edges.map((e) => e.id),
    selectedEdges: engine.getInteractionState().selectedEdgeIds
  }
  projectionProof.textContent = JSON.stringify(evidence, null, 2)
  surface.dataset.projection = JSON.stringify(evidence)
  surface.dataset.samplePoint = JSON.stringify(
    worldToScreen(engine.getViewport(), { x: 25, y: 97.5 })
  )
}
const detachProjectionEvidence = engine.onLifecycle(
  'render:after',
  projectionEvidence
)
projectionButton.addEventListener('click', () => {
  const next = !projected
  const result = engine.setViewConfiguration(
    next
      ? [
          {
            id: 'hide-web',
            kind: 'node-filter',
            predicate: (node) => node.key !== 'web'
          }
        ]
      : [],
    undefined,
    next
      ? {
          id: 'docs-via-web',
          terminalNodeIds: ['docs', 'api'],
          viaNodeIds: ['web'],
          edgeIds: ['links', 'calls']
        }
      : null,
    null
  )
  if (!result.ok) {
    projectionStatus.value = String(result.error)
    return
  }
  projected = next
  filtered = false
  filterButton.setAttribute('aria-pressed', 'false')
  projectionButton.setAttribute('aria-pressed', String(projected))
  projectionStatus.value = projected
    ? 'One indirect Docs → API witness: Docs → Web → API. Web and both evidence edges are explicitly authorized; no source edge was added.'
    : 'Projection disabled. Original source graph restored.'
})
required('#projection-select').addEventListener('click', () => {
  const proof = engine
    .viewSnapshot()
    .provenance.edges.find((p) => p.kind === 'projection')
  if (!proof) {
    projectionStatus.value = 'No virtual relationship is currently visible.'
    return
  }
  engine.setInteractionState({
    selectedEdgeIds: [proof.visibleKey],
    focusedEdgeId: proof.visibleKey
  })
  projectionStatus.value = `Selected virtual relationship. Original evidence: ${proof.sourceEdgeKeys.join(' → ')}.`
  projectionEvidence()
})
surface.addEventListener('click', (event) => {
  const bounds = surface.getBoundingClientRect(),
    pick = engine.pick({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    })
  if (pick?.type === 'edge' && pick.provenance.kind === 'projection') {
    projectionStatus.value = `Picked virtual relationship: ${pick.provenance.witness.nodeKeys.join(' → ')}; edges ${pick.provenance.witness.edgeKeys.join(' → ')}.`
    projectionStatus.dataset.picked = pick.provenance.visibleKey
  }
  if (
    pick?.type === 'edge' &&
    pick.provenance.kind === 'aggregate' &&
    pick.provenance.aggregation
  ) {
    const summary = pick.provenance.aggregation
    aggregationStatus.value = `Picked summary: Count ${summary.count}, Sum ${summary.sum}; originals ${pick.provenance.sourceEdgeKeys.join(', ')}.`
    aggregationStatus.dataset.picked = pick.provenance.visibleKey
  }
})
required('#projection-export').addEventListener('click', () => {
  const before = JSON.stringify(engine.getViewport()),
    png = renderer.exportImage(),
    svg = renderer.exportSvg()
  required<HTMLImageElement>('#projection-png').src = png.dataUrl
  required<HTMLImageElement>('#projection-svg').src = svg.dataUrl
  projectionProof.dataset.svg = svg.svg
  projectionProof.dataset.cameraUnchanged = String(
    before === JSON.stringify(engine.getViewport())
  )
})
type Relation = { kind: string; weight: number }
const aggregationStatus = required<HTMLOutputElement>('#aggregation-status'),
  aggregationProof = required<HTMLPreElement>('#aggregation-proof')
const semanticAggregation: GraphViewEdgeAggregation<{ team: string }> = {
  id: 'service-request-types',
  key: (edge) => [(edge.data as Relation | undefined)?.kind ?? 'reference'],
  weight: (edge) => (edge.data as Relation | undefined)?.weight ?? 1
}
function aggregationEvidence(): void {
  const state = engine.getViewState()
  if (state.status !== 'current') return
  const snapshot = engine.snapshot(),
    proofs = state.snapshot.provenance.edges.flatMap((p) =>
      p.kind === 'aggregate' && p.aggregation ? [p] : []
    )
  const value = {
    proofs,
    report: state.snapshot.edgeAggregationReport ?? null,
    sourceVersion: snapshot.version,
    sourceEdges: snapshot.edges.map((edge) => ({
      id: edge.id,
      data: edge.data
    })),
    visibleEdgeIds: state.snapshot.edges.map((edge) => edge.id),
    selectedEdgeIds: engine.getInteractionState().selectedEdgeIds
  }
  aggregationProof.textContent = JSON.stringify(value, null, 2)
  surface.dataset.aggregation = JSON.stringify(value)
  surface.dataset.aggregationMidpoint = JSON.stringify(
    worldToScreen(engine.getViewport(), { x: -40, y: 0 })
  )
}
const detachAggregationEvidence = engine.onLifecycle(
  'render:after',
  aggregationEvidence
)
function clearProjectionControl(): void {
  projected = false
  filtered = false
  projectionButton.setAttribute('aria-pressed', 'false')
  filterButton.setAttribute('aria-pressed', 'false')
}
required('#aggregation-fixture').addEventListener('click', () => {
  engine.setViewConfiguration([], undefined, null, null)
  clearProjectionControl()
  engine.loadGraph({
    nodes: [
      {
        id: 'web',
        label: 'Web',
        position: { x: -100, y: 0 },
        data: { team: 'frontend' }
      },
      {
        id: 'api',
        label: 'API',
        position: { x: 100, y: 0 },
        data: { team: 'backend' }
      },
      {
        id: 'docs',
        label: 'Docs',
        position: { x: 0, y: 130 },
        data: { team: 'frontend' }
      }
    ],
    edges: [
      {
        id: 'calls',
        source: 'web',
        target: 'api',
        label: 'Calls API',
        data: { kind: 'http', weight: 2 }
      },
      {
        id: 'retry',
        source: 'web',
        target: 'api',
        label: 'Retry',
        data: { kind: 'http', weight: 3 }
      },
      {
        id: 'messages',
        source: 'web',
        target: 'api',
        label: 'Messages',
        data: { kind: 'queue', weight: 7 }
      },
      {
        id: 'links',
        source: 'docs',
        target: 'web',
        label: 'Links to Web',
        data: { kind: 'reference', weight: 1 }
      }
    ]
  })
  aggregationStatus.value =
    'Loaded four original relationships. Summarizing and filtering only change the view.'
})
required('#aggregation-enable').addEventListener('click', () => {
  const result = engine.setViewConfiguration(
    [],
    undefined,
    null,
    semanticAggregation
  )
  if (!result.ok) {
    aggregationStatus.value = String(result.error)
    return
  }
  clearProjectionControl()
  aggregationStatus.value =
    'Equivalent endpoint/direction/type relationships are summarized. Inspect Count, Sum and each original contribution.'
})
required('#aggregation-source').addEventListener('click', () => {
  engine.setInteractionState({ selectedEdgeIds: ['calls'] })
  aggregationStatus.value =
    'Selected original Calls; the summary represents that source selection.'
  aggregationEvidence()
})
required('#aggregation-select').addEventListener('click', () => {
  const proof = engine
    .viewSnapshot()
    .provenance.edges.find(
      (p) =>
        p.kind === 'aggregate' &&
        p.aggregation &&
        p.sourceEdgeKeys.includes('calls')
    )
  if (!proof) {
    aggregationStatus.value = 'No Calls summary is visible.'
    return
  }
  engine.setInteractionState({
    selectedEdgeIds: [proof.visibleKey],
    focusedEdgeId: proof.visibleKey
  })
  aggregationStatus.value = 'Selected the synthetic summary itself.'
  aggregationEvidence()
})
required('#aggregation-weight').addEventListener('click', () => {
  if (!engine.store.getEdge('calls')) return
  engine.store.updateEdgeData('calls', { kind: 'http', weight: 20 })
  aggregationStatus.value =
    'Calls weight is now 20. Summary membership and its direct selection stay unchanged.'
})
required('#aggregation-filter').addEventListener('click', () => {
  engine.setViewFilters([
    {
      id: 'hide-retry',
      kind: 'edge-filter',
      predicate: (edge) => edge.key !== 'retry'
    }
  ])
  aggregationStatus.value =
    'Retry is hidden; the remaining Calls singleton stays an original edge.'
})
required('#aggregation-disable').addEventListener('click', () => {
  engine.setViewConfiguration([], undefined, null, null)
  clearProjectionControl()
  aggregationStatus.value =
    'Original relationships restored; original selections remain source intent.'
})
window.addEventListener(
  'pagehide',
  () => {
    diagnostics.dispose()
    detachInput()
    detachProjectionEvidence()
    detachAggregationEvidence()
    detachCompanion()
    exploration.destroy()
    engine.destroy()
  },
  { once: true }
)
