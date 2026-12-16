import { createGraphStore, snapshotToRawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

import {
  LiveUpdateBuffer,
  type LinkData,
  type SnapshotRequest,
  type StationData
} from './buffer.js'
import {
  browserProfile as profile,
  type SourceCommand,
  type SourceMessage
} from './browser-protocol.js'

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const value = document.getElementById(id)
  if (!value) throw new Error(`Missing live example element: ${id}`)
  return value as T
}

const surface = element('graph')
const feed = element('feed')
const details = element('details')
const keyboardContext = element('keyboard-context')
const start = element<HTMLButtonElement>('start')
const filter = element<HTMLButtonElement>('filter')
const group = element<HTMLButtonElement>('group')
const inspect = element<HTMLButtonElement>('inspect')
const watchId = profile.stationCount
const pinnedId = 4
const groupId = 'stations'
const groupMemberIds = [8, 9, 10, 11]
const detailsPrompt = 'Select a station on the graph.'

const store = createGraphStore<StationData, LinkData>()
const renderer = new CanvasGraphRenderer<StationData, LinkData>()
const engine = createGraphEngine({
  store,
  renderer,
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight
  }),
  theme: {
    backgroundColor: '#eff6ff',
    node: { radius: 10 },
    edge: { strokeWidth: 1.4 }
  },
  interactionStyles: {
    hover: { node: { fill: '#ed9d2e' } },
    focus: { node: { stroke: '#a21caf', strokeWidth: 3 } },
    selection: { node: { stroke: '#be123c', strokeWidth: 4 } }
  },
  styleRules: {
    nodes: [
      {
        id: 'station-load',
        appearance: (node) => ({
          node: { fill: (node.data?.load ?? 0) > 65 ? '#b91c1c' : '#2563eb' }
        })
      }
    ],
    edges: [
      {
        id: 'link-throughput',
        appearance: (edge) => ({
          edge: { strokeWidth: 1.4 + (edge.data?.throughput ?? 0) / 45 }
        })
      }
    ]
  },
  viewGroups: {
    groups: [{ id: groupId, label: 'Station group', nodeIds: groupMemberIds }],
    collapsedGroupIds: []
  },
  viewFilters: [
    {
      id: 'station-8',
      kind: 'node-filter',
      enabled: false,
      predicate: (node) => node.id !== 8
    }
  ]
})
const buffer = new LiveUpdateBuffer(store, {
  capacity: profile.capacity,
  eventsPerStep: profile.eventsPerStep,
  maxSnapshotAttempts: 3,
  snapshotTimeoutMs: 500,
  retryDelayMs: 48,
  now: () => performance.now()
})
const worker = new Worker(new URL('./source-worker.ts', import.meta.url), {
  type: 'module'
})
const send = (message: SourceCommand) => worker.postMessage(message)

type UpdateTarget = {
  kind: 'batch' | 'snapshot'
  startedAt: number
  cursor: number
  tick: number
}
type InputTarget = {
  kind: 'pointer' | 'keyboard'
  startedAt: number
  minimumVersion: number
  id: number
  tick: number
}
type TimingSample = {
  kind: UpdateTarget['kind'] | InputTarget['kind']
  tick: number
  targetVersion: number
  version: number
  cursor: number | null
  id: number | null
  renderAfterMs: number
  nextRafMs: number | null
}
type Recovery = {
  tick: number
  reason: string
  startedAt: number
  durationMs: number | null
  renderedCurrentMs: number | null
}
const timing: TimingSample[] = []
const updateTargets = new Map<number, UpdateTarget>()
const ingress = new Map<number, number>()
const errorEvents: string[] = []
const recoveries: Recovery[] = []
const snapshotAttempts: {
  requestedAt: number
  minimumCursor: number
  receivedCursor?: number
  version?: number
  outcome?: string
}[] = []
const sourceTicks: {
  tick: number
  produced: number
  delivered: number
  producedAtMs: number
}[] = []
let pendingPointer: InputTarget | undefined
let pendingKeyboard: InputTarget | undefined
let pendingFrames = 0
const missedExactUpdates = { batch: 0, snapshot: 0 }
let batchFailures = 0
let supersededInputs = 0
let pointerStartedAt: number | null = null
let keyboardStartedAt: number | null = null
let activeRequest: { token: SnapshotRequest; id: number } | undefined
let latestTick = -1
let initialReady = false
let startedAt: number | null = null
let latestDraw: RenderSnapshot<StationData, LinkData> | undefined
let snapshotId = 0
let complete: Extract<SourceMessage, { type: 'complete' }> | undefined
let running = false
let settled = false
let finalCursorResync = false
let hostFrame = 0
let invariantStart: ReturnType<typeof inspectScene> | undefined
let compatibilityFrames = 0
let compatibilitySnapshotFrames = 0
const invariantViolations = new Set<string>()
let retired:
  | {
      version: number
      selectedNodeIds: readonly (string | number)[]
      focusedNodeId: string | number | null
      panel: string
      incidentLinkGone: boolean
    }
  | undefined

