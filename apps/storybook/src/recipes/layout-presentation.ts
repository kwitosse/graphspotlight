import {
  createGraphEngine,
  GraphLayoutOwnershipError,
  type GraphAnimationOptions,
  type GraphAnimationHandle,
  type GraphAnimationScheduler,
  type GraphEngineLayoutRun,
  type GraphEngineLayoutAnimationOptions,
  type GraphLayoutPreviewHandle
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  type GraphInputHost
} from '@graphspotlight/interactions'
import { createGridLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'

type PreviewAction =
  | 'preview'
  | 'apply'
  | 'restore'
  | 'discard'
  | 'edit source'
  | 'outdated revision'
type MotionAction =
  | 'layout animation'
  | 'layout with manual zoom and fit'
  | 'fit now'
  | 'zoom now'
  | 'camera animation'
  | 'reduced motion'
  | 'advance'
  | 'cancel animation'

function createExampleClock() {
  const frames = new Map<number, (timeMs: number) => void>()
  let sequence = 0
  let timestamp = 0
  let cancelled = 0
  const scheduler: GraphAnimationScheduler = {
    now: () => timestamp,
    requestFrame(callback) {
      frames.set(++sequence, callback)
      return sequence
    },
    cancelFrame(handle) {
      if (typeof handle === 'number' && frames.delete(handle)) cancelled++
    }
  }
  return {
    scheduler,
    advance(delta: number) {
      timestamp += delta
      const pending = [...frames.values()]
      frames.clear()
      for (const callback of pending) callback(timestamp)
    },
    state: () => ({ timestamp, callbacks: frames.size, cancelled })
  }
}

function application(run: GraphEngineLayoutRun) {
  const {
    layoutName,
    appliedNodeCount,
    appliedVersion,
    result,
    bounds,
    viewport
  } = run
  return {
    layoutName,
    appliedNodeCount,
    appliedVersion,
    result,
    bounds,
    viewport
  }
}

export function mountLayoutPresentation(
  host: HTMLElement,
  publish: (result: unknown) => void
) {
  const renderer = new CanvasGraphRenderer()
  const layout = createGridLayout({
    columns: 2,
    cellWidth: 130,
    cellHeight: 76,
    center: { x: 0, y: 39 }
  })
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -65, y: -47 } },
        { id: 'billing', label: 'Billing', position: { x: 65, y: -47 } },
        { id: 'archive', label: 'Archive', position: { x: 140, y: 70 } }
      ],
      edges: [{ id: 'orders', source: 'gateway', target: 'billing' }]
    },
    renderer,
    viewId: 'service-dependencies',
    viewFilters: [
      {
        id: 'active-services',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'archive'
      }
    ]
  })
  const time = createExampleClock()
  let preview: GraphLayoutPreviewHandle | undefined
  let motion: GraphAnimationHandle | undefined
  let publications = 0
  let active = true
  let updates = 0
  const off = engine.on('graph:changed', () => publications++)
  engine.mount(host)
  const inputHost: GraphInputHost = engine
  const detachInput = attachGraphInput(host, inputHost, renderer)

  function report(action: string, details?: unknown) {
    if (!active) return
    engine.render()
    const state = preview?.getState()
    const gateway = state?.positions.find(({ id }) => id === 'gateway')
    const viewport = engine.getViewport()
    const candidate = gateway
      ? engine.pick(worldToScreen(viewport, gateway.position))
      : null
    publish({
      action,
      publications,
      sourcePosition: engine.store.getNode('gateway')?.position,
      positionRevision: engine.getPositionRevision(),
      preview: state && {
        handle: preview?.runId,
        runId: state.runId,
        status: state.status,
        sourceVersion: state.sourceVersion,
        reason: state.reason,
        positions: state.positions,
        view: state.view && { id: state.view.id, version: state.view.version },
        presentation: state.presentation,
        pickedPreviewNode: candidate?.type === 'node' ? candidate.nodeId : null
      },
      viewport,
      clock: time.state(),
      details
    })
  }

  function startPreview(expectedPositionRevision: number) {
    const handle = engine.startLayoutPreview(layout, {
      expectedPositionRevision,
      measureNodes: { padding: 6 },
      fitToView: false,
      output: { edgeRoutes: 'ignore', labelPlacements: 'ignore' }
    })
    void handle.finished.catch(() => undefined)
    return handle
  }

  async function runPreview(action: PreviewAction) {
    try {
      switch (action) {
        case 'preview':
          preview?.discard()
          preview = startPreview(engine.getPositionRevision())
          report('computing')
          await preview.ready
          report(action)
          break
        case 'apply': {
          if (!preview) return
          const apply = preview.apply()
          report('applying', { sharesFinished: apply === preview.finished })
          report('applied', {
            ...application(await apply),
            sharesFinished: apply === preview.finished
          })
          break
        }
        case 'restore':
          preview?.restore()
          report(action)
          break
        case 'discard':
          if (!preview) return
          preview.discard()
          await preview.finished
          break
        case 'edit source':
          engine.store.updateNodeAttributes('gateway', {
            label: 'Gateway v' + ++updates
          })
          await preview?.finished
          report(action)
          break
        case 'outdated revision': {
          const expected = engine.getPositionRevision()
          engine.cancelPositionWork()
          await startPreview(expected).finished
          break
        }
      }
    } catch (error) {
      if (error instanceof GraphLayoutOwnershipError) {
        const { expected, current } = structuredClone({
          expected: error.expected,
          current: error.current
        })
        const diagnostic = new GraphLayoutOwnershipError(expected, current)
        report(action, {
          error: diagnostic.name,
          expected: diagnostic.expected,
          current: diagnostic.current
        })
      } else
        report(action, {
          error: error instanceof Error ? error.message : String(error)
        })
    }
  }

  function runMotion(action: MotionAction) {
    if (action === 'advance') {
      time.advance(25)
      report(action)
      return
    }
    if (action === 'fit now' || action === 'zoom now') {
      if (action === 'fit now') engine.fitToView()
      else
        engine.setZoomViewport({
          zoom: engine.getViewport().zoom * 1.25
        })
      report(action)
      return
    }
    if (action === 'cancel animation') {
      motion?.cancel()
      report(action)
      return
    }
    const settings: GraphAnimationOptions = {
      durationMs: 100,
      easing: 'linear',
      scheduler: time.scheduler,
      reducedMotion: action === 'reduced motion'
    }
    if (
      action === 'layout animation' ||
      action === 'layout with manual zoom and fit'
    ) {
      const candidate = layout.run(engine.viewSnapshot())
      const first = candidate.positions[0]
      const allowTakeover = action === 'layout with manual zoom and fit'
      const layoutOptions: GraphEngineLayoutAnimationOptions = {
        ...settings,
        cameraUpdates: allowTakeover ? 'continue-layout' : 'cancel',
        fromPositions: [
          { id: first.id, key: first.key, position: { x: -65, y: -90 } }
        ],
        fitToView: allowTakeover
      }
      motion = engine.animateLayoutResult(candidate, layoutOptions)
    } else {
      motion = engine.animateViewport(
        { center: { x: 12, y: 20 }, zoom: 2 },
        {
          ...settings,
          graphUpdates: 'continue'
        }
      )
    }
    const running = motion
    void running.finished.then(
      ({ status }) => {
        if (motion === running) report(status, { status })
      },
      (error: unknown) => {
        if (motion === running)
          report('animation failed', { error: String(error) })
      }
    )
    report(action)
  }
  report('source graph')
  return {
    engine,
    runPreview,
    runMotion,
    destroy() {
      active = false
      off()
      detachInput()
      engine.destroy()
    }
  }
}
