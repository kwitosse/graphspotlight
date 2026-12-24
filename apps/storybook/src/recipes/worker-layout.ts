import { createGraphEngine } from '@graphspotlight/engine'
import {
  createForceLayout,
  createLayoutAbortError,
  isLayoutAbortError,
  type LayoutAbortError,
  type LayoutAbortReason
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'

export async function arrangeServices(
  mode: 'worker' | 'cpu',
  signal: AbortSignal
) {
  const actual =
    mode === 'worker' && typeof Worker === 'function' ? 'worker' : 'cpu'
  const worker =
    actual === 'worker'
      ? createBrowserWorkerForceLayout({ seed: 19, iterations: 40 })
      : undefined
  const layout = worker ?? createForceLayout({ seed: 19, iterations: 40 })
  const engine = createGraphEngine({
    graph: {
      nodes: [{ id: 'gateway' }, { id: 'orders' }, { id: 'archive' }],
      edges: [
        { source: 'gateway', target: 'orders' },
        { source: 'orders', target: 'archive' }
      ]
    },
    layout
  })
  const cancel = () => {
    engine.cancelPositionWork()
    worker?.cancel()
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    signal.throwIfAborted()
    await engine.runLayout()
    signal.throwIfAborted()
    return {
      backend: actual,
      fallback: mode !== actual ? 'This browser does not expose Worker.' : null,
      positions: engine
        .snapshot()
        .nodes.map(({ id, position }) => ({ id, position }))
    }
  } catch (error) {
    if (!isLayoutAbortError(error)) throw error
    // A stopped run is no failure. `reason` tells what stopped it.
    const stopped: LayoutAbortError = error
    const reason: LayoutAbortReason = stopped.reason
    throw createLayoutAbortError(
      `${stopped.name}: the arrangement was stopped (${reason}).`,
      reason,
      { cause: stopped }
    )
  } finally {
    signal.removeEventListener('abort', cancel)
    engine.destroy()
    worker?.dispose()
  }
}
