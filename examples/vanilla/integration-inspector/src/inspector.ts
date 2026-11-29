import {
  createGraphDiagnostics,
  type GraphEngine,
  type GraphEngineLifecycleEvent
} from '@graphspotlight/engine'

type Kind = 'filter' | 'fill'
type Stamp = {
  generation: number
  source: number
  view: number | null
  identity: string
  configuration: number
  epoch: number
}
type Proof = {
  stamp: Stamp
  decision: boolean | null
  contributions: ('blue' | 'amber')[]
}
type Candidate = {
  kind: Kind
  generation: number
  source: number
  epoch: number
  decision: boolean | null
  contributions: ('blue' | 'amber')[]
}
type Terminal = {
  startedObserved: boolean
  correlated: boolean
  run: number
  generation: number
  source: number
  status: 'pending' | 'completed' | 'stale' | 'cancelled' | 'failed'
  reason:
    | 'unavailable'
    | 'graph-changed'
    | 'view-changed'
    | 'geometry-changed'
    | 'superseded'
    | 'destroyed'
    | 'cancelled'
}

/** Local fixture instrumentation, never a generic callback wrapper or engine API. */
export function createIntegrationInspector(initialEngine: GraphEngine) {
  let engine: GraphEngine | null = initialEngine
  const recorder = createGraphDiagnostics(initialEngine, { maxEntries: 16 })
  let enabled = false,
    disposed = false,
    generation = 0,
    unsubscribe: (() => void) | null = null
  let candidate: Candidate | null = null
  const revision = { filter: 0, fill: 0 },
    epoch = { filter: 0, fill: 0 }
  let proofs: { filter: Proof | null; fill: Proof | null } = {
    filter: null,
    fill: null
  }
  const attempts: Record<Kind, 'unavailable' | 'committed' | 'failed'> = {
    filter: 'unavailable',
    fill: 'unavailable'
  }
  let terminals: Terminal[] = [],
    evicted = 0
  let confirmedRules: ReturnType<GraphEngine['getStyleRules']> | null = null
  const identity = () => {
    if (!engine || engine.getDiagnostics().runtime.destroyed) return null
    const view = engine.getViewState()
    const snapshot =
      view.status === 'current' ? view.snapshot : view.lastCommittedSnapshot
    return {
      status: view.status,
      source: snapshot.sourceVersion,
      view: snapshot.view?.version ?? null,
      identity: snapshot.view?.id ?? 'source'
    }
  }
  function stop() {
    enabled = false
    generation++
    candidate = null
    const remove = unsubscribe
    unsubscribe = null
    try {
      remove?.()
    } finally {
      recorder.disable()
    }
  }
  function observe(event: GraphEngineLifecycleEvent) {
    if ('runId' in event && event.type.startsWith('layout:')) {
      let row = terminals.find((entry) => entry.run === event.runId)
      if (!row) {
        row = {
          startedObserved: event.type === 'layout:started',
          correlated: false,
          run: event.runId,
          generation,
          source: 'snapshotVersion' in event ? event.snapshotVersion : 0,
          status: 'pending',
          reason: 'unavailable'
        }
        terminals.push(row)
        if (terminals.length > 16) {
          terminals.shift()
          evicted++
        }
      }
      if (row.generation !== generation) {
        row.correlated = false
        row.startedObserved = false
      }
      if (event.type === 'layout:completed') row.status = 'completed'
      if (event.type === 'layout:stale') {
        row.status = 'stale'
        row.reason = event.reason
      }
      if (event.type === 'layout:cancelled') {
        row.status = 'cancelled'
        row.reason = event.reason
      }
      if (event.type === 'layout:error') row.status = 'failed'
    }
    if (event.type === 'engine:destroyed') {
      candidate = null
      stop()
    }
  }
  function begin(kind: Kind): Candidate | null {
    if (!enabled || !engine || engine.getDiagnostics().runtime.destroyed)
      return null
    if (candidate) {
      candidate = null
      return null
    }
    candidate = {
      kind,
      generation,
      source: engine.getDiagnostics().source!.version,
      epoch: epoch[kind],
      decision: null,
      contributions: []
    }
    return candidate
  }
  function finish(ticket: Candidate | null, ok: boolean) {
    if (!ticket) return
    const view = identity()
    if (candidate !== ticket) return
    candidate = null
    attempts[ticket.kind] = ok ? 'committed' : 'failed'
    if (!ok) return
    if (
      ticket.kind === 'filter' &&
      (!engine ||
        ticket.decision !== false ||
        !engine.snapshot().nodes.some((node) => node.id === 'hidden') ||
        engine.viewSnapshot().nodes.some((node) => node.id === 'hidden'))
    )
      return
    revision[ticket.kind]++
    if (
      !enabled ||
      generation !== ticket.generation ||
      !view ||
      view.status !== 'current' ||
      view.source !== ticket.source
    )
      return
    if (ticket.kind === 'fill') confirmedRules = engine!.getStyleRules()
    proofs[ticket.kind] = {
      stamp: {
        generation,
        source: view.source,
        view: view.view,
        identity: view.identity,
        configuration: revision[ticket.kind],
        epoch: epoch[ticket.kind]
      },
      decision: ticket.decision,
      contributions: ticket.contributions.slice()
    }
  }
  function callback(kind: Kind, decision?: boolean, color?: 'blue' | 'amber') {
    if (!enabled) return
    epoch[kind]++
    if (candidate?.kind !== kind) return
    if (kind === 'filter' && decision !== undefined)
      candidate.decision = decision
    if (color && candidate.contributions.length < 2)
      candidate.contributions.push(color)
  }
  function read() {
    const diagnostics = recorder.snapshot({ rendererReports: true })
    const view = disposed ? null : identity()
    const proof = (kind: Kind) => {
      const item = proofs[kind]
      const current =
        enabled &&
        item &&
        view?.status === 'current' &&
        item.stamp.generation === generation &&
        item.stamp.source === view.source &&
        item.stamp.view === view.view &&
        item.stamp.identity === view.identity &&
        item.stamp.configuration === revision[kind] &&
        item.stamp.epoch === epoch[kind] &&
        (kind !== 'fill' || engine?.getStyleRules() === confirmedRules)
      return {
        validity: item
          ? current
            ? ('current' as const)
            : ('historical' as const)
          : ('unavailable' as const),
        callbacksSinceCommit: item ? epoch[kind] - item.stamp.epoch : null,
        attempt: attempts[kind],
        evidence: item
          ? {
              generation: item.stamp.generation,
              sourceVersion: item.stamp.source,
              viewVersion: item.stamp.view,
              configuration: item.stamp.configuration,
              decision: item.decision,
              contributions: item.contributions.slice()
            }
          : null
      }
    }
    return {
      enabled,
      disposed,
      generation,
      diagnostics,
      filter: proof('filter'),
      fill: proof('fill'),
      terminals: terminals.map((row) => ({ ...row })),
      evicted
    }
  }
  return {
    enable() {
      if (disposed || !engine || engine.getDiagnostics().runtime.destroyed)
        return
      if (enabled) return
      generation++
      enabled = true
      recorder.enable()
      unsubscribe = engine.onAnyLifecycle(observe)
    },
    disable: stop,
    reset() {
      candidate = null
      generation++
      proofs = { filter: null, fill: null }
      terminals = []
      evicted = 0
      attempts.filter = attempts.fill = 'unavailable'
      recorder.reset()
    },
    begin,
    finish,
    callback,
    read,
    correlate(run: number) {
      const row = terminals.find((item) => item.run === run)
      if (enabled && row?.startedObserved && row.generation === generation)
        row.correlated = true
    },
    dispose() {
      if (disposed) return
      try {
        try {
          stop()
        } finally {
          recorder.dispose()
        }
      } finally {
        disposed = true
        engine = null
        candidate = null
        confirmedRules = null
      }
    }
  }
}
export type IntegrationInspector = ReturnType<typeof createIntegrationInspector>

