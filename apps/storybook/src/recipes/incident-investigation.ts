import { resolveGeoAnchors } from '@graphspotlight/adapter-maplibre'
import { createGraphStore } from '@graphspotlight/core'
import {
  eventsInQuery,
  parseInstant,
  type TemporalEvent,
  type TemporalQuery
} from '../../../../examples/shared/temporal-window.js'
import './incident-investigation.css'

interface Incident extends TemporalEvent {
  readonly itemType: 'node'
  readonly itemId: string
  readonly location: { readonly longitude: number; readonly latitude: number }
  readonly note: string
}

const day = '2025-02-14T'
function incident(
  id: string,
  time: string,
  label: string,
  longitude: number,
  latitude: number,
  note: string
): Incident {
  return {
    id,
    at: day + time + ':00Z',
    label,
    itemType: 'node',
    itemId: id,
    location: { longitude, latitude },
    note
  }
}

const liveLog = [
  incident(
    'lock',
    '04:10',
    'Lock sensor',
    9.79,
    53.61,
    'The north lock stopped reporting water level.'
  ),
  incident(
    'bridge',
    '05:25',
    'Bridge switch',
    9.89,
    53.56,
    'Operators isolated the bridge switch.'
  ),
  incident(
    'boundary',
    '07:00',
    'Ferry alert',
    9.97,
    53.61,
    'The ferry berth reported intermittent power.'
  ),
  incident(
    'uplink',
    '08:15',
    'Quay uplink',
    10.06,
    53.55,
    'The quay uplink came back online.'
  )
]
const archiveLog = [
  incident(
    'relay',
    '06:10',
    'Pump relay',
    9.93,
    53.5,
    'The archived log places the pump relay fault before the ferry alert.'
  ),
  incident(
    'buoy',
    '09:05',
    'Channel beacon',
    10.06,
    53.5,
    'The archived patrol log confirms the channel beacon was restored.'
  )
]

function instant(time: string) {
  const value = parseInstant(day + time + ':00Z')
  if (typeof value !== 'number') throw new Error('Invalid fixture UTC time')
  return value
}

const windows = [
  {
    label: 'Whole shift · 04:00–10:00',
    from: instant('04:00'),
    to: instant('10:00')
  },
  {
    label: 'Early shift · 04:00–07:00',
    from: instant('04:00'),
    to: instant('07:00')
  },
  {
    label: 'Late shift · 07:00–10:00',
    from: instant('07:00'),
    to: instant('10:00')
  }
] as const

type View = 'map' | 'timeline' | 'results'
const views: readonly View[] = ['map', 'timeline', 'results']
const archiveDelayMs = 1600

// Fixed regional bounds. The schematic does not reframe when a filter changes.
function project(longitude: number, latitude: number) {
  return {
    x: ((longitude - 9.72) / 0.43) * 100,
    y: ((53.66 - latitude) / 0.2) * 100
  }
}

function drawHarbor(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = 800
  canvas.height = 400
  ctx.scale(8, 4)
  ctx.fillStyle = '#e8e4d9'
  ctx.fillRect(0, 0, 100, 100)
  ctx.fillStyle = '#b2d2d5'
  ctx.beginPath()
  ctx.moveTo(0, 42)
  ctx.bezierCurveTo(30, 30, 42, 64, 62, 53)
  ctx.bezierCurveTo(74, 45, 83, 33, 100, 44)
  ctx.lineTo(100, 68)
  ctx.bezierCurveTo(82, 59, 78, 74, 62, 73)
  ctx.bezierCurveTo(32, 69, 23, 57, 0, 65)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#d4cdbf'
  ctx.lineWidth = 0.19
  for (const y of [16, 32, 81, 92]) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(100, y)
    ctx.stroke()
  }
}

/**
 * One host owns selection and query state. Views submit intent through native
 * clicks and render the result. An archive response can add rows but can
 * never select one or publish into a more recent UTC window.
 */
