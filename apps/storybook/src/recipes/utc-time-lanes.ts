import type { GraphId, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import './utc-time-lanes.css'

const hour = 3_600_000
const start = Date.UTC(2026, 3, 14)
const hours = 48
const worldUnitsPerHour = 36
const plotPadding = 64
const plotWidth = hours * worldUnitsPerHour + plotPadding * 2
const tracks = [
  { id: 'entry', label: 'Intake' },
  { id: 'work', label: 'Processing' },
  { id: 'release', label: 'Release' }
] as const

type TimelineEvent = {
  readonly id: string
  readonly label: string
  readonly lane: string
  readonly at?: string | null
}
type Dependency = {
  readonly id: string
  readonly source: string
  readonly target: string
}
type PlacedEvent = {
  readonly atMs: number
  readonly lane: string
}
type PlacedDependency = { readonly backward: boolean }
type Diagnostic = {
  readonly kind: 'event' | 'dependency'
  readonly id: string
  readonly message: string
}

const compareIds = (a: { id: string }, b: { id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0

function utcMilliseconds(at: string): number | null {
  const parts = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d{3})?Z$/.exec(at)
  if (!parts) return null
  const canonical = parts[1] + (parts[2] ?? '.000') + 'Z'
  const value = Date.parse(canonical)
  return Number.isFinite(value) && new Date(value).toISOString() === canonical
    ? value
    : null
}

function uniqueIds(records: readonly { id: string }[], kind: string) {
  const ids = new Set<string>()
  for (const { id } of records) {
    if (!id || ids.has(id))
      throw new Error(`Invalid or repeated ${kind} ID: "${id}".`)
    ids.add(id)
  }
  return ids
}

export function createTimeLaneGraph(
  events: readonly TimelineEvent[],
  dependencies: readonly Dependency[]
) {
  if (events.length > 64 || dependencies.length > 128)
    throw new Error('The recipe supports up to 64 events and 128 dependencies.')
  const eventIds = uniqueIds(events, 'event')
  uniqueIds(dependencies, 'dependency')
  const diagnostics: Diagnostic[] = []
  const laneIds = new Set<string>(tracks.map(({ id }) => id))
  const occupied = new Map<string, number>()
  const rowCounts = new Map<string, number>()
  const candidates = []

  for (const event of [...events].sort(compareIds)) {
    const { id, label, lane, at } = event
    const atMs = at == null ? null : utcMilliseconds(at)
    const reason =
      at == null
        ? 'missing timestamp'
        : atMs === null
          ? 'expected a real UTC date and time ending in Z'
          : atMs < start || atMs >= start + hours * hour
            ? 'outside the 48-hour axis'
            : !laneIds.has(lane)
              ? 'unknown lane'
              : null
    if (reason !== null || atMs === null) {
      diagnostics.push({
        kind: 'event',
        id,
        message: `${label} is unplaced: ${reason}.`
      })
      continue
    }
    const timeInLane = `${lane}:${atMs}`
    const row = occupied.get(timeInLane) ?? 0
    occupied.set(timeInLane, row + 1)
    rowCounts.set(lane, Math.max(rowCounts.get(lane) ?? 0, row + 1))
    candidates.push({ id, label, lane, atMs, row })
  }

  let height = 0
  const lanes = tracks.map((track) => {
    const band = {
      ...track,
      top: height,
      height: 24 + 44 * (rowCounts.get(track.id) ?? 1)
    }
    height += band.height
    return band
  })
  const laneTops = new Map<string, number>(
    lanes.map(({ id, top }) => [id, top])
  )
  const nodes = candidates.map(({ id, label, lane, atMs, row }) => ({
    id,
    label,
    position: {
      x: ((atMs - start) / hour) * worldUnitsPerHour,
      y: laneTops.get(lane)! + 34 + row * 44
    },
    data: { atMs, lane }
  }))
  const positions = new Map(nodes.map((node) => [node.id, node]))
  const edges = []
  for (const edge of [...dependencies].sort(compareIds)) {
    const { id, source, target } = edge
    if (!eventIds.has(source) || !eventIds.has(target))
      throw new Error(`Dependency "${id}" refers to an unknown event.`)
    const from = positions.get(source)
    const to = positions.get(target)
    if (!from || !to) {
      diagnostics.push({
        kind: 'dependency',
        id,
        message: `${id} is unplaced: an endpoint has no position.`
      })
      continue
    }
    const backward = from.data.atMs > to.data.atMs
    if (backward)
      diagnostics.push({
        kind: 'dependency',
        id,
        message: `${from.label} → ${to.label} runs backward in UTC.`
      })
    edges.push({ ...edge, directed: true, data: { backward } })
  }
  const graph: RawGraph<PlacedEvent, PlacedDependency> = { nodes, edges }
  return { graph, lanes, height, diagnostics }
}

const fixture = [
  {
    id: 'dispatch',
    label: 'Dispatch',
    lane: 'entry',
    at: '2026-04-14T00:00:00Z'
  },
  { id: 'check', label: 'Check', lane: 'work', at: '2026-04-14T06:00:00Z' },
  {
    id: 'check-retry',
    label: 'Check',
    lane: 'work',
    at: '2026-04-14T06:01:00Z'
  },
  { id: 'index', label: 'Index', lane: 'work', at: '2026-04-14T06:00:00Z' },
  {
    id: 'assemble',
    label: 'Assemble',
    lane: 'work',
    at: '2026-04-14T18:00:00Z'
  },
  {
    id: 'publish',
    label: 'Publish',
    lane: 'release',
    at: '2026-04-15T18:00:00Z'
  },
  {
    id: 'rollback',
    label: 'Rollback',
    lane: 'release',
    at: '2026-04-15T12:00:00Z'
  },
  { id: 'signoff', label: 'Sign-off', lane: 'release' },
  {
    id: 'intake-note',
    label: 'Intake note',
    lane: 'entry',
    at: '2026-04-14T05:00:00'
  }
]
const dependencies = [
  { id: 'dispatch-check', source: 'dispatch', target: 'check' },
  { id: 'check-index', source: 'check', target: 'index' },
  { id: 'check-assemble', source: 'check', target: 'assemble' },
  { id: 'retry-assemble', source: 'check-retry', target: 'assemble' },
  { id: 'assemble-publish', source: 'assemble', target: 'publish' },
  { id: 'publish-rollback', source: 'publish', target: 'rollback' },
  { id: 'signoff-publish', source: 'signoff', target: 'publish' }
]

export function mountUtcTimeLanes(host: HTMLElement) {
  const { graph, lanes, height, diagnostics } = createTimeLaneGraph(
    fixture,
    dependencies
  )
  const doc = host.ownerDocument
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text?: string
  ) => {
    const node = doc.createElement(tag)
    if (text !== undefined) node.textContent = text
    return node
  }
  const button = (label: string) => {
    const item = make('button', label)
    item.type = 'button'
    return item
  }
  const section = make('section')
  section.className = 'utc-time-lanes'
  const controls = make('div')
  controls.className = 'utc-time-controls'
  const filterName = make('label', 'UTC window ')
  const select = make('select')
  const windows = [
    { label: 'Both days', from: start, to: start + hours * hour },
    { label: '14 April', from: start, to: start + 24 * hour },
    { label: '15 April', from: start + 24 * hour, to: start + hours * hour }
  ]
  for (const [index, window] of windows.entries()) {
    const option = make('option', window.label)
    option.value = String(index)
    select.append(option)
  }
  filterName.append(select)
  const earlier = button('Earlier 6 hours')
  const later = button('Later 6 hours')
  controls.append(filterName, earlier, later)

  const scroll = make('div')
  scroll.className = 'utc-time-scroll'
  scroll.tabIndex = 0
  scroll.setAttribute('role', 'region')
  scroll.setAttribute('aria-label', 'Scrollable UTC timeline')
  const plot = make('div')
  plot.style.width = `${plotWidth}px`
  const axis = make('div')
  axis.className = 'utc-time-axis'
  axis.setAttribute('aria-hidden', 'true')
  for (let tick = 0; tick <= hours; tick += 6) {
    const label = make(
      'span',
      new Date(start + tick * hour).toISOString().slice(5, 16).replace('T', ' ')
    )
    label.style.left = `${plotPadding + tick * worldUnitsPerHour}px`
    axis.append(label)
  }
  const chart = make('div')
  chart.className = 'utc-time-chart'
  chart.setAttribute('aria-hidden', 'true')
  chart.style.height = `${height}px`
  const bandLabels = make('div')
  bandLabels.className = 'utc-time-band-labels'
  bandLabels.setAttribute('aria-hidden', 'true')
  for (const { label, top } of lanes) {
    const name = make('span', label)
    name.style.top = `${top}px`
    bandLabels.append(name)
  }
  plot.append(axis, chart, bandLabels)
  scroll.append(plot)

  const status = make('p')
  status.setAttribute('role', 'status')
  const events = make('ul')
  events.setAttribute('aria-label', 'Visible events')
  const edges = make('ul')
  edges.setAttribute('aria-label', 'Visible dependencies')
  const warnings = make('ul')
  for (const { id, message } of diagnostics) {
    const warning = make('li', message)
    warning.dataset.diagnosticId = id
    warnings.append(warning)
  }
  section.append(
    controls,
    scroll,
    status,
    make('h2', 'Visible events'),
    events,
    make('h2', 'Dependencies'),
    edges,
    make('h2', 'Time diagnostics'),
    warnings
  )
  host.append(section)

  const renderer = new CanvasGraphRenderer<PlacedEvent, PlacedDependency>({
    pixelRatio: () => Math.min(doc.defaultView?.devicePixelRatio ?? 1, 2)
  })
  renderer.addLayer({
    id: 'utc-time-grid',
    type: 'canvas',
    coordinates: 'world',
    order: 'underlay',
    draw(context) {
      for (const [index, band] of lanes.entries()) {
        context.fillStyle = index % 2 === 0 ? '#eff6ff' : '#f8fafc'
        context.fillRect(-plotPadding, band.top, plotWidth, band.height)
      }
      context.strokeStyle = '#a9bfd4'
      for (let tick = 0; tick <= hours; tick += 6) {
        context.beginPath()
        context.moveTo(tick * worldUnitsPerHour, 0)
        context.lineTo(tick * worldUnitsPerHour, height)
        context.stroke()
      }
    }
  })
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: plotWidth,
      height,
      zoom: 1,
      center: { x: plotWidth / 2 - plotPadding, y: height / 2 }
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { fill: '#c9e7f3', stroke: '#204764', radius: 8 },
      edge: { stroke: '#3e6481', strokeWidth: 2 },
      label: { fill: '#143249' }
    },
    styleRules: {
      edges: [
        {
          id: 'utc-conflict',
          when: (edge) => edge.data?.backward === true,
          appearance: { edge: { stroke: '#a33021' } }
        }
      ]
    }
  })
  engine.mount(chart)

  const names = new Map<GraphId, string>(
    graph.nodes.map((node) => [node.id, node.label ?? String(node.id)])
  )
  const edgeButtons = new Map<GraphId, HTMLButtonElement>()
  const selected = () => engine.getInteractionState().selectedEdgeIds[0]
  function selectEdge(id: GraphId | undefined) {
    engine.setInteractionState({
      selectedEdgeIds: id === undefined ? [] : [id]
    })
    for (const [key, item] of edgeButtons)
      item.setAttribute('aria-pressed', String(key === id))
    engine.render()
  }

  function show(window: (typeof windows)[number]) {
    const result = engine.setViewFilters([
      {
        id: 'utc-time-lane-window',
        kind: 'node-filter',
        predicate(node) {
          const time = node.data?.atMs
          return time !== undefined && window.from <= time && time < window.to
        }
      }
    ])
    if (!result.ok) throw result.error
    const view = result.snapshot
    events.replaceChildren()
    for (const node of view.nodes) {
      const lane = lanes.find((track) => track.id === node.data?.lane)
      const label = `${node.label} · ${lane?.label} · ${new Date(node.data!.atMs).toISOString()}`
      const item = make('li', label)
      item.dataset.eventId = String(node.id)
      item.dataset.worldX = String(node.position!.x)
      item.dataset.worldY = String(node.position!.y)
      events.append(item)
    }
    edges.replaceChildren()
    edgeButtons.clear()
    const labelCounts = new Map<string, number>()
    const dependencies = view.edges.map((edge) => {
      const conflict = edge.data?.backward ? ' (time conflict)' : ''
      const label = `${names.get(edge.source)} → ${names.get(edge.target)}${conflict}`
      labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1)
      return { edge, label }
    })
    for (const { edge, label } of dependencies) {
      const item = make('li')
      const action = button(
        labelCounts.get(label) === 1 ? label : `${label} · ID ${edge.id}`
      )
      action.dataset.dependencyId = String(edge.id)
      action.addEventListener('click', () =>
        selectEdge(selected() === edge.id ? undefined : edge.id)
      )
      edgeButtons.set(edge.id, action)
      item.append(action)
      edges.append(item)
    }
    const current = selected()
    selectEdge(
      current !== undefined && edgeButtons.has(current) ? current : undefined
    )
    status.textContent = `${view.nodes.length} events, ${view.edges.length} dependencies · ${worldUnitsPerHour} world units per UTC hour.`
  }

  earlier.addEventListener('click', () => {
    scroll.scrollLeft -= 6 * worldUnitsPerHour
  })
  later.addEventListener('click', () => {
    scroll.scrollLeft += 6 * worldUnitsPerHour
  })
  select.addEventListener('change', () => show(windows[select.selectedIndex]!))
  chart.addEventListener('click', (event) => {
    const bounds = chart.getBoundingClientRect()
    const hit = engine.pick({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    })
    if (hit?.type === 'edge') selectEdge(hit.edge.id)
  })
  show(windows[0]!)
  return () => {
    engine.destroy()
    section.remove()
  }
}
