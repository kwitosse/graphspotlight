import { createGraphStore } from '@graphspotlight/core'
import {
  createWebGLForceLayout,
  DEFAULT_WEBGL_FORCE_MAX_NODES,
  layoutWebGLPackageName,
  type WebGLForceLayoutOptions
} from '@graphspotlight/layout-webgl'

export async function arrangeOverBudget(
  fallback: WebGLForceLayoutOptions['fallback']
) {
  const store = createGraphStore({
    nodes: [{ id: 'ingress' }, { id: 'api' }, { id: 'archive' }],
    edges: [
      { source: 'ingress', target: 'api' },
      { source: 'api', target: 'archive' }
    ]
  })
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