renderer.addLayer(
  createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
)
renderer.addLayer({
  id: 'live-example-draw-evidence',
  type: 'canvas',
  order: 'overlay',
  draw(_context, { snapshot }) {
    latestDraw = snapshot
  }
})

function updatePanel() {
  const selected = engine.getInteractionState().selectedNodeIds[0]
  const node = selected === undefined ? undefined : store.getNode(selected)
  const text = node
    ? `${node.label ?? node.id} · load ${node.data?.load ?? 'unknown'}`
    : detailsPrompt
  if (details.textContent !== text) details.textContent = text
}

function inspectScene() {
  const view = engine.viewSnapshot()
  const viewGroup = view.groups?.find(({ id }) => id === groupId)
  return {
    viewport: engine.getViewport(),
    pinnedPosition: store.getNode(pinnedId)?.position ?? null,
    watched: store.getNode(watchId) !== undefined,
    selection: engine.getInteractionState().selectedNodeIds.map(String),
    focusedNodeId: engine.getInteractionState().focusedNodeId,
    panel: details.textContent,
    group: viewGroup && {
      collapsed: viewGroup.collapsed,
      visible: viewGroup.visibleNodeKeys
    },
    visibleNodeKeys: view.nodes.map((node) => node.key),
    sourceVersion: store.getVersion(),
    drawnSourceVersion: latestDraw?.sourceVersion ?? null
  }
}

function checkCompatibility(snapshotFrame: boolean) {
  const draw = latestDraw
  if (!invariantStart || !draw) return
  const current = inspectScene()
  const retained = draw.nodes.find((node) => node.id === pinnedId)
  const drawnNodeKeys = new Set(draw.nodes.map((node) => node.key))
  compatibilityFrames++
  if (snapshotFrame) compatibilitySnapshotFrames++
  if (
    JSON.stringify(current.viewport) !==
      JSON.stringify(invariantStart.viewport) ||
    JSON.stringify(draw.viewport) !== JSON.stringify(invariantStart.viewport)
  )
    invariantViolations.add('viewport shifted')
  if (
    JSON.stringify(current.pinnedPosition) !==
      JSON.stringify(invariantStart.pinnedPosition) ||
    JSON.stringify(retained?.position) !==
      JSON.stringify(invariantStart.pinnedPosition)
  )
    invariantViolations.add('retained node moved')
  if (
    JSON.stringify(current.group) !== JSON.stringify(invariantStart.group) ||
    current.group?.visible.some((id) => !drawnNodeKeys.has(id))
  )
    invariantViolations.add('open group changed')
  if (current.watched) {
    if (
      !current.selection.includes(String(watchId)) ||
      !draw.interaction.selectedNodeIds.some(
        (id) => String(id) === String(watchId)
      )
    )
      invariantViolations.add('compatible update lost selection')
    if (!current.panel?.includes('Inspection station'))
      invariantViolations.add('compatible update closed details')
  } else if (!retired && current.drawnSourceVersion === current.sourceVersion) {
    retired = {
      version: current.sourceVersion,
      selectedNodeIds: engine.getInteractionState().selectedNodeIds,
      focusedNodeId: engine.getInteractionState().focusedNodeId,
      panel: details.textContent ?? '',
      incidentLinkGone: store.getEdge(watchId) === undefined
    }
  }
}

function sample(
  target: Pick<TimingSample, 'kind' | 'tick' | 'id' | 'cursor'> & {
    startedAt: number
  },
  at: number,
  version: number,
  targetVersion: number
) {
  const entry: TimingSample = {
    kind: target.kind,
    tick: target.tick,
    cursor: target.cursor,
    id: target.id,
    version,
    targetVersion,
    renderAfterMs: at - target.startedAt,
    nextRafMs: null
  }
  timing.push(entry)
  pendingFrames++
  requestAnimationFrame(() => {
    entry.nextRafMs = performance.now() - target.startedAt
    pendingFrames--
  })
}

