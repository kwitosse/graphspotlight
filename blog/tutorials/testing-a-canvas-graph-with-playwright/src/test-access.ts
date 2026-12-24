import type { GraphRef } from '@graphspotlight/react'
import { worldToScreen } from '@graphspotlight/renderer'

declare global {
  interface Window {
    /** Position in the graph element, or null while there is none to click. */
    nodePoint?: (id: string) => { x: number; y: number } | null
  }
}

export function exposeNodePoints<N, E>(view: GraphRef<N, E>) {
  const engine = view.getEngine()
  if (!engine) return
  let arranged = false
  engine.onLifecycle('layout:started', () => (arranged = false))
  engine.onLifecycle('layout:completed', () => (arranged = true))

  window.nodePoint = (id) => {
    const node = engine.viewSnapshot().nodes.find((item) => item.id === id)
    if (!arranged || !node?.position) return null
    return worldToScreen(engine.getViewport(), node.position)
  }
}
