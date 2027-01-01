import type { RawGraphInput, RawNode } from '@graphspotlight/core'
import type { ViewportPartial, ViewportState } from '@graphspotlight/renderer'

import type {
  GraphEngineLayoutOptions,
  GraphEngineLayoutRun
} from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'
import { startInitialLayout } from './initial-layout.js'
import type { GraphPositionMemory } from './position-memory.js'

/**
 * Runs the layout that an app passed to a component to its end. It starts again
 * when the data or a node size changes underneath. It gives way, with `null`,
 * when a person drags a node, when something else starts a layout, or once
 * `isCurrent` returns false. A layout that fails still rejects, and a graph
 * without any place gets the automatic layout with the fit of `options`.
 */
export async function finishLayout<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  start: () => Promise<GraphEngineLayoutRun | null>,
  isCurrent: () => boolean,
  options?: GraphEngineLayoutOptions
): Promise<GraphEngineLayoutRun | null> {
  let runId: number | undefined
  let interrupted: 'layout:stale' | 'layout:cancelled' | undefined
  const stopListening = engine.onAnyLifecycle((event) => {
    if (event.type === 'layout:started') runId ??= event.runId
    else if (
      (event.type === 'layout:stale' || event.type === 'layout:cancelled') &&
      event.runId === runId
    )
      interrupted = event.type
  })
  try {
    do {
      runId = interrupted = undefined
      try {
        return await start()
      } catch (error) {
        if (isCurrent() && interrupted === undefined) {
          placeAfterFailure(engine, options)
          throw error
        }
      }
    } while (isCurrent() && interrupted === 'layout:stale')
    return null
  } finally {
    stopListening()
  }
}

/**
 * Arranges a graph whose first layout failed, because all of its nodes would
 * otherwise lie on one point. Does nothing once a node has a place.
 */
export function placeAfterFailure<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  { fitToView, measureNodes }: GraphEngineLayoutOptions = {}
): void {
  try {
    startInitialLayout(engine, {
      ...(fitToView !== undefined && { fitToView }),
      ...(measureNodes && { measureNodes })
    })
  } catch {
    // The app hears about the failure of its own layout.
  }
}

/** Calls the listener after a layout has moved the camera to fit the graph. */
export function onLayoutFit<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  listener: (viewport: ViewportState) => void
): void {
  engine['state'].onLayoutFit = listener
}

/**
 * True while a layout or simulation runs. Right after the app got the engine,
 * it is the app's own, and the component's layout must not replace it.
 */
export function isArranging<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>
): boolean {
  const { activeLayouts, simulation } = engine.getDiagnostics().runtime
  return activeLayouts > 0 || simulation !== null
}

/**
 * Runs the layout again because the app asked for it. Without a layout of the
 * app, that is the automatic one, which then may move every node. `null` means
 * that the app places the nodes itself.
 */
export async function runGraphLayout<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  layout: unknown,
  options: GraphEngineLayoutOptions | undefined
): Promise<GraphEngineLayoutRun | null> {
  engine['state'].viewAfterUpdate = null
  if (layout === null || engine['state'].layout)
    return engine.runLayout(options)
  engine.cancelPositionWork()
  const job = startInitialLayout(engine, { ...options, rearrange: true })
  return job ? job.finished : null
}

/**
 * True when a graph that keeps its positions has none yet, neither remembered
 * nor in its data. It still needs its first layout.
 */
export function awaitsFirstLayout(
  memory: Pick<GraphPositionMemory, 'size'>,
  graph: RawGraphInput
): boolean {
  return memory.size === 0 && hasNoPlaces(graph)
}

/**
 * True when no node of the graph has a position. Also true for input that is no
 * graph, so that the engine can say what is wrong with it.
 */
export function hasNoPlaces(graph: RawGraphInput | undefined): boolean {
  const nodes: unknown = graph?.nodes
  return (
    !Array.isArray(nodes) ||
    nodes.every((node: RawNode | null) => node?.position === undefined)
  )
}

/**
 * Moves the camera to a viewport that the app controls. Returns the new
 * viewport, or null when nothing changed. A stored viewport also holds the size
 * the graph had back then, so a mounted graph keeps its own size.
 */
export function updateGraphViewport<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  { center, zoom, minZoom, maxZoom }: ViewportPartial
): ViewportState | null {
  const before = engine.getViewport()
  const same = (next: ViewportPartial) =>
    (next.zoom ?? before.zoom) === before.zoom &&
    (next.minZoom ?? before.minZoom) === before.minZoom &&
    (next.maxZoom ?? before.maxZoom) === before.maxZoom &&
    (next.center ?? before.center).x === before.center.x &&
    (next.center ?? before.center).y === before.center.y
  const camera = { center, zoom, minZoom, maxZoom }
  if (same(camera)) return null
  const after = engine.setViewport(camera)
  // A value outside the zoom limits never matches, but changes nothing.
  return same(after) ? null : after
}
