import {
  getSourceNodeSize,
  type GraphNode,
  type Point
} from '@graphspotlight/core'

/** @experimental */
export type RectangleResizeHandle =
  | 'north-west'
  | 'north'
  | 'north-east'
  | 'east'
  | 'south-east'
  | 'south'
  | 'south-west'
  | 'west'

export const legacyRectangleDirections = {
  'north-west': [-1, -1],
  north: [0, -1],
  'north-east': [1, -1],
  east: [1, 0],
  'south-east': [1, 1],
  south: [0, 1],
  'south-west': [-1, 1],
  west: [-1, 0]
} as const satisfies Record<RectangleResizeHandle, readonly [number, number]>

/** @experimental */
export interface LegacyRectangleResizeOptions {
  readonly minWidth?: number
  readonly maxWidth?: number
  readonly minHeight?: number
  readonly maxHeight?: number
  /** Fixed aspect ratio, or the width divided by height at gesture start. */
  readonly aspectRatio?: number | 'initial'
}

export function legacyRectangleLimits(input: LegacyRectangleResizeOptions) {
  const {
    minWidth = 16,
    maxWidth = 4096,
    minHeight = 16,
    maxHeight = 4096,
    aspectRatio
  } = input
  if (
    ![minWidth, maxWidth, minHeight, maxHeight].every(Number.isFinite) ||
    minWidth <= 0 ||
    minHeight <= 0 ||
    minWidth > maxWidth ||
    minHeight > maxHeight
  )
    throw new RangeError(
      'Rectangle resize limits must satisfy 0 < min <= max on both axes.'
    )
  if (
    aspectRatio !== undefined &&
    aspectRatio !== 'initial' &&
    (!Number.isFinite(aspectRatio) ||
      aspectRatio <= 0 ||
      minWidth > maxHeight * aspectRatio ||
      maxWidth < minHeight * aspectRatio)
  )
    throw new RangeError(
      'Rectangle resize aspect ratio must fit within its limits.'
    )
  return { minWidth, maxWidth, minHeight, maxHeight, aspectRatio }
}

type Limits = ReturnType<typeof legacyRectangleLimits>
type Size = { readonly width: number; readonly height: number }

function ratioFor(size: Size, limits: Limits) {
  return limits.aspectRatio === 'initial'
    ? size.width / size.height
    : limits.aspectRatio
}
function ratioBounds(ratio: number, limits: Limits) {
  return {
    min: Math.max(limits.minWidth, limits.minHeight * ratio),
    max: Math.min(limits.maxWidth, limits.maxHeight * ratio)
  }
}

export function legacyHandleEnabled(
  handle: RectangleResizeHandle,
  size: Size,
  limits: Limits
) {
  const ratio = ratioFor(size, limits)
  if (ratio !== undefined) {
    const { min, max } = ratioBounds(ratio, limits)
    return min < max
  }
  const [x, y] = legacyRectangleDirections[handle]
  return (
    (x !== 0 && limits.minWidth < limits.maxWidth) ||
    (y !== 0 && limits.minHeight < limits.maxHeight)
  )
}

export function resizeLegacyRectangle<N>(
  node: GraphNode<N>,
  handle: RectangleResizeHandle,
  delta: Point,
  limits: Limits,
  grid: number | null
) {
  const size = getSourceNodeSize(node.attributes)
  if (
    !size ||
    !node.position ||
    !Number.isFinite(delta.x) ||
    !Number.isFinite(delta.y) ||
    !legacyHandleEnabled(handle, size, limits)
  )
    return null
  const [x, y] = legacyRectangleDirections[handle]
  const changeWidth = x * delta.x
  const changeHeight = y * delta.y
  if (changeWidth === 0 && changeHeight === 0) return null

  const snap = (value: number) =>
    grid && grid > 0 && Number.isFinite(grid)
      ? Math.round(value / grid) * grid
      : value
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(max, value))
  const requestedWidth = size.width + changeWidth
  const requestedHeight = size.height + changeHeight
  const ratio = ratioFor(size, limits)
  let width = size.width
  let height = size.height
  if (ratio === undefined) {
    if (changeWidth !== 0 && limits.minWidth !== limits.maxWidth)
      width = clamp(snap(requestedWidth), limits.minWidth, limits.maxWidth)
    if (changeHeight !== 0 && limits.minHeight !== limits.maxHeight)
      height = clamp(snap(requestedHeight), limits.minHeight, limits.maxHeight)
  } else {
    const byWidth =
      y === 0 || (x !== 0 && Math.abs(delta.x) >= Math.abs(delta.y) * ratio)
    const { min, max } = ratioBounds(ratio, limits)
    width = clamp(
      byWidth ? snap(requestedWidth) : snap(requestedHeight) * ratio,
      min,
      max
    )
    height = width / ratio
  }
  const position = {
    x: node.position.x + (x * (width - size.width)) / 2,
    y: node.position.y + (y * (height - size.height)) / 2
  }
  if (![width, height, position.x, position.y].every(Number.isFinite))
    return null
  return { width, height, position }
}
