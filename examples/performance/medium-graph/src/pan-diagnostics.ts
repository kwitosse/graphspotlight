import type {
  GraphEngine,
  GraphEngineRenderScheduler
} from '@graphspotlight/engine'

export interface PanRenderDiagnosticEvidence {
  viewportUpdateCpuMs: number
  /** Time from entering the scheduled callback to render:before, after snapshot preparation. */
  preparationCpuMs: number
  /** Sum of synchronous CanvasGraphRenderer.render calls in the original boundary. */
  canvasRenderCpuMs: number
  /** From synchronous viewport update completion until the first render callback starts. */
  initialFrameWaitMs: number
  /** From the last render:after event until the original two-RAF boundary resolves. */
  trailingFrameWaitMs: number
  renderCount: number
  schedulerCallbackCount: number
}

/** Opt-in attribution only; the scheduler retains the default browser RAF policy. */
export class PanRenderDiagnostics {
  private active = false
  private callbackAt = 0
  private callbacks = 0
  private updateEndedAt = 0
  private viewportUpdateCpuMs = 0
  evidence?: PanRenderDiagnosticEvidence

  readonly scheduler: GraphEngineRenderScheduler = {
    schedule: (callback) =>
      requestAnimationFrame((time) => {
        if (this.active) {
          this.callbackAt = performance.now()
          this.callbacks++
        }
        callback(time)
      }),
    cancel: (handle) => cancelAnimationFrame(handle as number)
  }

  update(update: () => void): void {
    const startedAt = performance.now()
    update()
    this.updateEndedAt = performance.now()
    this.viewportUpdateCpuMs = this.updateEndedAt - startedAt
  }

  async measure(
    engine: GraphEngine,
    renderer: {
      beginRenderMeasurement(): void
      finishRenderMeasurement(): number
    },
    originalBoundary: () => Promise<number>
  ): Promise<number> {
    let preparationCpuMs = 0
    let renderCount = 0
    let firstCallbackAt: number | undefined
    let lastRenderAfterAt: number | undefined
    const before = engine.onLifecycle('render:before', () => {
      const now = performance.now()
      firstCallbackAt ??= this.callbackAt
      preparationCpuMs += now - this.callbackAt
      renderCount++
    })
    const after = engine.onLifecycle('render:after', () => {
      lastRenderAfterAt = performance.now()
    })
    this.evidence = undefined
    this.callbacks = 0
    this.active = true
    renderer.beginRenderMeasurement()
    let boundaryMs: number
    let endedAt: number
    let canvasRenderCpuMs: number
    try {
      boundaryMs = await originalBoundary()
      endedAt = performance.now()
    } finally {
      this.active = false
      canvasRenderCpuMs = renderer.finishRenderMeasurement()
      before()
      after()
    }
    if (firstCallbackAt === undefined || lastRenderAfterAt === undefined)
      throw new Error('Pan diagnostics did not observe a complete render.')
    this.evidence = {
      viewportUpdateCpuMs: this.viewportUpdateCpuMs,
      preparationCpuMs,
      canvasRenderCpuMs,
      initialFrameWaitMs: firstCallbackAt - this.updateEndedAt,
      trailingFrameWaitMs: endedAt - lastRenderAfterAt,
      renderCount,
      schedulerCallbackCount: this.callbacks
    }
    return boundaryMs
  }
}
