import {
  analyzeWhatIf,
  getWhatIfStaleness,
  type TraversalDirection,
  type WhatIfAnalysis,
  type WhatIfEvidence
} from '@graphspotlight/analytics'
import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { observeDemoFit } from '../../../shared/demo-fit.js'
import { servicePlatform, type ServiceEdge, type ServiceNode } from './data.js'
import './style.css'

const $ = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const surface = $<HTMLDivElement>('#graph')
const rootSelect = $<HTMLSelectElement>('#root')
const directionSelect = $<HTMLSelectElement>('#direction')
const startButton = $<HTMLButtonElement>('#start')
const discardButton = $<HTMLButtonElement>('#discard')
const hypothesisInput = $<HTMLInputElement>('#hypothesis')
const modeText = $<HTMLParagraphElement>('#mode')
const nodeToggles = $<HTMLDivElement>('#node-toggles')
const edgeToggles = $<HTMLDivElement>('#edge-toggles')
const results = $<HTMLElement>('#results')
const sourceChangeButton = $<HTMLButtonElement>('#source-change')
const recomputeButton = $<HTMLButtonElement>('#recompute')
const stateOutput = $<HTMLOutputElement>('#state')

const renderer = new CanvasGraphRenderer<ServiceNode, ServiceEdge>()
const engine = createGraphEngine({
  graph: servicePlatform,
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight
  }),
  theme: {
    backgroundColor: '#ffffff',
    node: { radius: 20, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 2 },
    edge: {
      stroke: '#94a3b8',
      strokeWidth: 1.5,
      arrow: { end: true, size: 9 }
    },
    label: { fontSize: 12, maxWidth: 110, maxLines: 2 }
  },
  interactionStyles: {
    selection: { node: { stroke: '#0f172a', strokeWidth: 4 } },
    highlight: {
      node: { stroke: '#16a34a', strokeWidth: 4 },
      edge: { stroke: '#16a34a', strokeWidth: 4 }
    }
  }
})

/**
 * Application-owned scenario state. The engine store is never written by the
 * scenario: removals live only in these sets and in the style rules below.
 */
type Mode = 'browse' | 'scenario'
let mode: Mode = 'browse'
const removedNodes = new Set<string>()
const removedEdges = new Set<string>()
let analysis: WhatIfAnalysis | null = null
let savedSelection: {
  readonly selectedNodeIds: readonly GraphId[]
  readonly selectedEdgeIds: readonly GraphId[]
} | null = null
let shownRoute: WhatIfEvidence | null = null

const sets = () => {
  const a = analysis
  return {
    lost: new Set((a?.lostNodeIds ?? []).map(String)),
    rerouted: new Set((a?.reroutedNodeIds ?? []).map(String)),
    detached: new Set((a?.detachedEdgeIds ?? []).map(String)),
    inScope: a ? new Set(a.baseline.reachableNodeIds.map(String)) : null
  }
}
let derived = sets()
engine.setStyleRules({
  nodes: [
    {
      id: 'what-if-outside-scope',
      when: (node) =>
        derived.inScope !== null && !derived.inScope.has(String(node.id)),
      appearance: { node: { opacity: 0.3 }, label: { fill: '#94a3b8' } }
    },
    {
      id: 'what-if-root',
      when: (node) =>
        mode === 'scenario' && String(node.id) === rootSelect.value,
      appearance: { node: { stroke: '#0f172a', strokeWidth: 4 } }
    },
    {
      id: 'what-if-lost',
      when: (node) => derived.lost.has(String(node.id)),
      appearance: { node: { fill: '#dc2626' } }
    },
    {
      id: 'what-if-rerouted',
      when: (node) => derived.rerouted.has(String(node.id)),
      appearance: { node: { fill: '#d97706' } }
    },
    {
      id: 'what-if-removed',
      when: (node) => removedNodes.has(String(node.id)),
      appearance: {
        node: {
          fill: '#ffffff',
          stroke: '#64748b',
          strokeWidth: 2,
          opacity: 0.55
        },
        label: { fill: '#64748b' }
      }
    }
  ],
  edges: [
    {
      id: 'undirected-without-arrow',
      when: (edge) => !edge.directed,
      appearance: { edge: { arrow: { end: false } } }
    },
    {
      id: 'what-if-removed-edge',
      when: (edge) =>
        removedEdges.has(String(edge.id)) ||
        derived.detached.has(String(edge.id)),
      appearance: {
        edge: { stroke: '#94a3b8', strokeDash: [6, 5], opacity: 0.55 }
      }
    }
  ]
})
engine.mount(surface)
const stopFit = observeDemoFit(
  surface,
  engine,
  () => engine.store.getBounds(),
  {
    padding: { top: 36, bottom: 36, left: 60, right: 60 }
  }
)

