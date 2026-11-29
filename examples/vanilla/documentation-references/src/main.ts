import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphResultList,
  createGraphExploration,
  type ExplorationTarget,
  type GraphResultListRow
} from '@graphspotlight/interactions'
import {
  createCategoricalStyleScale,
  createViewport,
  fitBounds
} from '@graphspotlight/renderer'
import { attachInvestigationTable } from '../../../shared/graph-table.js'
import '../../../shared/graph-table.css'
import {
  categories,
  dataset,
  documentGraph,
  documentPositions,
  initialTopic,
  sourceUrl,
  type DocumentData,
  type ReferenceData
} from './data.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = element<HTMLDivElement>('graph')
const topic = element<HTMLSelectElement>('topic')
for (const item of dataset.documents) {
  const option = document.createElement('option')
  option.value = item.id
  option.textContent = `${item.title} (${item.category})`
  topic.append(option)
}
topic.value = initialTopic
const palette = createCategoricalStyleScale({
  categories,
  colors: ['#1d4ed8', '#047857', '#a21caf'],
  missing: '#64748b'
})
const renderer = new DemoShellRenderer<DocumentData, ReferenceData>()
const engine = createGraphEngine({
  graph: documentGraph,
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight
  }),
  theme: {
    node: { radius: 17 },
    edge: { curved: true },
    label: { fontSize: 11, maxWidth: 82, maxLines: 2 }
  }
})
function styleTopic() {
  const target = topic.value
  engine.setStyleRules({
    nodes: [
      {
        id: 'document-directory',
        appearance: (node) => ({
          node: { fill: palette.map(node.data?.category) }
        })
      },
      {
        id: 'chosen-document',
        when: (node) => node.id === target,
        appearance: {
          node: { stroke: '#0f415c', strokeWidth: 3 },
          label: { fontWeight: '700' }
        }
      }
    ],
    edges: [
      {
        id: 'incoming-references',
        when: (edge) => edge.target === target,
        appearance: {
          edge: { stroke: '#0f415c', strokeWidth: 3 },
          label: { fill: '#0f415c', fontWeight: '700' }
        }
      }
    ]
  })
}
styleTopic()
engine.mount(surface)
let table = attachInvestigationTable(element('graph-table'), engine)
const exploration = createGraphExploration(engine, {
  nodeText: (node) => `${node.data?.title ?? ''} ${node.data?.category ?? ''}`,
  edgeText: (edge) =>
    `${edge.data?.label ?? ''} ${edge.data?.destination ?? ''}`,
  subscribe(refresh) {
    const source = engine.onAny(refresh)
    const runtime = engine.onAnyLifecycle((event) => {
      if (['view:changed', 'view:error', 'render:after'].includes(event.type))
        refresh()
    })
    return () => {
      source()
      runtime()
    }
  }
})
const events = new AbortController()
function activate(target: ExplorationTarget) {
  exploration.focus(target)
  exploration.select(target)
}
const search = attachGraphResultList(element('results'), {
  label: 'Document search results',
  onActivate: activate
})
const incoming = attachGraphResultList(element('incoming'), {
  label: 'Direct incoming authored references',
  onActivate: activate
})
const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick(pick) {
    if (pick?.type === 'node') activate({ type: 'node', nodeId: pick.nodeId })
    if (pick?.type === 'edge') activate({ type: 'edge', edgeId: pick.edgeId })
  }
})

function paragraph(parent: HTMLElement, text: string) {
  const node = document.createElement('p')
  node.textContent = text
  parent.append(node)
}
function sourceLink(parent: HTMLElement, path: string, line?: number) {
  const link = document.createElement('a')
  link.href = sourceUrl(path, line)
  link.textContent = `Immutable source: ${path}${line === undefined ? '' : `:${line}`}`
  parent.append(link)
}
for (const item of palette.legend) {
  if (item.kind === 'missing') continue // All admitted documents have a real directory category.
  const row = document.createElement('li')
  const swatch = document.createElement('span')
  swatch.className = 'swatch'
  swatch.style.backgroundColor = item.output
  const count = dataset.documents.filter(
    (document) => document.category === item.input
  ).length
  row.append(
    swatch,
    document.createTextNode(
      `${item.input ?? 'Unknown directory'} · ${count} documents`
    )
  )
  element('legend').append(row)
}
paragraph(
  element('provenance'),
  `${dataset.documents.length} actual documents · ${dataset.references.length} authored references · MIT · source ${dataset.provenance.revision.slice(0, 8)}. Private repository; source links require access. No customer usage claim.`
)
for (const [name, value] of Object.entries(dataset.provenance.policy))
  paragraph(element('source-policy'), `${name}: ${value}`)
sourceLink(element('source-policy'), dataset.provenance.licensePath)
paragraph(
  element('source-policy'),
  `MIT notice SHA-256: ${dataset.provenance.licenseSha256}`
)
const notice = document.createElement('pre')
notice.textContent = dataset.provenance.licenseText
element('source-policy').append(notice)