engine.onLifecycle('render:error', () => errorEvents.push('render:error'))
engine.onLifecycle('view:error', () => errorEvents.push('view:error'))
engine.onLifecycle('render:after', ({ snapshotVersion, reasons }) => {
  const at = performance.now()
  const draw = latestDraw
  if (!draw || draw.sourceVersion !== snapshotVersion) {
    errorEvents.push('render:after did not match the drawn source version')
    return
  }
  updatePanel()
  if (!initialReady && draw.nodes.length > 0) {
    initialReady = true
    start.disabled = false
  }
  if (startedAt === null) return

  let feedFrame = false
  let snapshotFrame = false
  for (const [version, target] of updateTargets) {
    if (version > snapshotVersion) continue
    updateTargets.delete(version)
    if (version < snapshotVersion) missedExactUpdates[target.kind]++
    // A later source render contains the accepted snapshot plus subsequent
    // deltas. Batch timings require an exact version to avoid double counts.
    if (target.kind === 'snapshot' || version === snapshotVersion) {
      sample({ ...target, id: null }, at, snapshotVersion, version)
      feedFrame = true
      snapshotFrame ||= target.kind === 'snapshot'
    }
  }
  if (
    pendingPointer &&
    snapshotVersion >= pendingPointer.minimumVersion &&
    draw.interaction.hoveredNodeId === pendingPointer.id &&
    reasons.includes('interaction')
  ) {
    sample(
      { ...pendingPointer, cursor: null },
      at,
      snapshotVersion,
      pendingPointer.minimumVersion
    )
    pendingPointer = undefined
  }
  if (
    pendingKeyboard &&
    snapshotVersion >= pendingKeyboard.minimumVersion &&
    draw.interaction.focusedNodeId === pendingKeyboard.id &&
    reasons.includes('interaction')
  ) {
    sample(
      { ...pendingKeyboard, cursor: null },
      at,
      snapshotVersion,
      pendingKeyboard.minimumVersion
    )
    pendingKeyboard = undefined
  }
  if (feedFrame) checkCompatibility(snapshotFrame)
  const last = recoveries.at(-1)
  if (last && last.renderedCurrentMs === null) {
    const status = buffer.status()
    if (
      status.phase === 'current' &&
      status.lastRecovery?.startedAt === last.startedAt &&
      status.sdkVersion === snapshotVersion
    )
      last.renderedCurrentMs = at - last.startedAt
  }
})

surface.addEventListener(
  'pointermove',
  (event) => {
    pointerStartedAt = event.isTrusted ? performance.now() : null
  },
  { capture: true }
)
const input = attachGraphInput(surface, engine, renderer, {
  cursorFeedback: true,
  onClick(pick) {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedNodeId: pick?.type === 'node' ? pick.nodeId : null,
      focusedEdgeId: pick?.type === 'edge' ? pick.edgeId : null
    })
    keyboardContext.textContent = ''
  },
  onHoverChange(pick) {
    if (!running || pointerStartedAt === null || pick?.type !== 'node') return
    const id = pick.nodeId
    if (id !== 9 && id !== 10) return
    if (pendingPointer) supersededInputs++
    pendingPointer = {
      kind: 'pointer',
      id,
      tick: latestTick,
      startedAt: pointerStartedAt,
      minimumVersion: store.getVersion()
    }
  }
})
inspect.addEventListener('keydown', (event) => {
  keyboardStartedAt =
    event.isTrusted && event.key === 'Enter' ? performance.now() : null
})
inspect.addEventListener('click', (event) => {
  if (
    running &&
    event.isTrusted &&
    event.detail === 0 &&
    keyboardStartedAt !== null
  )
    pendingKeyboard = {
      kind: 'keyboard',
      id: 9,
      tick: latestTick,
      startedAt: keyboardStartedAt,
      minimumVersion: store.getVersion()
    }
  keyboardStartedAt = null
  engine.setInteractionState({
    ...engine.getInteractionState(),
    focusedNodeId: 9
  })
  keyboardContext.textContent = 'Station 9 focused on the graph.'
})
filter.addEventListener('click', () => {
  const active = filter.getAttribute('aria-pressed') !== 'true'
  engine.setViewFilterEnabled('station-8', active)
  filter.setAttribute('aria-pressed', String(active))
})
group.addEventListener('click', () => {
  const expanded = group.getAttribute('aria-expanded') !== 'true'
  const current = engine.getViewConfiguration().grouping!
  engine.setViewGroups({
    ...current,
    collapsedGroupIds: expanded ? [] : [groupId]
  })
  group.setAttribute('aria-expanded', String(expanded))
})
start.addEventListener('click', () => {
  if (startedAt !== null) return
  startedAt = performance.now()
  invariantStart = inspectScene()
  start.setAttribute('aria-disabled', 'true')
  running = true
  send({ type: 'start' })
  schedule()
})

