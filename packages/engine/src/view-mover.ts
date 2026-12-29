import type { Point } from '@graphspotlight/core'
import { worldToScreen, type ViewportState } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import type { ChangeTools } from './graph-changes.js'
import type { GraphItemControlOptions } from './graph-items.js'

/** A place closer to the edge of the picture than this moves the camera. */
const MARGIN = 48

/** For a panel above the graph that leads to places in it. */
export function createViewMover<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  element: HTMLElement,
  tools: Pick<ChangeTools, 'awaitsHostSize' | 'graphSurface' | 'moveCamera'>
) {
  /** Where the camera goes at the moment. */
  let target: Pick<ViewportState, 'center' | 'zoom'> | null = null

  /** The parts of the graph beside the panel, the largest one first. */
  function freeAreas({ width, height }: ViewportState) {
    const all = { left: 0, top: 0, right: width, bottom: height }
    const surface = tools.graphSurface(engine)
    if (!surface?.contains(element)) return [all]
    const frame = surface.getBoundingClientRect()
    const panel = element.getBoundingClientRect()
    const sizeOf = ({ left, top, right, bottom }: typeof all) =>
      Math.max(0, right - left) * Math.max(0, bottom - top)
    return [
      { ...all, left: panel.right - frame.left },
      { ...all, right: panel.left - frame.left },
      { ...all, top: panel.bottom - frame.top },
      { ...all, bottom: panel.top - frame.top }
    ].sort((a, b) => sizeOf(b) - sizeOf(a))
  }

  /** Moves the camera only when the change is out of sight. */
  return function bringIntoView(
    points: readonly Point[],
    options: GraphItemControlOptions
  ): void {
    if (tools.awaitsHostSize(engine['state'])) return
    const viewport = { ...engine.getViewport(), ...target }
    const areas = freeAreas(viewport)
    const isVisible = points.every((point) => {
      const { x, y } = worldToScreen(viewport, point)
      return areas.some(({ left, top, right, bottom }) => {
        const marginX = Math.min(MARGIN, (right - left) / 4)
        const marginY = Math.min(MARGIN, (bottom - top) / 4)
        return (
          x >= left + marginX &&
          x <= right - marginX &&
          y >= top + marginY &&
          y <= bottom - marginY
        )
      })
    })
    if (isVisible) return
    const { left, top, right, bottom } = areas[0]!
    const [width, height] = [right - left, bottom - top]
    if (width <= 0 || height <= 0) return
    const xs = points.map(({ x }) => x)
    const ys = points.map(({ y }) => y)
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
    const fit = Math.min(
      (width * 0.6) / Math.max(1, maxX - minX),
      (height * 0.6) / Math.max(1, maxY - minY)
    )
    const zoom = Math.max(viewport.minZoom, Math.min(viewport.zoom, fit))
    const next = {
      center: {
        x: (minX + maxX) / 2 - (left + right - viewport.width) / 2 / zoom,
        y: (minY + maxY) / 2 - (top + bottom - viewport.height) / 2 / zoom
      },
      zoom
    }
    target = next
    void tools
      .moveCamera(engine, next, options)
      .catch(() => undefined)
      .then(() => {
        if (target === next) target = null
      })
  }
}
