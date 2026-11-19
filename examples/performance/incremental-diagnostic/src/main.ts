import { IncrementalLayout } from '@graphora/layouts'
import { CanvasGraphRenderer } from '@graphora/renderer'
import { GraphEngine } from '@graphora/engine'
import { runCombinedQuality } from '../../combined-quality/src/workload.js'
import '../../combined-quality/src/style.css'
import { installIncrementalTrace, analyzeTrace } from './trace.js'
import { installNativeAttribution } from './native-attribution.js'

let used = false
let trace: ReturnType<typeof installIncrementalTrace> | undefined
let nativeAttribution: ReturnType<typeof installNativeAttribution> | undefined
const restore = () => {
  try {
    trace?.stop()
  } finally {
    nativeAttribution?.stop()
  }
}
async function run(): Promise<
  Record<string, unknown> & { controlsPassed: boolean }
> {
  if (used) throw new Error('This diagnostic page permits exactly one case.')
  used = true
  try {
    if (window.__GRAPHORA_NATIVE_ATTRIBUTION__ === true)
      nativeAttribution = installNativeAttribution(
        CanvasRenderingContext2D.prototype,
        CanvasGraphRenderer.prototype
      )
    trace = installIncrementalTrace({
      layout: IncrementalLayout.prototype,
      renderer: CanvasGraphRenderer.prototype,
      engine: GraphEngine.prototype,
      canvas: CanvasRenderingContext2D.prototype,
      timers: globalThis,
      intl: Intl,
      segmenter: Intl.Segmenter.prototype
    })
    const probe = trace.probeSegmenter()
    if (probe.constructors !== 1 || probe.calls !== 1 || probe.segments !== 2)
      throw new Error('Segmenter wrapper preflight failed')
    const workload = await runCombinedQuality({
      nodeCount: 1000,
      detail: 'off',
      overview: false,
      shape: 'clustered',
      seed: 20260910
    })
    const intervals = trace.stop()
    const native = nativeAttribution?.stop()
    const analysis = analyzeTrace(intervals)
    return {
      kind: 'incremental-diagnostic',
      controlsPassed:
        Object.values(analysis.controls).every(Boolean) &&
        analysis.sixYields &&
        (!native ||
          (native.restored && native.bounded && native.capturedWithoutErrors)),
      ...(native ? { nativeAttribution: native } : {}),
      trace: intervals,
      analysis,
      workload,
      callerAwaitMs: workload.measurements.incrementalComputeMs,
      limitations:
        'One instrumented standalone entry, without the original idle25-node reference. Same shared workload/library source. No timing acceptance value, no pure-CPU attribution; prototype observers add overhead.'
    }
  } catch (error) {
    const intervals = trace?.stop()
    const native = nativeAttribution?.stop()
    return {
      kind: 'incremental-diagnostic-error',
      controlsPassed: false,
      error: error instanceof Error ? error.message : String(error),
      trace: intervals,
      ...(native ? { nativeAttribution: native } : {}),
      analysis: intervals ? analyzeTrace(intervals) : null
    }
  } finally {
    restore()
  }
}
declare global {
  interface Window {
    __GRAPHORA_NATIVE_ATTRIBUTION__?: boolean
    __GRAPHORA_INCREMENTAL_DIAGNOSTIC__: {
      run: typeof run
      restore: typeof restore
    }
  }
}
window.__GRAPHORA_INCREMENTAL_DIAGNOSTIC__ = { run, restore }
document.documentElement.dataset.diagnosticReady = 'true'
