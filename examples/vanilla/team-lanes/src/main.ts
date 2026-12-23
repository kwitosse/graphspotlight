import { createGraphEngine, type GraphViewFilter } from '@graphspotlight/engine'
import { DagConstraintError, type GraphLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  worldToScreen
} from '@graphspotlight/renderer'
import {
  createLaneBandLayer,
  createTeamLaneLayout,
  LaneLayoutError,
  type TeamLaneLayout,
  type TeamLaneLayoutOptions
} from '../../../shared/team-lanes'
import {
  impactByTeam,
  insertService,
  measurements,
  teamGraph,
  TEAM_LABELS,
  TEAM_ORDER,
  type ServiceRecord
} from '../../../shared/team-lanes-data'
import './style.css'
import '../../../shared/layout-frame.css'
import {
  colorMode,
  watchColorMode
} from '../../../shared/product-appearance.js'

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing ${selector}`)
  return element
}
const container = required<HTMLDivElement>('#graph')
const status = required<HTMLOutputElement>('#status')
const impactOutput = required<HTMLOutputElement>('#impact')
const legend = required<HTMLOListElement>('#legend')
const diagnostics = required<HTMLPreElement>('#diagnostics')
const buttons = {
  filter: required<HTMLButtonElement>('#filter'),
  insert: required<HTMLButtonElement>('#insert'),
  resize: required<HTMLButtonElement>('#resize'),
  direction: required<HTMLButtonElement>('#direction'),
  conflict: required<HTMLButtonElement>('#conflict'),
  reset: required<HTMLButtonElement>('#reset')
}

const TEAM_FILLS: Record<string, string> = {
  platform: '#4338ca',
  payments: '#047857',
  checkout: '#c2410c',
  data: '#be185d',
  unassigned: '#475569'
}
// Labels sit below each body; the bottom padding reserves their space so a
// label never runs into the next lane's header.
const PADDING = { top: 6, right: 10, bottom: 22, left: 10 }
const MISSING = { id: 'unassigned', label: 'No owner (missing team)' }
const teamOf = (data: ServiceRecord | undefined) => data?.team ?? MISSING.id

const state = {
  hideData: false,
  inserted: false,
  enlarged: false,
  vertical: false,
  conflict: false,
  selected: null as string | null
}

// The wide Storybook frame shows the lanes side by side, with one service
// already selected.
const root = document.documentElement
const embedded = root.dataset.storybookEmbed !== undefined
const dark = embedded && colorMode(root) === 'dark'
if (embedded) {
  // Lane colors are chosen once, so a new appearance starts afresh.
  watchColorMode(root, () => location.reload())
  state.vertical = window.innerWidth > 640
  state.selected = 'postgres'
}

function layoutOptions(): TeamLaneLayoutOptions<ServiceRecord> {
  return {
    lane: (node) => node.data?.team,
    laneOrder: TEAM_ORDER,
    laneLabel: (id) => TEAM_LABELS[id] ?? id,
    missingLane: MISSING,
    direction: state.vertical ? 'TB' : 'LR',
    dag: state.conflict
      ? { constraints: { layers: [{ nodeId: 'payments-api', layer: 0 }] } }
      : undefined
  }
}
let lanes: TeamLaneLayout<ServiceRecord> = createTeamLaneLayout(layoutOptions())
const layout: GraphLayout<ServiceRecord> = {
  name: 'team-lanes-demo',
  capabilities: lanes.capabilities,
  run: (snapshot, context) => lanes.run(snapshot, context)
}

function styled(graph: ReturnType<typeof teamGraph>) {
  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({
      ...node,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: TEAM_FILLS[teamOf(node.data)],
          strokeWidth: 0
        }
      }
    }))
  }
}

const renderer = new CanvasGraphRenderer<ServiceRecord>(
  embedded ? { labels: { minZoom: 0 } } : {}
)
const engine = createGraphEngine<ServiceRecord>({
  renderer,
  layout,
  graph: styled(teamGraph()),
  theme: {
    backgroundColor: dark ? '#131e34' : undefined,
    label: {
      fill: dark ? '#f1f5fb' : '#172033',
      fontSize: 12,
      fontWeight: '600'
    },
    edge: {
      stroke: dark ? '#9ba9bf' : '#64748b',
      strokeWidth: 1.25,
      arrow: { end: true }
    }
  }
})
renderer.addLayer(
  createLaneBandLayer(
    () => lanes.getLaneGeometry(),
    dark
      ? {
          fills: ['#1b2450', '#12352f', '#3a2718', '#3b1c30'],
          missingFill: '#222d3d',
          headerFill: 'rgba(255, 255, 255, 0.08)',
          border: '#54647e',
          text: '#f1f5fb'
        }
      : {}
  )
)
// Highlight the selected service and everything that depends on it.
let impacted = new Set<string>()
renderer.addLayer({
  id: 'impact-outline',
  type: 'canvas',
  order: 'overlay',
  coordinates: 'world',
  draw(context, { snapshot }) {
    if (!state.selected) return
    const sizes = new Map(
      engine.getNodeMeasurements().map((m) => [String(m.id), m])
    )
    for (const node of snapshot.nodes) {
      const id = String(node.id)
      if (id !== state.selected && !impacted.has(id)) continue
      const size = sizes.get(id)
      if (!size || !node.position) continue
      context.strokeStyle = id === state.selected ? '#dc2626' : '#f59e0b'
      context.lineWidth = 3
      context.strokeRect(
        node.position.x - size.width / 2 - 3,
        node.position.y - size.height / 2 - 3,
        size.width + 6,
        size.height + 6
      )
    }
  }
})
engine.mount(container)
engine.updateNodeMeasurements(measurements())

const dataFilter: GraphViewFilter<ServiceRecord> = {
  id: 'hide-data-team',
  kind: 'node-filter',
  predicate: (node) => node.data?.team !== 'data'
}

let generation = 0
async function relayout(): Promise<void> {
  const current = ++generation
  container.dataset.ready = 'false'
  try {
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: PADDING }))
    await engine.runLayout({ fitToView: { padding: 24 } })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (current !== generation) return
    const geometry = lanes.getLaneGeometry()!
    delete status.dataset.error
    status.value =
      `${geometry.lanes.length} lanes, ${geometry.ranks.length} dependency stages, ` +
      `${geometry.crossLaneEdgeKeys.length} cross-team dependencies` +
      (geometry.stableBaselineUsed ? '; earlier stages kept' : '') +
      '.'
    // Keep the investigation current after inserts and filters.
    const visible = new Set(
      engine.viewSnapshot().nodes.map((n) => String(n.id))
    )
    if (state.selected)
      select(visible.has(state.selected) ? state.selected : null)
    renderLegend()
    publishEvidence()
    container.dataset.ready = 'true'
  } catch (error) {
    if (current !== generation) return
    status.dataset.error = 'true'
    status.value = explain(error)
    diagnostics.textContent = JSON.stringify(
      error instanceof DagConstraintError || error instanceof LaneLayoutError
        ? {
            name: error.name,
            kind: error.kind,
            nodeKeys: error.nodeKeys,
            message: error.message
          }
        : { error: String(error) },
      null,
      2
    )
    container.dataset.ready = 'error'
  }
}

function explain(error: unknown): string {
  if (error instanceof DagConstraintError)
    return `Stage conflict for ${error.nodeKeys.join(', ') || 'the graph'}: ${error.message} The previous arrangement stays in place.`
  if (error instanceof LaneLayoutError)
    return `Lane problem (${error.kind}): ${error.message}`
  return error instanceof Error ? error.message : String(error)
}

function renderLegend(): void {
  const geometry = lanes.getLaneGeometry()
  if (!geometry) return
  legend.replaceChildren(
    ...geometry.lanes.map((lane) => {
      const item = document.createElement('li')
      const notes = [
        lane.nodeKeys.length === 0 ? 'empty (kept so lanes do not jump)' : '',
        lane.missing ? 'services with no team value' : '',
        !lane.declared && !lane.missing ? 'not in the declared order' : ''
      ].filter(Boolean)
      item.textContent = `${lane.label}: ${lane.nodeKeys.length} services${notes.length ? ` (${notes.join('; ')})` : ''}`
      item.dataset.lane = lane.id
      return item
    })
  )
}

function publishEvidence(): void {
  const geometry = lanes.getLaneGeometry()!
  const view = engine.getViewport()
  const sizes = new Map(
    engine.getNodeMeasurements().map((m) => [String(m.id), m])
  )
  const toScreen = (rect: {
    x: number
    y: number
    width: number
    height: number
  }) => {
    const a = worldToScreen(view, { x: rect.x, y: rect.y })
    const b = worldToScreen(view, {
      x: rect.x + rect.width,
      y: rect.y + rect.height
    })
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }
  }
  container.dataset.lanes = JSON.stringify(
    geometry.lanes.map((lane) => ({
      id: lane.id,
      label: lane.label,
      missing: lane.missing,
      nodeKeys: lane.nodeKeys,
      rect: lane.rect,
      header: lane.header,
      screen: toScreen(lane.rect),
      headerScreen: toScreen(lane.header)
    }))
  )
  container.dataset.boxes = JSON.stringify(
    engine.viewSnapshot().nodes.map((node) => {
      const size = sizes.get(String(node.id))!
      return {
        id: String(node.id),
        fill: TEAM_FILLS[teamOf(node.data)],
        world: {
          x: node.position!.x - size.width / 2,
          y: node.position!.y - size.height / 2,
          width: size.width,
          height: size.height
        },
        screen: toScreen({
          x: node.position!.x - size.width / 2,
          y: node.position!.y - size.height / 2,
          width: size.width,
          height: size.height
        })
      }
    })
  )
  const labels = renderer.getLabelPlacements()
  status.dataset.report = JSON.stringify({
    direction: geometry.direction,
    lanes: geometry.lanes.map((l) => l.id),
    emptyLaneIds: geometry.emptyLaneIds,
    missingNodeKeys: geometry.missingNodeKeys,
    crossLaneEdgeKeys: geometry.crossLaneEdgeKeys,
    stableBaselineUsed: geometry.stableBaselineUsed,
    ranks: lanes
      .getDagDiagnostics()!
      .ranks.map((r) => ({ layer: r.layer, nodeKeys: r.nodeKeys })),
    labelPlacements: labels?.placements.length ?? null
  })
  diagnostics.textContent = JSON.stringify(geometry, null, 2)
}

function select(id: string | null): void {
  state.selected = id
  if (!id) {
    impacted = new Set()
    impactOutput.value = 'Select a service.'
    delete impactOutput.dataset.impact
  } else {
    const snapshot = engine.snapshot()
    const team = new Map(
      snapshot.nodes.map((n) => [String(n.id), teamOf(n.data)])
    )
    const grouped = impactByTeam(
      id,
      snapshot.edges.map((e) => ({
        source: String(e.source),
        target: String(e.target)
      })),
      (node) => team.get(node)!
    )
    impacted = new Set(Object.values(grouped).flat())
    const label = (lane: string) =>
      lane === MISSING.id ? 'nobody (no owner)' : (TEAM_LABELS[lane] ?? lane)
    const teams = Object.keys(grouped)
    impactOutput.value = teams.length
      ? `If ${id} fails, page ${teams.map(label).join(', ')}` +
        (embedded ? '.' : ': ') +
        (embedded ? [] : teams)
          .map((t) => `${label(t)} → ${grouped[t].join(', ')}`)
          .join('; ')
      : `Nothing depends on ${id}.`
    impactOutput.dataset.impact = JSON.stringify(grouped)
  }
  engine.refreshView()
}

container.addEventListener('click', (event) => {
  const box = container.getBoundingClientRect()
  const pick = engine.pick({
    x: event.clientX - box.left,
    y: event.clientY - box.top
  })
  select(pick?.type === 'node' ? String(pick.nodeId) : null)
})

function rebuild(): void {
  lanes = createTeamLaneLayout(layoutOptions())
}
function press(button: HTMLButtonElement, on: boolean): void {
  button.setAttribute('aria-pressed', String(on))
}

buttons.filter.addEventListener('click', () => {
  state.hideData = !state.hideData
  press(buttons.filter, state.hideData)
  engine.setViewFilters(state.hideData ? [dataFilter] : [])
  void relayout()
})
buttons.insert.addEventListener('click', () => {
  if (state.inserted) return
  state.inserted = true
  buttons.insert.disabled = true
  // One atomic store batch: existing nodes keep identity, so the layout can
  // reuse the last run as a baseline and keep earlier stages and order.
  insertService(engine, {
    [GRAPHORA_STYLE_ATTRIBUTE]: { fill: TEAM_FILLS.payments, strokeWidth: 0 }
  })
  void relayout()
})
buttons.resize.addEventListener('click', () => {
  state.enlarged = !state.enlarged
  press(buttons.resize, state.enlarged)
  engine.updateNodeMeasurements([
    { id: 'ledger', width: 104, height: state.enlarged ? 132 : 56 }
  ])
  void relayout()
})
buttons.direction.addEventListener('click', () => {
  state.vertical = !state.vertical
  press(buttons.direction, state.vertical)
  buttons.direction.textContent = state.vertical
    ? 'Flow left to right'
    : 'Flow top to bottom'
  rebuild()
  void relayout()
})
buttons.conflict.addEventListener('click', () => {
  state.conflict = true
  rebuild()
  void relayout()
})
buttons.reset.addEventListener('click', () => {
  Object.assign(state, {
    hideData: false,
    inserted: false,
    enlarged: false,
    vertical: false,
    conflict: false
  })
  for (const b of [buttons.filter, buttons.resize, buttons.direction])
    press(b, false)
  buttons.direction.textContent = 'Flow top to bottom'
  buttons.insert.disabled = false
  engine.setViewFilters([])
  engine.loadGraph(styled(teamGraph()))
  engine.updateNodeMeasurements(measurements())
  rebuild()
  select(null)
  void relayout()
})
window.addEventListener('pagehide', () => engine.destroy(), { once: true })
void relayout()