/** Explicit allowlist: no engine records, error values, names, IDs or config serialization. */
export function exportInspector(inspector: IntegrationInspector) {
  const value = inspector.read(),
    state = value.diagnostics.state
  return {
    schema: 'graphora-integration-inspector/v1',
    fixture: 'three-node/v1',
    scope: 'local-example-scalars',
    scalarFreshness: value.disposed ? 'historical' : 'current-read',
    metadata: 'unavailable',
    genericStyleProvenance: 'unavailable',
    physicalPaint: 'unavailable',
    capture: {
      enabled: value.enabled,
      disposed: value.disposed,
      generation: value.generation,
      evicted: value.evicted,
      observed: value.diagnostics.observedEvents,
      historyEvicted: value.diagnostics.evictedEvents
    },
    source: state?.source
      ? {
          version: state.source.version,
          nodes: state.source.nodeCount,
          edges: state.source.edgeCount
        }
      : null,
    view: state?.view
      ? {
          status: state.view.status,
          sourceVersion: state.view.sourceVersion,
          version: state.view.viewVersion,
          nodes: state.view.nodeCount,
          edges: state.view.edgeCount
        }
      : null,
    runtime: state
      ? {
          mounted: state.runtime.mounted,
          destroyed: state.runtime.destroyed,
          rendering: state.runtime.rendering,
          pending: state.runtime.renderPending,
          layouts: state.runtime.activeLayouts,
          animation: state.runtime.animation,
          simulation: state.runtime.simulation ?? 'unavailable',
          motionOwners: state.runtime.motionOwners
        }
      : null,
    extensions: state
      ? {
          installed: state.extensions.installed,
          enabled: state.extensions.enabled
        }
      : null,
    capabilities: {
      scalarDiagnostics: 'available',
      fixtureCallbacks: 'available',
      layoutLifecycle: 'available',
      genericErrorPhase: 'unavailable',
      rendererReports:
        state?.renderer.status === 'inspected'
          ? {
              labels: state.renderer.labels.status,
              crossings: state.renderer.crossings.status,
              flow: state.renderer.flow.status
            }
          : 'unavailable'
    },
    filter: value.filter,
    fill: value.fill,
    layouts: value.terminals.map((row) => ({
      correlated: row.correlated,
      generation: row.generation,
      sourceVersion: row.source,
      status: row.status,
      reason: row.reason
    }))
  }
}
