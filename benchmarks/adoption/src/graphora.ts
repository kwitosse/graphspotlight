import {
  createGraphStore,
  validateRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { type LayoutResult } from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds,
  worldToScreen
} from '@graphspotlight/renderer'

import {
  afterTwoAnimationFrames,
  measureViewportChange,
  recordViewportChange,
  runAdoptionPage,
  timed,
  type Measurements,
  type UnavailableMeasurement
} from './common'
import { mostConnectedNodeId, type AdoptionGraph } from './fixture'
import { measureWorkerTransfer, type CapturedWorkerExchange } from './transfer'

const PADDING = 24

runAdoptionPage(
  {
    name: 'graphora',
    version: 'workspace',
    renderer: 'Canvas 2D (CanvasGraphRenderer)',
    settings: [
      'renderer labels default; fixture has no labels',
      'displayDetail default',
      'preset positions from fixture; worker mode uses createBrowserWorkerForceLayout seed 82'
    ]
  },
  async (text, context) => {
    const measurements: Measurements = {}
    const unavailable: UnavailableMeasurement[] = []
    const details: Record<string, unknown> = {}
    const startedAt = performance.now()

    context.mark('parse')
    const [raw, parseMs] = timed(() => JSON.parse(text) as AdoptionGraph)
    measurements.parseMs = parseMs
    context.checkBudget()

    context.mark('validate')
    measurements.validateMs = timed(() => validateRawGraph(raw))[1]
    context.checkBudget()

    context.mark('normalize')
    // GraphStore.loadGraph validates again, then normalizes and commits.
    const [store, storeLoadMs] = timed(() =>
      createGraphStore(raw as RawGraph<unknown, unknown>)
    )
    measurements.storeLoadMs = storeLoadMs
    measurements.normalizeDerivedMs = Math.max(
      0,
      storeLoadMs - measurements.validateMs
    )
    context.checkBudget()

    context.mark('engine-create')
    const renderer = new CanvasGraphRenderer()
    const [engine, engineCreateMs] = timed(() =>
      createGraphEngine({
        store,
        renderer,
        viewport: createViewport({
          width: context.container.clientWidth,
          height: context.container.clientHeight
        }),
        theme: {
          backgroundColor: '#f8fafc',
          node: { radius: 4, strokeWidth: 0.6 },
          edge: { strokeWidth: 0.6 }
        }
      })
    )
    measurements.engineCreateMs = engineCreateMs
    context.mark('mount')
    const renderErrors: string[] = []
    const stopErrors = engine.onLifecycle('render:error', (event) => {
      renderErrors.push(
        event.error instanceof Error ? event.error.message : String(event.error)
      )
    })
    measurements.mountMs = timed(() => engine.mount(context.container))[1]
    context.checkBudget()

    let disposeLayout = (): void => {}
    let capturedExchange: Promise<CapturedWorkerExchange> | undefined
    if (context.layout === 'worker') {
      context.mark('layout')
      const layout = createBrowserWorkerForceLayout({
        iterations: context.nodeCount > 1000 ? 120 : 90,
        linkDistance: 36,
        chargeStrength: -55,
        collisionRadius: 6,
        centerStrength: 0.05,
        seed: 82,
        timeoutMs: Math.max(1, Math.floor(context.remainingBudgetMs()))
      })
      disposeLayout = () => layout.dispose()
      const exchange = captureNextWorkerExchange()
      const layoutStartedAt = performance.now()
      let result: LayoutResult
      try {
        result = await layout.run(engine.snapshot())
      } finally {
        exchange.restore()
      }
      measurements.layoutTotalMs = performance.now() - layoutStartedAt
      capturedExchange = exchange.captured
      context.checkBudget()

      context.mark('apply')
      measurements.applyMs = timed(() =>
        engine.applyLayoutResult(result, { fitToView: { padding: PADDING } })
      )[1]
    } else {
      context.mark('fit')
      measurements.fitMs = timed(() =>
        engine.setViewport(
          fitBounds(engine.getViewport(), engine.snapshot().bounds, {
            padding: PADDING
          })
        )
      )[1]
      unavailable.push({
        metric: 'layoutTotalMs',
        reason: 'Preset positions; run --layout worker for the Worker split.'
      })
    }
    context.checkBudget()

    context.mark('first-draw')
    const firstDrawStartedAt = performance.now()
    await afterTwoAnimationFrames()
    measurements.firstDrawBoundaryMs = performance.now() - firstDrawStartedAt
    measurements.timeToFirstDrawMs = performance.now() - startedAt
    context.checkBudget()

    const fitted = engine.getViewport()
    details.fittedViewport = fitted
    details.bounds = engine.snapshot().bounds
    context.mark('pan')
    const onRender = (callback: () => void): (() => void) =>
      engine.onLifecycle('render:after', callback)
    recordViewportChange(
      measurements,
      'pan',
      await measureViewportChange(
        () =>
          engine.setViewport({
            center: {
              x: fitted.center.x + 24 / fitted.zoom,
              y: fitted.center.y - 16 / fitted.zoom
            },
            zoom: fitted.zoom
          }),
        onRender,
        context
      )
    )
    engine.setViewport(fitted)
    await afterTwoAnimationFrames()
    context.mark('zoom')
    recordViewportChange(
      measurements,
      'zoom',
      await measureViewportChange(
        () =>
          engine.setViewport({
            center: fitted.center,
            zoom: fitted.zoom * 1.12
          }),
        onRender,
        context
      )
    )
    engine.setViewport(fitted)
    await afterTwoAnimationFrames()
    context.checkBudget()

    context.mark('pick')
    const targetId = mostConnectedNodeId(raw)
    const target = engine.snapshot().nodes.find((node) => node.id === targetId)
    if (!target?.position) throw new Error('Pick target has no position.')
    const point = worldToScreen(fitted, target.position)
    const iterations = 5
    const hitStartedAt = performance.now()
    for (let index = 0; index < iterations; index++) {
      const picked = renderer.pick(point)
      if (picked?.type !== 'node')
        throw new Error('Node-hit pick did not return a node.')
    }
    measurements.pickHitMs = (performance.now() - hitStartedAt) / iterations
    // The corner is usually empty; a fitted 50k Worker layout can reach it,
    // so the result type is recorded instead of asserted.
    let cornerResult = 'none'
    const cornerStartedAt = performance.now()
    for (let index = 0; index < iterations; index++)
      cornerResult = renderer.pick({ x: 2, y: 2 })?.type ?? 'none'
    measurements.pickCornerMs =
      (performance.now() - cornerStartedAt) / iterations
    details.pickCornerResult = cornerResult
    details.pickIterations = iterations
    details.pickTarget = targetId
    details.renderErrors = renderErrors

    if (capturedExchange !== undefined) {
      context.mark('transfer-probe')
      const captured = await capturedExchange
      const transfer = await measureWorkerTransfer(captured)
      measurements.requestTransferMs = transfer.requestTransferMs
      measurements.resultTransferMs = transfer.resultTransferMs
      measurements.requestPostMessageMs = transfer.requestPostMessageMs
      measurements.layoutWorkerDerivedMs = Math.max(
        0,
        measurements.layoutTotalMs -
          transfer.requestTransferMs -
          transfer.resultTransferMs
      )
      details.transferProbe =
        'Same request/result payloads replayed through an echo Worker; ' +
        'worker compute is layoutTotal minus both transfers.'
      context.checkBudget()
    }

    return {
      measurements,
      details,
      unavailable,
      dispose() {
        stopErrors()
        disposeLayout()
        engine.destroy()
      }
    }
  }
)

interface ExchangeCapture {
  readonly captured: Promise<CapturedWorkerExchange>
  restore(): void
}

/**
 * Observes the next Worker request and its reply without changing the
 * library: postMessage is wrapped for one call and an extra listener reads
 * the reply after the library's own listener.
 */
function captureNextWorkerExchange(): ExchangeCapture {
  const original = Worker.prototype.postMessage
  let restored = false
  const restore = (): void => {
    if (restored) return
    restored = true
    Worker.prototype.postMessage = original
  }
  const captured = new Promise<CapturedWorkerExchange>((resolve, reject) => {
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      ...rest: [StructuredSerializeOptions?]
    ) {
      restore()
      this.addEventListener(
        'message',
        (event) => resolve({ request: message, response: event.data }),
        { once: true }
      )
      this.addEventListener('error', () => reject(new Error('Worker error.')), {
        once: true
      })
      return original.call(this, message, ...(rest as []))
    } as typeof Worker.prototype.postMessage
  })
  return { captured, restore }
}
