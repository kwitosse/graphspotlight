import { IncrementalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { GraphEngine } from '@graphspotlight/engine'
import { runCombinedQuality } from '../../combined-quality/src/workload.js'
import '../../combined-quality/src/style.css'
import { installIncrementalTrace, analyzeTrace } from './trace.js'
import { installNativeAttribution } from './native-attribution.js'
import { installCacheAccounting } from './cache-accounting.js'
import {
  probeCacheAccounting,
  probeOrderedCacheTrace
} from './cache-accounting-probe.js'

let used = false
let trace: ReturnType<typeof installIncrementalTrace> | undefined
let cacheAccounting: ReturnType<typeof installCacheAccounting> | undefined
let orderedControl: ReturnType<typeof probeOrderedCacheTrace> | undefined
let cacheControl: ReturnType<typeof probeCacheAccounting> | undefined
let nativeAttribution: ReturnType<typeof installNativeAttribution> | undefined
const restore = () => {
  try {
    trace?.stop()
  } finally {
    try {
      cacheAccounting?.stop()
    } finally {
      nativeAttribution?.stop()
    }
  }
}
async function run(): Promise<
  Record<string, unknown> & { controlsPassed: boolean }
> {
  if (used) throw new Error('This diagnostic page permits exactly one case.')
  used = true
  try {
    if (
      window.__GRAPHORA_CACHE_LOOKUP_TRACE__ === true &&
      window.__GRAPHORA_CACHE_ACCOUNTING__ !== true
    )
      throw new Error('Ordered lookup trace requires cache accounting')
    if (window.__GRAPHORA_CACHE_ACCOUNTING__ === true) {
      const createProbe = () => {
        const renderer = new CanvasGraphRenderer(),
          container = document.createElement('div')
        try {
          renderer.mount(container)
          const context = Reflect.get(
            renderer,
            'context'
          ) as CanvasRenderingContext2D | null
          if (!context) throw new Error('Cache preflight needs real Canvas')
          return {
            renderer,
            prototype: CanvasGraphRenderer.prototype,
            context,
            remount: () => renderer.mount(container),
            dispose: () => renderer.destroy()
          }
        } catch (error) {
          renderer.destroy()
          throw error
        }
      }
      if (window.__GRAPHORA_CACHE_LOOKUP_TRACE__ === true) {
        orderedControl = probeOrderedCacheTrace(createProbe)
        if (!orderedControl.passed)
          throw new Error('Ordered cache trace preflight failed')
      }
      cacheControl = probeCacheAccounting(createProbe)
      if (!cacheControl.passed)
        throw new Error('Cache accounting preflight failed')
    }
    if (window.__GRAPHORA_NATIVE_ATTRIBUTION__ === true)
      nativeAttribution = installNativeAttribution(
        CanvasRenderingContext2D.prototype,
        CanvasGraphRenderer.prototype
      )
    if (window.__GRAPHORA_CACHE_ACCOUNTING__ === true)
      cacheAccounting = installCacheAccounting(
        CanvasGraphRenderer.prototype,
        {},
        false,
        window.__GRAPHORA_CACHE_LOOKUP_TRACE__ === true ? {} : undefined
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
    const accounting = cacheAccounting?.stop()
    const native = nativeAttribution?.stop()
    const analysis = analyzeTrace(intervals)
    return {
      kind: 'incremental-diagnostic',
      controlsPassed:
        Object.values(analysis.controls).every(Boolean) &&
        analysis.sixYields &&
        (!native ||
          (native.restored &&
            native.bounded &&
            native.capturedWithoutErrors)) &&
        (!accounting ||
          (cacheControl?.passed === true &&
            Object.values(accounting.controls).every(Boolean))),
      ...(native ? { nativeAttribution: native } : {}),
      ...(cacheControl ? { cacheAccountingControl: cacheControl } : {}),
      ...(orderedControl ? { orderedLookupTraceControl: orderedControl } : {}),
      ...(accounting
        ? {
            cacheAccounting: accounting,
            nativeMeasureCountMinusObservedCacheReadAttempts:
              intervals.nativeMeasures - accounting.totals.nativeCalls
          }
        : {}),
      trace: intervals,
      analysis,
      workload,
      callerAwaitMs: workload.measurements.incrementalComputeMs,
      limitations:
        'One instrumented standalone entry, without the original idle25-node reference. Same shared workload/library source. No timing acceptance value, no pure-CPU attribution; prototype observers add overhead.'
    }
  } catch (error) {
    const intervals = trace?.stop()
    const accounting = cacheAccounting?.stop()
    const native = nativeAttribution?.stop()
    return {
      kind: 'incremental-diagnostic-error',
      controlsPassed: false,
      error: error instanceof Error ? error.message : String(error),
      trace: intervals,
      ...(native ? { nativeAttribution: native } : {}),
      ...(cacheControl ? { cacheAccountingControl: cacheControl } : {}),
      ...(orderedControl ? { orderedLookupTraceControl: orderedControl } : {}),
      ...(accounting ? { cacheAccounting: accounting } : {}),
      analysis: intervals ? analyzeTrace(intervals) : null
    }
  } finally {
    restore()
  }
}
declare global {
  interface Window {
    __GRAPHORA_NATIVE_ATTRIBUTION__?: boolean
    __GRAPHORA_CACHE_ACCOUNTING__?: boolean
    __GRAPHORA_CACHE_LOOKUP_TRACE__?: boolean
    __GRAPHORA_INCREMENTAL_DIAGNOSTIC__: {
      run: typeof run
      restore: typeof restore
    }
  }
}
window.__GRAPHORA_INCREMENTAL_DIAGNOSTIC__ = { run, restore }
document.documentElement.dataset.diagnosticReady = 'true'
