import {
  createGraphDiagnostics,
  createGraphEngine,
  GraphViewUnavailableError,
  type GraphDiagnosticReport,
  type GraphDiagnosticsHost,
  type GraphDiagnosticsSnapshot,
  type GraphEngineLifecycleEvent,
  type GraphEngineLifecycleEventType,
  type GraphEngineLifecycleObserverErrorHandler,
  type GraphEngineRenderBeforeEvent,
  type GraphEngineRenderErrorEvent,
  type GraphEngineRenderHandle,
  type GraphEngineResizeObserverFactory,
  type GraphRendererDiagnostics,
  type GraphViewFilter
} from '@graphspotlight/engine'
import { createGridLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

function renderStart({
  type,
  reasons,
  mode,
  snapshotVersion
}: GraphEngineRenderBeforeEvent) {
  return { event: type, reasons, mode, snapshotVersion }
}

function renderFailure({
  type,
  error,
  mode,
  reasons,
  snapshotVersion
}: GraphEngineRenderErrorEvent) {
  return {
    event: type,
    mode,
    reasons,
    snapshotVersion,
    error: error instanceof Error ? error.message : String(error)
  }
}

function rendererReport(renderer: GraphRendererDiagnostics | undefined) {
  if (renderer?.status !== 'inspected') return renderer
  const read = (report: GraphDiagnosticReport) =>
    report.status === 'available'
      ? { status: report.status, state: report.state, counts: report.counts }
      : { status: report.status }
  return {
    status: renderer.status,
    labels: read(renderer.labels),
    crossings: read(renderer.crossings),
    flow: read(renderer.flow)
  }
}

function eventDetails(event: GraphEngineLifecycleEvent) {
  switch (event.type) {
    case 'render:scheduled':
      return {
        event: event.type,
        reason: event.reason,
        snapshotVersion: event.snapshotVersion
      }
    case 'render:before':
      return renderStart(event)
    case 'render:error':
      return renderFailure(event)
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
        layout: event.layoutName,
        snapshotVersion: event.snapshotVersion,
        runId: event.runId,
        reason: event.reason,
        currentVersion: event.currentVersion
      }
    case 'layout:cancelled':
      return {
        event: event.type,
        runId: event.runId,
        layout: event.layoutName,
        snapshotVersion: event.snapshotVersion,
        reason: event.reason
      }
    case 'layout:error':
      return {
        event: event.type,
        runId: event.runId,
        layout: event.layoutName,
        snapshotVersion: event.snapshotVersion,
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
    source: state?.source && {
      version: state.source.version,
      nodeCount: state.source.nodeCount,
      edgeCount: state.source.edgeCount
    },
    view: state?.view && {
      status: state.view.status,
      sourceVersion: state.view.sourceVersion,
      viewVersion: state.view.viewVersion,
      nodeCount: state.view.nodeCount,
      edgeCount: state.view.edgeCount
    },
    runtime: state && {
      ...state.runtime,
      animation: state.runtime.animation
    },
    extensions: state?.extensions,
    renderer: rendererReport(state?.renderer),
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
  let ownedFilters: readonly GraphViewFilter[] = []
  const lifecycle: NonNullable<ReturnType<typeof eventDetails>>[] = []
  const observations: {
    event: GraphEngineLifecycleEventType
    error: string
  }[] = []
  const observerFailure: GraphEngineLifecycleObserverErrorHandler = (
    error,
    event
  ) => {
    observations.push({
      event: event.type,
      error: error instanceof Error ? error.message : String(error)
    })
  }
  let failPaint = false
  let resized = 0
  let scheduled = 0
  const watchSize: GraphEngineResizeObserverFactory = (notify) => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width <= 0 || height <= 0) return
      resized++
      notify({ width, height })
    })
    return {
      observe: (element) => observer.observe(element),
      disconnect: () => observer.disconnect()
    }
  }
  class FaultIsolatingCanvas extends CanvasGraphRenderer {
    override render(snapshot: RenderSnapshot) {
      if (failPaint) {
        failPaint = false
        throw new Error('The application paint source became unavailable.')
      }
      super.render(snapshot)
    }
  }
  const engine = createGraphEngine({
    lifecycleObserverErrorHandler: observerFailure,
    resizeObserverFactory: watchSize,
    renderScheduler: {
      schedule(callback): GraphEngineRenderHandle {
        scheduled++
        return requestAnimationFrame(callback)
      },
      cancel(handle: GraphEngineRenderHandle) {
        if (typeof handle === 'number') cancelAnimationFrame(handle)
        else clearTimeout(handle)
      }
    },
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
    renderer: new FaultIsolatingCanvas({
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
        resized,
        scheduled,
        observations: [...observations],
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
    const attempted: readonly GraphViewFilter[] = [
      {
        id: 'hide-archive',
        kind: 'node-filter',
        predicate(node) {
          if (broken) throw new Error('The policy table is unavailable')
          return node.id !== 'archive'
        }
      },
      {
        id: 'hide-archive-links',
        kind: 'edge-filter',
        enabled: !broken,
        predicate: (edge) => edge.target !== 'archive'
      }
    ]
    const outcome = engine.setViewFilters(attempted)
    if (outcome.ok) ownedFilters = attempted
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
    testRenderer() {
      const detach = engine.onLifecycle('render:before', () => {
        throw new Error('The application journal listener failed.')
      })
      failPaint = true
      try {
        engine.render()
      } catch (error) {
        report(
          'paint failed after observer isolation',
          error instanceof Error ? error.message : String(error)
        )
      } finally {
        detach()
      }
    },
    auditUnavailableView() {
      const previous = ownedFilters
      engine.setViewFilters([
        {
          id: 'source-validation',
          kind: 'node-filter',
          predicate: (item) => {
            if (item.id === 'unready')
              throw new Error('The source revision needs review.')
            return true
          }
        }
      ])
      engine.store.addNode({ id: 'unready', label: 'Unreviewed service' })
      let errorName: string | undefined
      let retained:
        | {
            status: string
            version: number
            attempted: number
            failure: string
          }
        | undefined
      try {
        engine.viewSnapshot()
      } catch (error) {
        if (!(error instanceof GraphViewUnavailableError)) throw error
        // Restore the specific SDK error from the application's stale-view status.
        const diagnostic = new GraphViewUnavailableError()
        errorName = diagnostic.name
        const state = engine.getViewState()
        if (state.status === 'stale') {
          retained = {
            status: state.status,
            version: state.lastCommittedSnapshot.sourceVersion,
            attempted: state.attemptedSourceVersion,
            failure:
              state.error instanceof Error
                ? state.error.message
                : String(state.error)
          }
        }
      } finally {
        engine.store.removeNode('unready')
        engine.setViewFilters(previous)
      }
      const reset = engine.refreshView()
      const view = engine.getViewState()
      engine.render()
      report('stale view recovered', {
        errorName,
        retainedSource: retained?.version,
        retained,
        current: reset.ok ? reset.ok : false,
        state: view.status === 'current' ? view.status : 'stale'
      })
    },
    recoverRenderer() {
      engine.render()
      report('paint recovered')
    },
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