const label = (id: GraphId) => engine.store.getNode(id)?.label ?? String(id)
const edgeLabel = (id: GraphId) => {
  const edge = engine.store.getEdge(id)
  return edge
    ? `${label(edge.source)} ${edge.directed ? '→' : '↔'} ${label(edge.target)}`
    : String(id)
}
/** Paths start at the root; a reverse question reads better in call order. */
const route = (
  path: { nodeIds: readonly GraphId[] },
  direction: TraversalDirection
) =>
  (direction === 'in' ? [...path.nodeIds].reverse() : path.nodeIds)
    .map(label)
    .join(direction === 'both' ? ' – ' : ' → ')

for (const node of engine.snapshot().nodes) {
  const option = document.createElement('option')
  option.value = String(node.id)
  option.textContent = node.label ?? String(node.id)
  rootSelect.append(option)
}
rootSelect.value = 'storefront'

function renderToggles() {
  const snapshot = engine.snapshot()
  const build = (
    container: HTMLElement,
    items: readonly { id: GraphId }[],
    removed: Set<string>,
    text: (id: GraphId) => string,
    kind: 'node' | 'edge'
  ) => {
    container.replaceChildren(
      ...items.map(({ id }) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = text(id)
        button.dataset[kind] = String(id)
        button.disabled = mode !== 'scenario'
        button.setAttribute('aria-pressed', String(removed.has(String(id))))
        button.addEventListener('click', () => toggle(kind, String(id)))
        return button
      })
    )
  }
  build(nodeToggles, snapshot.nodes, removedNodes, label, 'node')
  build(edgeToggles, snapshot.edges, removedEdges, edgeLabel, 'edge')
}

function hypothesis() {
  const typed = hypothesisInput.value.trim()
  if (typed) return typed
  const names = [
    ...[...removedNodes].map(label),
    ...[...removedEdges].map(edgeLabel)
  ]
  return names.length ? `Without ${names.join(', ')}` : 'Nothing removed yet'
}

function compute() {
  shownRoute = null
  analysis =
    mode === 'scenario'
      ? analyzeWhatIf(
          engine.snapshot(),
          {
            hypothesis: hypothesis(),
            removedNodeIds: [...removedNodes],
            removedEdgeIds: [...removedEdges]
          },
          {
            roots: [rootSelect.value],
            direction: directionSelect.value as TraversalDirection,
            maxWork: 50_000,
            maxEvidence: 12
          }
        )
      : null
  refresh()
}

function toggle(kind: 'node' | 'edge', id: string) {
  if (mode !== 'scenario') return
  const target = kind === 'node' ? removedNodes : removedEdges
  if (target.has(id)) target.delete(id)
  else target.add(id)
  compute()
}

function showRoute(item: WhatIfEvidence | null) {
  shownRoute = item
  const path = item ? (item.alternativePath ?? item.baselinePath) : null
  engine.setInteractionState({
    ...engine.getInteractionState(),
    highlightedNodeIds: path?.nodeIds ?? [],
    highlightedEdgeIds: path?.edgeIds ?? []
  })
  refresh()
}

