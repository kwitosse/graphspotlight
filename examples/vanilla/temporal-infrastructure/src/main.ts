import {
  captureSavedView,
  createGraphEngine,
  parseSavedView,
  restoreSavedView
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import {
  createTemporalFilterCodec,
  createTemporalFilters,
  createTemporalIndexCache,
  evaluateTemporalMembership,
  eventsInQuery,
  formatInstant,
  normalizeTemporalState,
  parseInstant,
  readTemporalFilterState,
  sortEvents,
  type Lifetime,
  type TemporalEntry,
  type TemporalFilterState,
  type TemporalIssue,
  type TemporalMembership,
  type TemporalQuery
} from '../../../shared/temporal-window.js'
import {
  defaultInstant,
  events,
  infrastructureGraph,
  links,
  sites,
  timelineEnd,
  timelineStart,
  type SiteKind
} from './data.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import '../../../shared/plain-frame.css'
import './style.css'

const day = 86_400_000
const instant = (value: string) => {
  const parsed = parseInstant(value)
  if (typeof parsed !== 'number') throw new Error(`Bad fixture ${value}`)
  return parsed
}
const domain = { start: instant(timelineStart), end: instant(timelineEnd) }
const defaultState: TemporalFilterState = normalizeTemporalState({
  query: { mode: 'instant', at: instant(defaultInstant) },
  undated: 'hide'
})
const orderedEvents = sortEvents(events)

const $ = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const surface = $<HTMLDivElement>('#graph')
const form = $<HTMLFormElement>('#time-form')
const atInput = $<HTMLInputElement>('#at')
const fromInput = $<HTMLInputElement>('#from')
const toInput = $<HTMLInputElement>('#to')
const scrub = $<HTMLInputElement>('#scrub')
const undatedInput = $<HTMLInputElement>('#undated')
const formError = $<HTMLParagraphElement>('#form-error')
const counts = $<HTMLParagraphElement>('#counts')
const selectionText = $<HTMLParagraphElement>('#selection')
const savedText = $<HTMLTextAreaElement>('#saved')
const savedStatus = $<HTMLParagraphElement>('#saved-status')
const stateOutput = $<HTMLOutputElement>('#state')
const pick = $<HTMLSelectElement>('#pick')

const kindColors: Record<SiteKind, string> = {
  pop: '#2563eb',
  cabinet: '#0f766e',
  datacentre: '#7c3aed'
}
const embedded = document.documentElement.dataset.storybookEmbed !== undefined
const renderer = embedded ? new DemoShellRenderer() : new CanvasGraphRenderer()
const cache = createTemporalIndexCache()
const { codec, filterCodecIds } = createTemporalFilterCodec(cache)
const engine = createGraphEngine({
  graph: infrastructureGraph(),
  renderer,
  viewport: createViewport({
    width: surface.clientWidth || 720,
    height: surface.clientHeight || 420
  }),
  viewFilters: createTemporalFilters(defaultState, cache),
  theme: {
    backgroundColor: '#f8fafc',
    node: { radius: 15, stroke: '#ffffff', strokeWidth: 2 },
    edge: { stroke: '#64748b', strokeWidth: 2 },
    label: { fontSize: 12, fill: '#1e293b', maxWidth: 110, maxLines: 2 }
  },
  interactionStyles: {
    hover: { node: { stroke: '#f59e0b', strokeWidth: 3 } },
    selection: {
      node: { stroke: '#f59e0b', strokeWidth: 5 },
      edge: { stroke: '#f59e0b', strokeWidth: 5 }
    }
  }
})
engine.setStyleRules({
  nodes: [
    {
      id: 'site-kind',
      appearance: (node) => ({
        node: {
          fill: kindColors[(node.attributes.kind as SiteKind) ?? 'cabinet'],
          radius: node.attributes.kind === 'pop' ? 20 : 15,
          shape: node.attributes.kind === 'datacentre' ? 'square' : 'circle'
        }
      })
    }
  ],
  edges: [
    {
      id: 'link-kind',
      appearance: (edge) =>
        edge.attributes.kind === 'backbone'
          ? { edge: { stroke: '#334155', strokeWidth: 4 } }
          : { edge: { stroke: '#94a3b8', strokeWidth: 2 } }
    },
    {
      id: 'clipped-link',
      when: (edge) => {
        const entry = cache
          .forSource(engine.snapshot())
          .edges.get(String(edge.id))
        return entry?.kind === 'dated' && entry.clipped
      },
      appearance: { edge: { strokeDash: [6, 5] } }
    }
  ]
})
engine.mount(surface)

/* ---------- time state ---------- */

let current = defaultState
let pending: TemporalFilterState | null = null
let frame = 0
let viewUpdates = 0
let scrubInputs = 0

const toInputValue = (value: number) => formatInstant(value).slice(0, 19)
const fromInputValue = (value: string): number | null => {
  if (value === '') return null
  const parsed = parseInstant(`${value.length === 16 ? `${value}:00` : value}Z`)
  return typeof parsed === 'number' ? parsed : null
}
const describeInstant = (value: number) =>
  `${formatInstant(value).slice(0, 16).replace('T', ' ')} UTC`
const describeQuery = (query: TemporalQuery) =>
  query.mode === 'instant'
    ? `at ${describeInstant(query.at)}`
    : `overlapping ${describeInstant(query.from)} – ${describeInstant(query.to)} (end exclusive)`
const cursorOf = (query: TemporalQuery) =>
  query.mode === 'instant' ? query.at : query.from

/** Commit one state: one view refresh, no layout, no camera change. */
function commit(state: TemporalFilterState): void {
  const result = engine.setViewFilters(createTemporalFilters(state, cache))
  if (!result.ok) {
    showError(String(result.error))
    return
  }
  current = state
  viewUpdates++
  render()
}

/** Scrubbing coalesces to at most one view refresh per animation frame. */
function schedule(state: TemporalFilterState): void {
  pending = state
  if (frame !== 0) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const next = pending
    pending = null
    if (next) commit(next)
  })
}