function updateDiagnostics() {
  const status = buffer.status()
  const recovery = status.recovery
  if (
    running &&
    latestTick >= 0 &&
    recovery &&
    recoveries.at(-1)?.startedAt !== recovery.startedAt
  )
    recoveries.push({
      tick: latestTick,
      reason: recovery.reason,
      startedAt: recovery.startedAt,
      durationMs: null,
      renderedCurrentMs: null
    })
  const last = recoveries.at(-1)
  if (last && status.lastRecovery?.startedAt === last.startedAt)
    last.durationMs = status.lastRecovery.durationMs
  const firstRetained = status.observedThrough - status.backlog + 1
  for (const sequence of ingress.keys())
    if (sequence < firstRetained) ingress.delete(sequence)
  const text = `${status.phase} · cursor ${status.appliedThrough ?? '–'} · queue ${status.backlog}/${status.capacity} · gaps ${status.gaps} · overflows ${status.overflows}${recovery ? ` · ${recovery.reason}` : ''}`
  if (feed.textContent !== text) feed.textContent = text
  return firstRetained
}

// Opt-in host policy. Retain source IDs even when filtering or collapsing hides
// them. A snapshot cannot distinguish lifetimes of a reused source ID.
function pruneDeletedSelection() {
  const current = engine.getInteractionState()
  const selectedNodeIds = current.selectedNodeIds.filter(
    (id) => store.getNode(id) !== undefined
  )
  const selectedEdgeIds = current.selectedEdgeIds.filter(
    (id) => store.getEdge(id) !== undefined
  )
  const focusedNodeId =
    current.focusedNodeId !== null && !store.getNode(current.focusedNodeId)
      ? null
      : current.focusedNodeId
  const focusedEdgeId =
    current.focusedEdgeId !== null && !store.getEdge(current.focusedEdgeId)
      ? null
      : current.focusedEdgeId
  if (
    selectedNodeIds.length !== current.selectedNodeIds.length ||
    selectedEdgeIds.length !== current.selectedEdgeIds.length ||
    focusedNodeId !== current.focusedNodeId ||
    focusedEdgeId !== current.focusedEdgeId
  )
    engine.setInteractionState({
      ...current,
      selectedNodeIds,
      selectedEdgeIds,
      focusedNodeId,
      focusedEdgeId
    })
}

function schedule() {
  if (hostFrame === 0) hostFrame = requestAnimationFrame(step)
}
function step() {
  hostFrame = 0
  const failureBefore = buffer.status().batchFailure
  const result = buffer.step()
  if (!failureBefore && buffer.status().batchFailure) batchFailures++
  if (result.type === 'request-snapshot') {
    if (activeRequest) send({ type: 'cancel-snapshot', id: activeRequest.id })
    activeRequest = { token: result.request, id: ++snapshotId }
    snapshotAttempts.push({
      requestedAt: performance.now(),
      minimumCursor: result.request.minimumCursor
    })
    send({ type: 'snapshot', id: activeRequest.id })
  }
  if (result.type === 'batch') {
    pruneDeletedSelection()
    const started = ingress.get(result.fromSequence)
    if (started === undefined)
      errorEvents.push('Missing observed ingress for a committed batch')
    else
      updateTargets.set(result.result.version, {
        kind: 'batch',
        startedAt: started,
        cursor: result.throughSequence,
        tick: latestTick
      })
  }
  updateDiagnostics()
  const status = buffer.status()
  if (activeRequest && !status.snapshotInFlight) {
    send({ type: 'cancel-snapshot', id: activeRequest.id })
    snapshotAttempts[activeRequest.id - 1].outcome =
      status.recovery?.failure ?? 'cancelled'
    activeRequest = undefined
  }
  if (
    complete &&
    status.phase === 'current' &&
    status.appliedThrough === complete.finalCursor &&
    latestDraw?.sourceVersion === status.sdkVersion &&
    pendingFrames === 0
  ) {
    running = false
    settled = true
  }
  if (!settled && status.phase !== 'blocked' && (running || !initialReady))
    schedule()
}