function renderResults() {
  const snapshot = engine.snapshot()
  if (!analysis) {
    results.dataset.status = 'idle'
    results.replaceChildren(
      Object.assign(document.createElement('p'), {
        textContent:
          'No scenario yet. Start a what-if, then remove nodes or links by clicking them on the graph or in the lists.'
      })
    )
    return
  }
  const staleness = getWhatIfStaleness(analysis, snapshot)
  results.dataset.status = staleness
  const a = analysis
  const fragment = document.createDocumentFragment()
  const heading = document.createElement('h2')
  heading.textContent =
    staleness === 'stale' ? 'Result is stale' : 'Scenario vs baseline'
  fragment.append(heading)
  if (staleness === 'stale') {
    const warning = document.createElement('p')
    warning.className = 'stale'
    warning.textContent = `The source graph changed after this result was computed (data version ${String(a.sourceVersion)} → ${String(snapshot.version)}). The numbers below describe the old topology. Recompute or discard.`
    fragment.append(warning)
  }
  const directionText = {
    out: 'what it can still reach (following calls)',
    in: 'who can still reach it (reverse)',
    both: 'connectivity ignoring direction'
  }[a.direction]
  const facts: [string, string][] = [
    ['Hypothesis', a.hypothesis],
    ['Scope', `${a.roots.map(label).join(', ') || 'none'}: ${directionText}`],
    ['Data state', `source version ${String(a.sourceVersion)}`],
    [
      'Removed',
      [...a.removedNodeIds.map(label), ...a.removedEdgeIds.map(edgeLabel)].join(
        ', '
      ) || 'nothing'
    ],
    [
      'Reachable',
      `${String(a.baseline.reachableNodeIds.length)} before → ${String(a.scenario.reachableNodeIds.length)} in scenario (entry point included)`
    ],
    [
      'Components',
      `${String(a.baseline.componentCount)} before → ${String(a.scenario.componentCount)} in scenario`
    ],
    ['Result', a.message]
  ]
  const list = document.createElement('dl')
  for (const [term, value] of facts) {
    const dt = document.createElement('dt')
    dt.textContent = term
    const dd = document.createElement('dd')
    dd.textContent = value
    dd.dataset.fact = term.toLowerCase().replace(/\s+/g, '-')
    list.append(dt, dd)
  }
  fragment.append(list)
  for (const kind of ['lost', 'rerouted'] as const) {
    const ids = kind === 'lost' ? a.lostNodeIds : a.reroutedNodeIds
    const title = document.createElement('h3')
    title.textContent =
      kind === 'lost'
        ? `No route left (${String(ids.length)})`
        : `Reachable on another route (${String(ids.length)})`
    const items = document.createElement('ol')
    items.dataset.kind = kind
    for (const evidence of a.evidence.filter((item) => item.kind === kind)) {
      const li = document.createElement('li')
      li.dataset.node = String(evidence.nodeId)
      li.append(label(evidence.nodeId))
      const show = document.createElement('button')
      show.type = 'button'
      const active = shownRoute?.nodeId === evidence.nodeId
      show.textContent = active ? 'Hide route' : 'Show route'
      show.setAttribute('aria-pressed', String(active))
      show.disabled = staleness === 'stale'
      show.addEventListener('click', () => showRoute(active ? null : evidence))
      li.append(show)
      const before = document.createElement('span')
      before.className = 'route'
      before.textContent = `Before: ${route(evidence.baselinePath, a.direction)}`
      li.append(before)
      const after = document.createElement('span')
      after.className = 'route'
      after.textContent = evidence.alternativePath
        ? `Alternative: ${route(evidence.alternativePath, a.direction)}`
        : 'Alternative: none in this scenario'
      li.append(after)
      items.append(li)
    }
    if (ids.length === 0) {
      const li = document.createElement('li')
      li.textContent = 'None.'
      items.append(li)
    }
    fragment.append(title, items)
  }
  if (a.evidenceTruncated) {
    const note = document.createElement('p')
    note.textContent = `Route evidence is limited to ${String(a.evidence.length)} entries.`
    fragment.append(note)
  }
  results.replaceChildren(fragment)
}

