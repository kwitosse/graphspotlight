import { createGraphStore } from '@graphspotlight/core'
import {
  createWebGLForceLayout,
  DEFAULT_WEBGL_FORCE_MAX_NODES,
  layoutWebGLPackageName,
  WebGLForceLayout,
  type WebGLForceReport,
  type WebGLForceTimings,
  type WebGLForceLayoutOptions
} from '@graphspotlight/layout-webgl'

const createServiceStore = () =>
  createGraphStore({
    nodes: [{ id: 'ingress' }, { id: 'api' }, { id: 'archive' }],
    edges: [
      { source: 'ingress', target: 'api' },
      { source: 'api', target: 'archive' }
    ]
  })

export async function arrangeOverBudget(
  fallback: WebGLForceLayoutOptions['fallback']
) {
  const store = createServiceStore()
  const layout = createWebGLForceLayout({
    seed: 21,
    maxNodes: 2,
    iterations: 30,
    fallback
  })
  const scene = await layout.run(store.snapshot())
  const frame = layout.getLastReport()
  return {
    positions: scene.positions,
    report: frame,
    sourcePackage: layoutWebGLPackageName,
    defaultNodeBudget: DEFAULT_WEBGL_FORCE_MAX_NODES,
    nodeCount: store.snapshot().nodes.length
  }
}

function readTimings({
  setupMs,
  uploadMs,
  computeMs,
  readbackMs,
  totalMs
}: WebGLForceTimings) {
  return { setupMs, uploadMs, computeMs, readbackMs, totalMs }
}

function readReport({
  backend,
  fallbackReason,
  nodeCount,
  edgeCount,
  iterations,
  timings,
  renderer
}: WebGLForceReport) {
  return {
    backend,
    fallbackReason,
    nodeCount,
    edgeCount,
    iterations,
    timings: readTimings(timings),
    rendererReported: Boolean(renderer)
  }
}

/** WebGL needs a browser document and a WebGL2 implementation with float targets. */
export async function arrangeWithinBudget(
  document: Document,
  fallback: WebGLForceLayoutOptions['fallback']
) {
  const store = createServiceStore()
  let observed: ReturnType<typeof readReport> | undefined
  const layout = new WebGLForceLayout({
    document,
    fallback,
    maxNodes: 3,
    iterations: 12,
    seed: 21,
    onReport: (report) => {
      observed = readReport(report)
    }
  })
  const outcome = await layout.run(store.snapshot())
  return {
    name: layout.name,
    supportsAbort: layout.capabilities.abortSignal,
    positions: outcome.positions,
    observed,
    lastReport: layout.getLastReport()?.backend
  }
}
