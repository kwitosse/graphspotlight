import type { CanvasEdgeVisualContext } from './custom-visuals.js'
import type { EdgeMarkerGeometry } from './edge-decorations.js'
import type { PathMark } from './visual-marks.js'

/** What a ready-made edge style consists of, in CSS pixels on the screen. */
export interface EdgeDrawing {
  readonly marks: readonly PathMark[]
  readonly markers: readonly EdgeMarkerGeometry[]
  readonly markerColor: string
}

export interface EdgeDrawer {
  draw(visual: CanvasEdgeVisualContext, timeMs: number): EdgeDrawing
  readonly animated: boolean
  /** Whether it changes with its nodes, for example with their color. */
  readonly readsNodes: boolean
}

const drawers = new WeakMap<object, EdgeDrawer>()

export function setEdgeDrawer(visual: object, drawer: EdgeDrawer): void {
  drawers.set(visual, drawer)
}

/** The parts of a ready-made edge style, for renderers that paint them. */
export function edgeDrawerOf(visual: object): EdgeDrawer | undefined {
  return drawers.get(visual)
}