export function mountIncidentInvestigation(root: HTMLElement) {
  const doc = root.ownerDocument
  const view = doc.defaultView!
  const lifetime = new AbortController()
  const pendingTimers = new Set<number>()
  const known = new Map(liveLog.map((item) => [item.id, item]))
  let currentWindow = 0
  let selectedId: string | undefined
  let request = 0
  let visibleIds = new Set<string>()
  const buttons = new Map<View, Map<string, HTMLButtonElement>>()

  root.innerHTML = `
    <article class="incident-investigation" aria-label="Harbor incident investigation">
      <header class="incident-heading">
        <h1>Trace an outage across map, time and log</h1>
        <p>Before the ferry alert, which harbor system failed? Check the archive, then follow one incident across the map, timeline and log.</p>
      </header>
      <div class="incident-controls">
        <label>UTC window <select></select></label>
        <button type="button" data-archive>Check archived log</button>
      </div>
      <div class="incident-notices">
        <p role="status" aria-label="Archive status" data-archive-status></p>
        <p role="status" aria-label="Incident selection" data-selection>No incident selected.</p>
      </div>
      <div class="incident-views">
        <section class="incident-panel" aria-label="Incident map">
          <h2>Harbor map</h2>
          <div class="incident-map">
            <canvas aria-hidden="true"></canvas>
            <span class="incident-compass" aria-hidden="true">N ↑</span>
            <div data-view="map"></div>
          </div>
          <p class="incident-caption">Local schematic · no map service</p>
        </section>
        <section class="incident-panel" aria-label="Incident timeline">
          <h2>Timeline <small>UTC</small></h2>
          <ol role="list" data-view="timeline"></ol>
        </section>
        <section class="incident-panel" aria-label="Incident results">
          <h2>Incident log</h2>
          <ul role="list" data-view="results"></ul>
        </section>
      </div>
    </article>`
  const archive = root.querySelector<HTMLButtonElement>('[data-archive]')!
  const archiveStatus = root.querySelector('[data-archive-status]')!
  const selection = root.querySelector('[data-selection]')!
  const chooser = root.querySelector('select')!
  for (const [index, window] of windows.entries()) {
    const option = doc.createElement('option')
    option.value = String(index)
    option.textContent = window.label
    chooser.append(option)
  }
  drawHarbor(root.querySelector('canvas')!)

  function query(): TemporalQuery {
    const { from, to } = windows[currentWindow]!
    return { mode: 'range', from, to }
  }

  function renderSelection() {
    for (const byId of buttons.values())
      for (const [id, button] of byId)
        button.setAttribute('aria-pressed', String(id === selectedId))
    const selected =
      selectedId === undefined ? undefined : known.get(selectedId)
    selection.textContent = selected
      ? visibleIds.has(selected.id)
        ? selected.label + '. ' + selected.note
        : selected.label + ' remains selected outside this UTC window.'
      : 'No incident selected.'
  }

  function select(id: string, source: View) {
    if (!visibleIds.has(id) || id === selectedId) return
    selectedId = id
    renderSelection()
    root.dispatchEvent(
      new CustomEvent('incident-selection-change', {
        bubbles: true,
        detail: { id, source }
      })
    )
  }

  function renderResults() {
    const items = eventsInQuery([...known.values()], query())
    visibleIds = new Set(items.map((item) => item.id))
    const graph = createGraphStore<Incident>({
      nodes: items.map((item) => ({ id: item.itemId, data: item })),
      edges: []
    })
    const anchors = new Map(
      resolveGeoAnchors(graph.snapshot(), {
        id: 'harbor-incident-v1',
        read: (node) => node.data?.location
      }).nodes.map((item) => [String(item.id), item])
    )

    const focused =
      doc.activeElement instanceof HTMLElement ? doc.activeElement : null
    const focusId = focused?.dataset.incident
    const focusView = focused?.closest<HTMLElement>('[data-view]')?.dataset
      .view as View | undefined
    for (const name of views) {
      const target = root.querySelector('[data-view="' + name + '"]')!
      const byId = new Map<string, HTMLButtonElement>()
      buttons.set(name, byId)
      target.replaceChildren()
      for (const item of items) {
        const anchor = anchors.get(item.id)
        if (name === 'map' && anchor?.status !== 'valid') continue
        const button = doc.createElement('button')
        button.type = 'button'
        button.dataset.incident = item.id
        button.textContent = item.label
        if (name === 'timeline') {
          const time = doc.createElement('time')
          time.dateTime = item.at
          time.textContent = item.at.slice(11, 16)
          button.prepend(time, ' ')
        }
        byId.set(item.id, button)
        if (name === 'map' && anchor?.status === 'valid') {
          const point = project(anchor.longitude, anchor.latitude)
          button.setAttribute('aria-label', item.label)
          button.title = item.label
          button.textContent = item.label
            .split(' ')
            .map((word) => word[0])
            .join('')
          button.style.left = point.x + '%'
          button.style.top = point.y + '%'
          target.append(button)
        } else {
          const row = doc.createElement('li')
          row.append(button)
          target.append(row)
        }
      }
    }
    renderSelection()
    if (focusId && focusView)
      buttons.get(focusView)?.get(focusId)?.focus({ preventScroll: true })
  }

  chooser.addEventListener(
    'change',
    () => {
      currentWindow = Number(chooser.value)
      request++
      archive.disabled = false
      archiveStatus.textContent = ''
      renderResults()
    },
    { signal: lifetime.signal }
  )

  archive.addEventListener(
    'click',
    () => {
      const windowQuery = query()
      const owner = ++request
      archive.disabled = true
      archiveStatus.textContent = 'Checking the local archive…'
      const timer = view.setTimeout(() => {
        pendingTimers.delete(timer)
        if (owner !== request) return
        const additions = eventsInQuery(archiveLog, windowQuery).filter(
          (item) => !known.has(item.id)
        )
        for (const item of additions) known.set(item.id, item)
        archive.disabled = false
        archiveStatus.textContent = additions.length
          ? 'Archived incidents added: ' +
            additions.map((item) => item.label).join(', ') +
            '.'
          : 'No new archived incidents in this UTC window.'
        renderResults()
      }, archiveDelayMs)
      pendingTimers.add(timer)
    },
    { signal: lifetime.signal }
  )

  root.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest<HTMLButtonElement>(
        'button[data-incident]'
      )
      const source = button?.closest<HTMLElement>('[data-view]')?.dataset
        .view as View | undefined
      const id = button?.dataset.incident
      if (id && source && buttons.get(source)?.get(id) === button)
        select(id, source)
    },
    { signal: lifetime.signal }
  )

  renderResults()
  return () => {
    lifetime.abort()
    for (const timer of pendingTimers) view.clearTimeout(timer)
    pendingTimers.clear()
    root.replaceChildren()
  }
}
