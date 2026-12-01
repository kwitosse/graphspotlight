import { createGraphStore } from '@graphspotlight/core'
import {
  createWebGLForceLayout,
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
  return { positions: scene.positions, report: layout.getLastReport() }
}