function refresh() {
  derived = sets()
  engine.refreshStyles()
  const snapshot = engine.snapshot()
  const staleness = analysis ? getWhatIfStaleness(analysis, snapshot) : null
  startButton.disabled = mode === 'scenario'
  discardButton.disabled = mode !== 'scenario'
  hypothesisInput.disabled = mode !== 'scenario'
  recomputeButton.hidden = staleness !== 'stale'
  modeText.textContent =
    mode === 'scenario'
      ? 'What-if active: click a node or link on the graph (or below) to remove or restore it. Nothing in the source graph changes.'
      : 'Select items freely. Start a what-if to remove nodes or links hypothetically.'
  renderToggles()
  renderResults()
  const interaction = engine.getInteractionState()
  stateOutput.dataset.state = JSON.stringify({
    mode,
    status: staleness ?? 'idle',
    hypothesis: analysis?.hypothesis ?? null,
    removedNodeIds: [...removedNodes],
    removedEdgeIds: [...removedEdges],
    lostNodeIds: analysis?.lostNodeIds ?? [],
    reroutedNodeIds: analysis?.reroutedNodeIds ?? [],
    sourceVersion: snapshot.version,
    nodeCount: snapshot.nodes.length,
    edgeCount: snapshot.edges.length,
    positions: snapshot.nodes.map(({ id, position }) => ({ id, position })),
    selectedNodeIds: interaction.selectedNodeIds,
    selectedEdgeIds: interaction.selectedEdgeIds,
    highlightedEdgeIds: interaction.highlightedEdgeIds,
    viewport: engine.getViewport()
  })
  stateOutput.value =
    mode === 'scenario'
      ? `${String(removedNodes.size)} nodes and ${String(removedEdges.size)} links hypothetically removed.`
      : `${String(interaction.selectedNodeIds.length + interaction.selectedEdgeIds.length)} items selected.`
}

startButton.addEventListener('click', () => {
  const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
  savedSelection = { selectedNodeIds, selectedEdgeIds }
  mode = 'scenario'
  hypothesisInput.value = ''
  compute()
  hypothesisInput.focus()
})
discardButton.addEventListener('click', () => {
  mode = 'browse'
  removedNodes.clear()
  removedEdges.clear()
  hypothesisInput.value = ''
  analysis = null
  shownRoute = null
  engine.setInteractionState({
    ...engine.getInteractionState(),
    ...(savedSelection ?? { selectedNodeIds: [], selectedEdgeIds: [] }),
    highlightedNodeIds: [],
    highlightedEdgeIds: []
  })
  savedSelection = null
  refresh()
  startButton.focus()
})
hypothesisInput.addEventListener('change', compute)
rootSelect.addEventListener('change', compute)
directionSelect.addEventListener('change', compute)
recomputeButton.addEventListener('click', compute)
sourceChangeButton.addEventListener('click', () => {
  // A real source update: the canonical store changes, the scenario does not.
  engine.store.addEdge({
    id: 'catalog-primary',
    source: 'catalog',
    target: 'db-primary',
    directed: true,
    data: { meaning: 'reads primary when the replica lags' }
  })
  sourceChangeButton.disabled = true
  refresh()
})

const detachInput = attachGraphInput(surface, engine, renderer, {
  // Scenario clicks toggle removals instead of changing the saved selection.
  policy: () => ({ drag: false, selection: mode !== 'scenario' }),
  onClick(pick) {
    if (mode !== 'scenario') {
      queueMicrotask(refresh)
      return
    }
    if (pick?.type === 'node') toggle('node', String(pick.nodeId))
    if (pick?.type === 'edge') toggle('edge', String(pick.edgeId))
  }
})
refresh()

function dispose(event: PageTransitionEvent) {
  if (event.persisted) return
  window.removeEventListener('pagehide', dispose)
  stopFit()
  detachInput()
  engine.destroy()
}
window.addEventListener('pagehide', dispose)