worker.addEventListener('message', ({ data }: MessageEvent<SourceMessage>) => {
  if (data.type === 'delta') {
    const now = performance.now()
    latestTick = data.tick
    sourceTicks.push({
      tick: data.tick,
      produced: data.produced,
      delivered: data.events.length,
      producedAtMs: data.producedAt - performance.timeOrigin
    })
    for (const event of data.events) buffer.receive(event)
    const firstRetained = updateDiagnostics()
    for (const event of data.events)
      if (event.sequence >= firstRetained) ingress.set(event.sequence, now)
    send({ type: 'ack' })
  } else if (data.type === 'snapshot' && activeRequest?.id === data.id) {
    const attempt = snapshotAttempts[data.id - 1]
    const before = store.getVersion()
    const accepted = buffer.acceptSnapshot(activeRequest.token, data.snapshot)
    const version = store.getVersion()
    attempt.receivedCursor = data.snapshot.cursor
    attempt.outcome = accepted
      ? 'accepted'
      : (buffer.status().recovery?.failure ?? 'rejected')
    if (accepted) {
      pruneDeletedSelection()
      attempt.version = version
      if (version !== before && running)
        updateTargets.set(version, {
          kind: 'snapshot',
          startedAt: attempt.requestedAt,
          cursor: data.snapshot.cursor,
          tick: latestTick
        })
      if (!initialReady) engine.fitToView({ padding: 50 })
    }
    activeRequest = undefined
    updateDiagnostics()
  } else if (data.type === 'complete') {
    complete = data
    if (data.finalCursor > buffer.status().observedThrough) {
      // A last packet dropped for lack of transport credit has no later
      // event to expose its gap. The source completion cursor does.
      finalCursorResync = true
      if (activeRequest) {
        send({ type: 'cancel-snapshot', id: activeRequest.id })
        snapshotAttempts[activeRequest.id - 1].outcome =
          'cancelled at source completion'
        activeRequest = undefined
      }
      buffer.reset()
      updateDiagnostics()
    }
  }
  schedule()
})
worker.addEventListener('error', () => errorEvents.push('worker:error'))
window.addEventListener(
  'pagehide',
  () => {
    cancelAnimationFrame(hostFrame)
    worker.terminate()
    input()
    engine.destroy()
  },
  { once: true }
)

engine.mount(surface)
schedule()

function diagnostics() {
  const canvas = surface.querySelector('canvas')
  return {
    profile,
    environment: {
      userAgent: navigator.userAgent,
      viewport: { width: innerWidth, height: innerHeight },
      screen: { width: screen.width, height: screen.height },
      dpr: devicePixelRatio,
      canvas: canvas && { width: canvas.width, height: canvas.height }
    },
    initialReady,
    finalCursorResync,
    running,
    settled,
    latestTick,
    status: buffer.status(),
    scene: inspectScene(),
    invariantStart,
    invariantViolations: [...invariantViolations],
    compatibilityFrames,
    compatibilitySnapshotFrames,
    retired,
    errorEvents,
    sourceTicks,
    snapshotAttempts,
    recoveries,
    timing,
    missedExactUpdates,
    batchFailures,
    supersededInputs,
    complete
  }
}

Object.assign(window, {
  liveUpdates: {
    diagnostics,
    sourceGraph: () => snapshotToRawGraph(store.snapshot()),
    screenPoint(id: number) {
      const position = engine
        .viewSnapshot()
        .nodes.find((node) => node.id === id)?.position
      if (!position)
        throw new Error(`Station ${id} is outside the current view.`)
      const point = worldToScreen(engine.getViewport(), position)
      const rect = surface.getBoundingClientRect()
      return {
        x: rect.left + surface.clientLeft + point.x,
        y: rect.top + surface.clientTop + point.y
      }
    }
  }
})
