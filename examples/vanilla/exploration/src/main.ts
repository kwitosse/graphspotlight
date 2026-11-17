import { createGraphEngine, createGraphDiagnostics } from '@graphora/engine'
import {
  attachGraphInput,
  createGraphExploration,
  attachGraphCompanion
} from '@graphora/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphora/renderer'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const companion = document.querySelector<HTMLElement>('#companion')!
const renderer = new CanvasGraphRenderer<{ team: string }>()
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
  theme: {
    backgroundColor: '#f8fafc',
    node: { radius: 24, fill: '#0f766e' },
    label: { fontSize: 15 }
  }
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
      : null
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
window.addEventListener(
  'pagehide',
  () => {
    diagnostics.dispose()
    detachInput()
    detachProjectionEvidence()
    detachCompanion()
    exploration.destroy()
    engine.destroy()
  },
  { once: true }
)