function setQuery(query: TemporalQuery, coalesce = false): void {
  let state: TemporalFilterState
  try {
    state = normalizeTemporalState({ query, undated: current.undated })
  } catch (error) {
    showError((error as Error).message)
    return
  }
  showError(null)
  if (coalesce) schedule(state)
  else commit(state)
}

function showError(message: string | null): void {
  formError.hidden = message === null
  formError.textContent = message ?? ''
}

/* ---------- rendering ---------- */

function render(): void {
  const source = engine.snapshot()
  const index = cache.forSource(source)
  const membership = evaluateTemporalMembership(source, current, index)
  const { query } = current
  const instantMode = query.mode === 'instant'
  for (const radio of Array.from(
    form.querySelectorAll<HTMLInputElement>('input[name="mode"]')
  ))
    radio.checked = radio.value === query.mode
  $('#at-field').hidden = !instantMode
  $('#from-field').hidden = instantMode
  $('#to-field').hidden = instantMode
  atInput.required = instantMode
  fromInput.required = toInput.required = !instantMode
  if (instantMode) atInput.value = toInputValue(query.at)
  else {
    fromInput.value = toInputValue(query.from)
    toInput.value = toInputValue(query.to)
  }
  undatedInput.checked = current.undated === 'show'
  $('#scrub-label').textContent = instantMode
    ? 'Scrub moment'
    : 'Scrub range start (keeps its length)'
  scrub.value = String(Math.round(cursorOf(query)))
  scrub.setAttribute('aria-valuetext', describeInstant(cursorOf(query)))
  renderCounts(membership)
  renderLatestChange(cursorOf(query))
  renderTimeline(index.nodes, membership)
  renderEvents()
  renderSelection(membership)
  const cursor = cursorOf(query)
  $<HTMLButtonElement>('#previous-event').disabled = !orderedEvents.some(
    (event) => instant(event.at) < cursor
  )
  $<HTMLButtonElement>('#next-event').disabled = !orderedEvents.some(
    (event) => instant(event.at) > cursor
  )
  surface.dataset.viewUpdates = String(viewUpdates)
  surface.dataset.scrubInputs = String(scrubInputs)
  stateOutput.value = JSON.stringify({
    query:
      query.mode === 'instant'
        ? { mode: 'instant', at: formatInstant(query.at) }
        : {
            mode: 'range',
            from: formatInstant(query.from),
            to: formatInstant(query.to)
          },
    undated: current.undated,
    visibleNodeIds: membership.visibleNodeIds,
    visibleEdgeIds: membership.visibleEdgeIds
  })
}

/** In words for the Storybook frame: the date and what changed last. */
function renderLatestChange(at: number): void {
  const date = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  })
  const latest = orderedEvents.filter((event) => instant(event.at) <= at).at(-1)
  $('#scrub-date').textContent = date.format(at)
  $('#latest').textContent = latest
    ? `Latest change: ${latest.label} on ${date.format(instant(latest.at))}.`
    : 'The first sites are online.'
}

