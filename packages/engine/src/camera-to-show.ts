import type {
  ViewportPadding,
  ViewportPaddingInput,
  ViewportSize,
  ViewportState
} from '@graphspotlight/renderer'
import {
  fitSceneExtents,
  type SceneExtentItem
} from '@graphspotlight/renderer/internal'

import { aboveInset } from './engine-camera.js'
import type { EngineState } from './engine-state.js'

export interface Camera {
  readonly center: { readonly x: number; readonly y: number }
  readonly zoom: number
}

/**
 * The nearest camera that shows these nodes whole. It never comes closer, and
 * moves away only when they need more room. `camera` is null when all of them
 * are in view. `items` are those that are not.
 */
export function cameraToShow<NodeData, EdgeData, Item extends SceneExtentItem>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  drawn: readonly Item[],
  options: {
    readonly padding: ViewportPaddingInput
    readonly maxZoom?: number
    /** Keeps the others among them in view as well. */
    readonly together?: boolean
  }
): { readonly items: readonly Item[]; readonly camera: Camera | null } {
  const padding = usablePadding(
    aboveInset(runtime, viewport, { padding: options.padding }).padding!,
    viewport
  )
  const items = drawn.filter((item) => {
    const { x, y } = shiftIntoView([item], viewport, viewport, padding)
    return x !== 0 || y !== 0
  })
  if (items.length === 0) return { items, camera: null }
  const { maxZoom = Infinity, together = false } = options
  const wanted = together ? drawn : items
  const zoom = Math.min(viewport.zoom, Math.max(maxZoom, viewport.minZoom))
  const fit = fitSceneExtents(viewport, wanted, {
    padding,
    maxZoom: zoom,
    belowMinZoom: 'clamp'
  })
  if (fit.zoom < zoom * 0.999) return { items, camera: fit }
  const { center } = viewport
  const { x, y } = shiftIntoView(wanted, { center, zoom }, viewport, padding)
  return {
    items,
    camera: { zoom, center: { x: center.x + x / zoom, y: center.y + y / zoom } }
  }
}

/** Padding that is too large for a small host shrinks. */
function usablePadding(
  input: ViewportPaddingInput,
  { width, height }: ViewportSize
): ViewportPadding {
  const {
    top = 0,
    right = 0,
    bottom = 0,
    left = 0
  } = typeof input === 'number'
    ? { top: input, right: input, bottom: input, left: input }
    : input
  const x = Math.min(1, (width * 0.75) / (left + right || 1))
  const y = Math.min(1, (height * 0.75) / (top + bottom || 1))
  return { top: top * y, right: right * x, bottom: bottom * y, left: left * x }
}

/** The shortest camera move in pixels that brings the items into view. */
function shiftIntoView(
  items: readonly SceneExtentItem[],
  { center, zoom }: Camera,
  { width, height }: ViewportSize,
  padding: ViewportPadding
): { readonly x: number; readonly y: number } {
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const item of items) {
    const label = item.labelBelow ?? { width: 0, height: 0 }
    const x = (item.center.x - center.x) * zoom + width / 2
    const y = (item.center.y - center.y) * zoom + height / 2
    const halfWidth = Math.max(item.halfWidth * zoom, label.width / 2)
    const { margin } = item
    left = Math.min(left, x - halfWidth - (margin?.left ?? 0))
    right = Math.max(right, x + halfWidth + (margin?.right ?? 0))
    top = Math.min(top, y - item.halfHeight * zoom - (margin?.top ?? 0))
    bottom = Math.max(
      bottom,
      y + item.halfHeight * zoom + label.height + (margin?.bottom ?? 0)
    )
  }
  const shift = (from: number, to: number, min: number, max: number) => {
    // Less than half a pixel is not worth a move.
    if (from >= min - 0.5 && to <= max + 0.5) return 0
    if (to - from > max - min) return (from + to - min - max) / 2
    return from < min ? from - min : to - max
  }
  return {
    x: shift(left, right, padding.left, width - padding.right),
    y: shift(top, bottom, padding.top, height - padding.bottom)
  }
}
