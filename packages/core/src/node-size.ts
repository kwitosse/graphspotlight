import type { GraphAttributes } from './types.js'

/** Attribute holding application-owned world dimensions. */
export const GRAPHORA_NODE_SIZE_ATTRIBUTE = 'graphora:nodeSize'

/** Positive world dimensions declared by the source application. */
export function getSourceNodeSize(
  attributes: Readonly<GraphAttributes>
): { readonly width: number; readonly height: number } | undefined {
  const size = attributes[GRAPHORA_NODE_SIZE_ATTRIBUTE]
  if (
    !size ||
    typeof size !== 'object' ||
    !('width' in size) ||
    !('height' in size)
  )
    return undefined
  const { width, height } = size
  if (
    typeof width !== 'number' ||
    !Number.isFinite(width) ||
    width <= 0 ||
    typeof height !== 'number' ||
    !Number.isFinite(height) ||
    height <= 0
  )
    return undefined
  return size as { readonly width: number; readonly height: number }
}

/** Compatibility name for the same application-owned dimensions. */
export const readAppNodeSize = getSourceNodeSize