function renderCounts(membership: TemporalMembership): void {
  const { nodes, edges } = membership
  const hidden = [
    nodes.outsideTime && `${nodes.outsideTime} sites outside this time`,
    edges.outsideTime && `${edges.outsideTime} links outside this time`,
    current.undated === 'hide' &&
      nodes.undated &&
      `${nodes.undated} sites without a usable date`,
    current.undated === 'hide' &&
      edges.undated &&
      `${edges.undated} links without a usable date`,
    edges.endpointHidden &&
      `${edges.endpointHidden} links whose endpoint is hidden`
  ].filter(Boolean)
  counts.textContent =
    `${nodes.visible} of ${nodes.total} sites and ${edges.visible} of ${edges.total} links ${describeQuery(current.query)}.` +
    (hidden.length ? ` Hidden: ${hidden.join(', ')}.` : '')
}

const svgNs = 'http://www.w3.org/2000/svg'
function svg<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number>,
  text?: string
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(svgNs, name)
  for (const [key, value] of Object.entries(attributes))
    element.setAttribute(key, String(value))
  if (text !== undefined) element.textContent = text
  return element
}

const chart = { left: 140, right: 975, top: 34, row: 20 }
const xOf = (value: number) =>
  chart.left +
  ((Math.min(Math.max(value, domain.start), domain.end) - domain.start) /
    (domain.end - domain.start)) *
    (chart.right - chart.left)

function renderTimeline(
  entries: ReadonlyMap<string, TemporalEntry>,
  membership: TemporalMembership
): void {
  const height = chart.top + sites.length * chart.row + 8
  const root = svg('svg', {
    viewBox: `0 0 1000 ${height}`,
    role: 'img',
    'aria-label': `Lifetimes of ${sites.length} sites from 2018 to 2025 with ${events.length} events; current filter ${describeQuery(current.query)}.`
  })
  for (let year = 2018; year <= 2026; year++) {
    const x = xOf(instant(`${year}-01-01`))
    root.append(
      svg('line', { x1: x, x2: x, y1: 22, y2: height, class: 'grid' }),
      svg('text', { x, y: 14, class: 'year' }, String(year))
    )
  }
  for (const event of orderedEvents) {
    const x = xOf(instant(event.at))
    const marker = svg('circle', {
      cx: x,
      cy: 26,
      r: 4,
      class: `event ${event.kind}`
    })
    marker.append(svg('title', {}, `${event.label} · ${event.at}`))
    root.append(marker)
  }
  const visible = new Set(membership.visibleNodeIds.map(String))
  sites.forEach((site, row) => {
    const y = chart.top + row * chart.row
    const entry = entries.get(site.id)
    root.append(
      svg(
        'text',
        {
          x: chart.left - 8,
          y: y + 13,
          class: `row-label${visible.has(site.id) ? '' : ' hidden-row'}`
        },
        site.name
      )
    )
    if (entry?.kind !== 'dated') {
      root.append(
        svg(
          'text',
          { x: chart.left + 4, y: y + 13, class: 'undated-text' },
          `no usable date (${issueText(entry?.kind === 'undated' ? entry.issue : 'missing-start')})`
        )
      )
      return
    }
    const bar = lifetimeBar(entry.lifetime, y, site.kind, visible.has(site.id))
    root.append(bar)
  })
  const { query } = current
  if (query.mode === 'range')
    root.append(
      svg('rect', {
        x: xOf(query.from),
        y: 20,
        width: Math.max(2, xOf(query.to) - xOf(query.from)),
        height: height - 20,
        class: 'window'
      })
    )
  else {
    const x = xOf(query.at)
    root.append(
      svg('line', { x1: x, x2: x, y1: 18, y2: height, class: 'cursor' })
    )
  }
  $('#timeline-chart').replaceChildren(root)
}

function lifetimeBar(
  lifetime: Lifetime,
  y: number,
  kind: SiteKind,
  active: boolean
): SVGGElement {
  const group = svg('g', { class: active ? 'bar active' : 'bar' })
  const x1 = xOf(lifetime.start),
    x2 = xOf(lifetime.end)
  group.append(
    svg('rect', {
      x: x1,
      y: y + 4,
      width: Math.max(2, x2 - x1),
      height: 11,
      rx: 3,
      fill: kindColors[kind]
    })
  )
  if (!Number.isFinite(lifetime.end))
    group.append(
      svg('path', {
        d: `M${x2 - 1} ${y + 2} l8 7.5 l-8 7.5 z`,
        fill: kindColors[kind],
        'aria-hidden': 'true'
      })
    )
  return group
}

