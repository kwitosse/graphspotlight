import {
  createGraphDiagnostics,
  createGraphEngine,
  type GraphDiagnosticsHost,
  type GraphDiagnosticsSnapshot,
  type GraphEngineLifecycleEvent
} from '@graphspotlight/engine'
import { createGridLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

function eventDetails(event: GraphEngineLifecycleEvent) {
  switch (event.type) {
    case 'render:scheduled':
      return {
        event: event.type,
        reason: event.reason,
        snapshotVersion: event.snapshotVersion
      }
    case 'render:before':
    case 'render:after':
      return {
        event: event.type,
        reasons: event.reasons,
        mode: event.mode,
        snapshotVersion: event.snapshotVersion
      }
    case 'layout:started':
      return {
        event: event.type,
        runId: event.runId,
        layout: event.layoutName,
        snapshotVersion: event.snapshotVersion
      }
    case 'layout:completed':
      return {
        event: event.type,
        runId: event.runId,
        appliedVersion: event.appliedVersion,
        appliedNodes: event.appliedNodeCount
      }
    case 'layout:stale':
      return {
        event: event.type,
        runId: event.runId,
        reason: event.reason,
        currentVersion: event.currentVersion
      }
    case 'layout:cancelled':
      return { event: event.type, reason: event.reason }
    case 'layout:error':
      return {
        event: event.type,
        error:
          event.error instanceof Error
            ? event.error.message
            : String(event.error)
      }
    case 'view:changed':
      return {
        event: event.type,
        reason: event.reason,
        sourceVersion: event.sourceVersion,
        view: event.view,
        nodes: event.nodeCount,
        edges: event.edgeCount
      }
    case 'view:error':
      return {
        event: event.type,
        reason: event.reason,
        attemptedVersion: event.attemptedSourceVersion,
        retainedVersion: event.lastCommittedSourceVersion,
        error:
          event.error instanceof Error
            ? event.error.message
            : String(event.error)
      }
    case 'engine:destroyed':
      return { event: event.type, finalSourceVersion: event.snapshotVersion }
    default:
      return null
  }
}

function journal({
  enabled,
  disposed,
  timings,
  observedEvents,
  evictedEvents,
  droppedTimings,
  clockErrors,
  pendingTimings,
  state,
  entries
}: GraphDiagnosticsSnapshot) {
  return {
    enabled,
    disposed,
    timings,
    observedEvents,
    evictedEvents,
    droppedTimings,
    clockErrors,
    pendingTimings,
    source: state?.source,
    view: state?.view,
    runtime: state?.runtime,
    extensions: state?.extensions,
    renderer: state?.renderer,
    entries: entries.map(({ sequence, type, sourceVersion, durationMs }) => ({
      sequence,
      type,
      sourceVersion,
      durationMs
    }))
  }
}

export function mountEngineJournal(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  let tick = 0
  let captureReports = true
  const lifecycle: NonNullable<ReturnType<typeof eventDetails>>[] = []
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -80, y: 0 } },
        { id: 'billing', label: 'Billing', position: { x: 0, y: 0 } },
        { id: 'archive', label: 'Archive', position: { x: 110, y: 0 } }
      ],
      edges: [
        { id: 'orders', source: 'gateway', target: 'billing' },
        { id: 'receipts', source: 'billing', target: 'archive' }
      ]
    },
    renderer: new CanvasGraphRenderer({
      labels: { mode: 'placement', maxPlacementChecks: 32 }
    }),
    viewId: 'current-service-view'
  })
  const source: GraphDiagnosticsHost = {
    getDiagnostics: (options) => engine.getDiagnostics(options),
    onAnyLifecycle: (listener) => engine.onAnyLifecycle(listener)
  }
  const recording = createGraphDiagnostics(source, {
    enabled: true,
    timings: true,
    maxEntries: 8,
    now: () => (tick += 10)
  })
  const offLifecycle = engine.onAnyLifecycle((event) => {
    const details = eventDetails(event)
    if (details) lifecycle.push(details)
    if (lifecycle.length > 24) lifecycle.shift()
  })
  let active = true
  let extra = 0
  engine.mount(host)
  engine.render()

  function report(action: string, result?: unknown) {
    if (active)
      publish({
        action,
        publisher: journal(
          recording.snapshot({ rendererReports: captureReports })
        ),
        lifecycle: [...lifecycle],
        result
      })
  }
  report('mounted graph')

  async function run(mode: 'apply' | 'cancel' | 'stale' | 'error') {
    const grid = createGridLayout({ columns: 2 })
    let unblock = () => {}
    const beforeResult = new Promise<void>((resolve) => {
      unblock = resolve
    })
    const scoped = engine.startLayout(
      {
        name: 'billing-placement',
        async run(input) {
          await beforeResult
          if (mode === 'error') throw new Error('Layout input is unavailable')
          return grid.run(input)
        }
      },
      {
        expectedPositionRevision: engine.getPositionRevision(),
        measureNodes: { padding: 3 },
        fitToView: { extent: 'rendered', padding: 24 }
      }
    )
    try {
      if (mode === 'cancel') scoped.cancel()
      if (mode === 'stale')
        engine.store.addNode({
          id: 'pending-' + ++extra,
          label: 'Pending service'
        })
    } finally {
      unblock()
    }
    try {
      const finished = await scoped.finished
      engine.render()
      report('layout applied', {
        runId: scoped.runId,
        layout: finished.layoutName,
        appliedVersion: finished.appliedVersion,
        appliedNodes: finished.appliedNodeCount,
        bounds: finished.bounds,
        zoom: finished.viewport.zoom,
        positions: finished.result.positions.length
      })
    } catch (error) {
      if (mode === 'apply') throw error
      report('layout interrupted', {
        runId: scoped.runId,
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }
  function updateView(broken: boolean) {
    const outcome = engine.setViewFilters([
      {
        id: 'hide-archive',
        kind: 'node-filter',
        predicate(node) {
          if (broken) throw new Error('The policy table is unavailable')
          return node.id !== 'archive'
        }
      }
    ])
    engine.render()
    report(
      broken ? 'view rejected' : 'view published',
      outcome.ok
        ? { visibleNodes: outcome.snapshot.nodes.length }
        : { retainedNodes: outcome.lastCommittedSnapshot.nodes.length }
    )
  }
  return {
    run,
    updateView,
    includeReports(include: boolean) {
      captureReports = include
      report('renderer reporting updated')
    },
    record(on: boolean) {
      if (on) recording.enable()
      else recording.disable()
      report(on ? 'recording enabled' : 'recording paused')
    },
    clear() {
      recording.reset()
      lifecycle.length = 0
      report('journal reset')
    },
    destroy() {
      active = false
      recording.dispose()
      offLifecycle()
      engine.destroy()
    }
  }
}
