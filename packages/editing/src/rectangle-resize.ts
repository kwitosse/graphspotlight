import {
  getSourceNodeSize,
  type GraphNode,
  type Point
} from '@graphspotlight/core'

/** @experimental */
export type ResizeCorner = 'nw' | 'ne' | 'se' | 'sw'
/** @experimental */
export interface RectangleResizeOptions {
  readonly minWidth?: number
  readonly maxWidth?: number
  readonly minHeight?: number
  readonly maxHeight?: number
  /** Alpha.2 fixed aspect ratio, available through resizeRectangles. */
  readonly aspectRatio?: number | 'initial'
  /** Retain the source aspect ratio; grid snaps the dominant axis. */
  readonly preserveAspectRatio?: boolean
}

export const resizeCorners = ['nw', 'ne', 'se', 'sw'] as const
export const signs = (corner: ResizeCorner) => ({
  x: corner.endsWith('e') ? 1 : -1,
  y: corner.startsWith('s') ? 1 : -1
})
export function rectangleLimits(options: RectangleResizeOptions) {
  const {
    minWidth = 1,
    maxWidth = Infinity,
    minHeight = 1,
    maxHeight = Infinity
  } = options
  if (!(
    Number.isFinite(minWidth) &&
    minWidth > 0 &&
    minWidth <= maxWidth &&
    Number.isFinite(minHeight) &&
    minHeight > 0 &&
    minHeight <= maxHeight
  )) {
    throw new RangeError(
      'Rectangle size limits must satisfy 0 < min <= max on each axis.'
    )
  }
  return {
    minWidth,
    maxWidth,
    minHeight,
    maxHeight,
    preserveAspectRatio: options.preserveAspectRatio
  }
}
export function resizeRectangle<N>(
  node: GraphNode<N>,
  corner: ResizeCorner,
  requested: { width: number; height: number },
  limits: ReturnType<typeof rectangleLimits>,
  snap: (v: number) => number
) {
  const size = getSourceNodeSize(node.attributes)
  if (
    !size ||
    !node.position ||
    !Number.isFinite(requested.width) ||
    !Number.isFinite(requested.height)
  )
    return null
  const clamp = (n: number, min: number, max: number) =>
    Math.min(max, Math.max(min, n))
  let width = clamp(snap(requested.width), limits.minWidth, limits.maxWidth)
  let height = clamp(snap(requested.height), limits.minHeight, limits.maxHeight)
  if (limits.preserveAspectRatio) {
    const lower = Math.max(
      limits.minWidth / size.width,
      limits.minHeight / size.height
    )
    const upper = Math.min(
      limits.maxWidth / size.width,
      limits.maxHeight / size.height
    )
    if (lower > upper) return null
    const scale =
      Math.abs(requested.width / size.width - 1) >=
      Math.abs(requested.height / size.height - 1)
        ? snap(requested.width) / size.width
        : snap(requested.height) / size.height
    const bounded = clamp(scale, lower, upper)
    width = size.width * bounded
    height = size.height * bounded
  }
  const direction = signs(corner)
  const position: Point = {
    x: node.position.x + (direction.x * (width - size.width)) / 2,
    y: node.position.y + (direction.y * (height - size.height)) / 2
  }
  if (![width, height, position.x, position.y].every(Number.isFinite))
    return null
  return { width, height, position }
}