function renderEvents(): void {
  const inQuery = new Set(
    eventsInQuery(orderedEvents, current.query).map((event) => event.id)
  )
  const list = $('#events')
  list.replaceChildren(
    ...orderedEvents.map((event) => {
      const item = document.createElement('li')
      item.className = `${event.kind}${inQuery.has(event.id) ? ' current' : ''}`
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.event = event.id
      button.textContent = `${describeInstant(instant(event.at))} · ${event.label}`
      if (inQuery.has(event.id)) button.setAttribute('aria-current', 'true')
      button.addEventListener('click', () => jumpToEvent(event.id))
      item.append(button)
      return item
    })
  )
}

function jumpToEvent(id: string): void {
  const event = orderedEvents.find((candidate) => candidate.id === id)!
  // setInteractionState replaces the whole state: keep the selection.
  engine.setInteractionState({
    ...engine.getInteractionState(),
    highlightedNodeIds: event.itemType === 'node' ? [event.itemId] : [],
    highlightedEdgeIds: event.itemType === 'edge' ? [event.itemId] : []
  })
  setQuery({ mode: 'instant', at: instant(event.at) })
}

const issueLabels: Record<TemporalIssue | 'endpoint-clipped', string> = {
  'missing-start': 'start date missing',
  'invalid-time': 'not a valid date',
  'ambiguous-zone': 'local time without time zone',
  'empty-interval': 'ends before it starts',
  'no-common-lifetime': 'its endpoints never existed at the same time',
  'endpoint-clipped': 'shortened to its endpoints’ lifetime'
}
const issueText = (issue: TemporalIssue | 'endpoint-clipped') =>
  issueLabels[issue]

function renderIssues(): void {
  const index = cache.forSource(engine.snapshot())
  $('#issues').replaceChildren(
    ...index.issues.map((issue) => {
      const item = document.createElement('li')
      const name =
        issue.itemType === 'node'
          ? sites.find((site) => site.id === issue.id)?.name
          : linkName(String(issue.id))
      item.dataset.issue = issue.issue
      item.textContent = `${issue.itemType === 'node' ? 'Site' : 'Link'} ${name ?? issue.id}: ${issueText(issue.issue)}${issue.field ? ` (${issue.field})` : ''}`
      return item
    })
  )
}

function linkName(id: string): string {
  const link = links.find((candidate) => candidate.id === id)
  if (!link) return id
  const name = (siteId: string) =>
    sites.find((site) => site.id === siteId)?.name ?? siteId
  return `${name(link.source)} – ${name(link.target)}`
}

function describeLifetime(entry: TemporalEntry | undefined): string {
  if (entry?.kind !== 'dated')
    return `no usable date (${issueText(entry?.kind === 'undated' ? entry.issue : 'missing-start')})`
  const { start, end } = entry.lifetime
  const from = Number.isFinite(start)
    ? `from ${describeInstant(start)}`
    : 'since before records'
  const to = Number.isFinite(end)
    ? `until ${describeInstant(end)} (exclusive)`
    : 'still in service'
  return `${from}, ${to}${entry.clipped ? ', shortened to its endpoints' : ''}`
}

function renderSelection(membership: TemporalMembership): void {
  const interaction = engine.getInteractionState()
  const index = cache.forSource(engine.snapshot())
  const nodeId = interaction.selectedNodeIds[0]
  const edgeId = interaction.selectedEdgeIds[0]
  pick.value =
    nodeId !== undefined
      ? `node:${String(nodeId)}`
      : edgeId !== undefined
        ? `edge:${String(edgeId)}`
        : ''
  if (nodeId === undefined && edgeId === undefined) {
    selectionText.textContent = 'Click a site or link to inspect it.'
    delete selectionText.dataset.visible
    return
  }
  const isNode = nodeId !== undefined
  const id = String(isNode ? nodeId : edgeId)
  const entry = (isNode ? index.nodes : index.edges).get(id)
  const visible = (
    isNode ? membership.visibleNodeIds : membership.visibleEdgeIds
  ).some((candidate) => String(candidate) === id)
  const name = isNode
    ? (sites.find((site) => site.id === id)?.name ?? id)
    : linkName(id)
  selectionText.dataset.visible = String(visible)
  selectionText.textContent = `${name}: ${describeLifetime(entry)}. ${
    visible
      ? 'Visible at this time.'
      : 'Hidden at this time; it stays selected and reappears when it is valid.'
  }`
}

/* ---------- controls ---------- */