function available(target: ExplorationTarget) {
  const state = engine.getViewState()
  return (
    state.status === 'current' &&
    (target.type === 'node'
      ? state.snapshot.nodes.some((node) => node.id === target.nodeId)
      : state.snapshot.edges.some((edge) => edge.id === target.edgeId))
  )
}
function referenceRows(): GraphResultListRow[] {
  return engine
    .snapshot()
    .edges.filter((edge) => edge.target === topic.value)
    .map((edge) => {
      const target: ExplorationTarget = { type: 'edge', edgeId: edge.id }
      const enabled = available(target)
      return {
        key: `edge:${edge.key}`,
        target,
        label: `${edge.data!.source}:${edge.data!.line} → ${edge.data!.label}`,
        description: `Literal destination ${edge.data!.destination}; original link ID ${edge.id}`,
        available: enabled,
        unavailableReason: enabled ? null : 'Hidden by the graph table filter.'
      }
    })
}
let lastDetails = ''
function renderDetails() {
  const state = engine.getInteractionState()
  const targets: ExplorationTarget[] = [
    ...state.selectedNodeIds.map((nodeId) => ({
      type: 'node' as const,
      nodeId
    })),
    ...state.selectedEdgeIds.map((edgeId) => ({
      type: 'edge' as const,
      edgeId
    }))
  ]
  if (
    state.focusedNodeId !== null &&
    !state.selectedNodeIds.includes(state.focusedNodeId)
  )
    targets.push({ type: 'node', nodeId: state.focusedNodeId })
  if (
    state.focusedEdgeId !== null &&
    !state.selectedEdgeIds.includes(state.focusedEdgeId)
  )
    targets.push({ type: 'edge', edgeId: state.focusedEdgeId })
  const signature = JSON.stringify(targets)
  if (signature === lastDetails) return
  lastDetails = signature
  const panel = element('details')
  panel.replaceChildren()
  for (const target of targets) {
    const section = document.createElement('section')
    panel.append(section)
    if (target.type === 'node') {
      const node = engine.store.getNode(target.nodeId)
      if (node?.data) {
        paragraph(section, `${node.data.title} · ${node.data.category}`)
        paragraph(section, `Original document ID: ${node.id}`)
        paragraph(
          section,
          `Source file SHA-256: ${node.data.sha256}; ${node.data.bytes} bytes`
        )
        sourceLink(section, node.data.id)
      }
    } else {
      const edge = engine.store.getEdge(target.edgeId)
      if (edge?.data) {
        const item = edge.data
        paragraph(section, `Original link ID: ${edge.id}`)
        paragraph(section, `${item.source} → ${item.target}`)
        paragraph(
          section,
          `Line ${item.line}, occurrence ${item.ordinal}: [${item.label}](${item.destination})`
        )
        paragraph(
          section,
          `Fragment: ${item.fragment ?? '(none)'}; fragment existence is not checked.`
        )
        sourceLink(section, item.source, item.line)
      }
    }
  }
  if (!targets.length)
    paragraph(
      panel,
      'Activate a document or literal reference in the graph, lists or table.'
    )
}
function refresh() {
  const state = exploration.getState()
  const rows = state.items.map((item) => ({
    key: item.key,
    target: item.target,
    label: item.label,
    description:
      item.target.type === 'node'
        ? String(item.target.nodeId)
        : String(item.target.edgeId),
    available: item.visible && !state.stale,
    unavailableReason: item.hiddenReason
  }))
  search.update({
    status: rows.length ? 'ready' : 'empty',
    message: state.announcement,
    rows
  })
  const refs = referenceRows()
  incoming.update({
    status: refs.length ? 'ready' : 'empty',
    message: `${refs.length} direct authored links within this curated snapshot.`,
    rows: refs
  })
  renderDetails()
}
function fit() {
  const nodes = engine.viewSnapshot().nodes
  const positions = nodes.flatMap((node) =>
    node.position ? [node.position] : []
  )
  if (!positions.length) return
  const xs = positions.map((point) => point.x)
  const ys = positions.map((point) => point.y)
  const minX = Math.min(...xs) - 120
  const maxX = Math.max(...xs) + 120
  const minY = Math.min(...ys) - 50
  const maxY = Math.max(...ys) + 50
  engine.setViewport(
    fitBounds(
      engine.getViewport(),
      {
        minX,
        maxX,
        minY,
        maxY,
        width: maxX - minX,
        height: maxY - minY
      },
      { padding: 28 }
    )
  )
}
element<HTMLInputElement>('query').addEventListener(
  'input',
  (event) => {
    exploration.setQuery((event.target as HTMLInputElement).value)
  },
  { signal: events.signal }
)
topic.addEventListener(
  'change',
  () => {
    styleTopic()
    refresh()
  },
  { signal: events.signal }
)
element('fit').addEventListener('click', fit, { signal: events.signal })
element('reset').addEventListener(
  'click',
  () => {
    table.clearFilter()
    table.dispose()
    table = attachInvestigationTable(element('graph-table'), engine)
    element<HTMLInputElement>('query').value = ''
    exploration.setQuery('')
    topic.value = initialTopic
    styleTopic()
    engine.setInteractionState({})
    engine.applyLayoutResult({
      positions: engine.snapshot().nodes.map((node) => ({
        id: node.id,
        key: node.key,
        position: documentPositions.get(String(node.id))!
      })),
      bounds: null
    })
    fit()
    refresh()
  },
  { signal: events.signal }
)
const unsubscribe = exploration.subscribe(refresh)
fit()
refresh()
function dispose(event: PageTransitionEvent) {
  if (event.persisted) return
  window.removeEventListener('pagehide', dispose)
  events.abort()
  unsubscribe()
  exploration.destroy()
  detachInput()
  search.dispose()
  incoming.dispose()
  table.dispose()
  engine.destroy()
}
window.addEventListener('pagehide', dispose)
