import { getSourceNodeSize } from '@graphspotlight/core'
import {
  createDiagramTools,
  type DiagramToolsOptions,
  type RectangleResizeOptions
} from '@graphspotlight/editing'

/** Application-level aliases for the pilot's app-owned rectangle contract. */
export const GRAPHORA_NODE_SIZE_ATTRIBUTE = 'graphora:nodeSize'
export const readAppNodeSize = getSourceNodeSize

export function createCompatibleDiagramTools<N, E>(
  options: DiagramToolsOptions<N, E> & {
    readonly resizeRectangles?: RectangleResizeOptions
  }
) {
  const { resizeRectangles, ...current } = options
  if (resizeRectangles !== undefined && current.rectangles !== undefined)
    throw new TypeError(
      'Choose one rectangle option: rectangles or resizeRectangles.'
    )
  return createDiagramTools({
    ...current,
    ...(resizeRectangles === undefined ? {} : { rectangles: resizeRectangles })
  })
}