pick.append(
  new Option('Nothing selected', ''),
  ...sites.map((site) => new Option(`Site · ${site.name}`, `node:${site.id}`)),
  ...links.map(
    (link) => new Option(`Link · ${linkName(link.id)}`, `edge:${link.id}`)
  )
)
pick.addEventListener('change', () => {
  const [type, id] = pick.value.split(':') as [string, string | undefined]
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: type === 'node' && id ? [id] : [],
    selectedEdgeIds: type === 'edge' && id ? [id] : []
  })
  render()
})

scrub.min = String(domain.start)
scrub.max = String(domain.end - day)
scrub.step = String(day)

scrub.addEventListener('input', () => {
  scrubInputs++
  const value = Number(scrub.value)
  const { query } = current
  if (query.mode === 'instant') setQuery({ mode: 'instant', at: value }, true)
  else
    setQuery(
      { mode: 'range', from: value, to: value + (query.to - query.from) },
      true
    )
})
scrub.addEventListener('keydown', (event) => {
  if (event.key !== 'PageUp' && event.key !== 'PageDown') return
  event.preventDefault()
  const delta = (event.key === 'PageUp' ? 30 : -30) * day
  const next = Math.min(
    Math.max(Number(scrub.value) + delta, domain.start),
    domain.end - day
  )
  scrub.value = String(next)
  scrub.dispatchEvent(new Event('input'))
})

form.addEventListener('change', (event) => {
  const target = event.target as HTMLInputElement
  if (target.name !== 'mode') return
  const cursor = cursorOf(current.query)
  setQuery(
    target.value === 'range'
      ? { mode: 'range', from: cursor, to: cursor + 365 * day }
      : { mode: 'instant', at: cursor }
  )
})
form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (current.query.mode === 'instant') {
    const at = fromInputValue(atInput.value)
    if (at === null) return showError('Enter a complete UTC moment.')
    setQuery({ mode: 'instant', at })
  } else {
    const from = fromInputValue(fromInput.value),
      to = fromInputValue(toInput.value)
    if (from === null || to === null)
      return showError('Enter both range bounds in UTC.')
    setQuery({ mode: 'range', from, to })
  }
})
undatedInput.addEventListener('change', () => {
  commit({ ...current, undated: undatedInput.checked ? 'show' : 'hide' })
})
$('#reset').addEventListener('click', () => {
  showError(null)
  engine.setInteractionState({
    ...engine.getInteractionState(),
    highlightedNodeIds: [],
    highlightedEdgeIds: []
  })
  commit(defaultState)
})
$('#previous-event').addEventListener('click', () => {
  const cursor = cursorOf(current.query)
  const event = [...orderedEvents]
    .reverse()
    .find((candidate) => instant(candidate.at) < cursor)
  if (event) jumpToEvent(event.id)
})
$('#next-event').addEventListener('click', () => {
  const cursor = cursorOf(current.query)
  const event = orderedEvents.find(
    (candidate) => instant(candidate.at) > cursor
  )
  if (event) jumpToEvent(event.id)
})

$('#save').addEventListener('click', () => {
  const saved = captureSavedView(engine, { codecs: [codec], filterCodecIds })
  savedText.value = JSON.stringify(saved, null, 2)
  savedStatus.textContent = `Saved ${describeQuery(current.query)}.`
})
$('#restore').addEventListener('click', () => {
  try {
    const state = parseSavedView(savedText.value)
    restoreSavedView(engine, state, { codecs: [codec], filterCodecIds })
    const filter = engine
      .getViewConfiguration()
      .filters.find((candidate) => candidate.id === 'time-nodes')
    const restored = filter ? readTemporalFilterState(filter) : null
    if (restored) current = restored
    viewUpdates++
    savedStatus.textContent = `Restored ${describeQuery(current.query)}.`
    savedStatus.dataset.state = 'ok'
    render()
  } catch (error) {
    savedStatus.textContent = `Not restored: ${(error as Error).message} The current view is unchanged.`
    savedStatus.dataset.state = 'error'
  }
})

const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick: () => queueMicrotask(render)
})

function fit(): void {
  if (!surface.clientWidth || !surface.clientHeight) return
  engine.resize({ width: surface.clientWidth, height: surface.clientHeight })
  // Frame the whole source, not the visible subset, so scrubbing never moves
  // the camera.
  engine.zoomToRectangle(
    { minX: -440, minY: -340, maxX: 440, maxY: 280 },
    { padding: 16 }
  )
}
const resizeObserver = new ResizeObserver(fit)
resizeObserver.observe(surface)
fit()
renderIssues()
render()

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  cancelAnimationFrame(frame)
  resizeObserver.disconnect()
  detachInput()
  engine.destroy()
})
